import { randomUUID } from 'node:crypto';
import cloudinary from '../config/cloudinary.js';
import ImageCleanup from '../models/ImageCleanup.js';
import Post from '../models/Post.js';

const WORKER_INTERVAL_MS = 60_000;
const RETRY_DELAY_MS = 5 * 60_000;
const SAFETY_DELAY_MS = 15 * 60_000;
const PROVIDER_TIMEOUT_MS = 60_000;

function scheduleImageCleanup(publicId, delay) {
  return ImageCleanup.updateOne(
    { _id: publicId },
    { $set: { nextAttemptAt: new Date(Date.now() + delay) } },
    { upsert: true },
  );
}

export class PostImageUploadError extends Error {}

export async function uploadPostImage(file) {
  const publicId = 'lost_found_posts/' + randomUUID();
  // Record the ID before the upload so the worker can also recover an interrupted request.
  await scheduleImageCleanup(publicId, SAFETY_DELAY_MS);
  try {
    const asset = await cloudinary.uploader.upload(
      'data:' + file.mimetype + ';base64,' + file.buffer.toString('base64'),
      { public_id: publicId, overwrite: false, resource_type: 'image', timeout: PROVIDER_TIMEOUT_MS },
    );
    return { imageUrl: asset.secure_url, imagePublicId: publicId };
  } catch {
    console.error('Post image upload failed.');
    throw new PostImageUploadError('Could not upload the image. Try again.');
  }
}

export async function removePost(post) {
  const publicId = post.imagePublicId;
  if (publicId) await scheduleImageCleanup(publicId, SAFETY_DELAY_MS);
  await post.deleteOne();
  if (publicId) {
    // The existing job remains recoverable if the database becomes unavailable here.
    await scheduleImageCleanup(publicId, 0).catch(() => console.error('Could not expedite post image cleanup.'));
  }
}

export async function cleanPostImages() {
  const pending = await ImageCleanup.find({ nextAttemptAt: { $lte: new Date() } }).sort('nextAttemptAt').limit(10).lean();
  for (const job of pending) {
    const currentJob = { _id: job._id, nextAttemptAt: job.nextAttemptAt };
    try {
      if (!await Post.exists({ imagePublicId: job._id })) {
        const response = await cloudinary.uploader.destroy(job._id, {
          invalidate: true, resource_type: 'image', timeout: PROVIDER_TIMEOUT_MS,
        });
        if (!['ok', 'not found'].includes(response.result)) throw new Error('Image cleanup was not confirmed.');
      }
      await ImageCleanup.deleteOne(currentJob);
    } catch {
      console.error('Post image cleanup failed. It will retry.');
      await ImageCleanup.updateOne(currentJob, { $set: { nextAttemptAt: new Date(Date.now() + RETRY_DELAY_MS) } });
    }
  }
}

export function startPostImageCleanup() {
  const run = async () => {
    try {
      await cleanPostImages();
    } catch {
      console.error('Could not process pending post image cleanup.');
    } finally {
      setTimeout(run, WORKER_INTERVAL_MS).unref();
    }
  };
  void run();
}
