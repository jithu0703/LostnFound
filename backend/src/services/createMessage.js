import mongoose from 'mongoose';
import Message from '../models/Message.js';
import Post from '../models/Post.js';
import User from '../models/User.js';

export class MessageInputError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function createMessage(senderId, input) {
  const { receiverId, postId, messageText } = input ?? {};
  if (!mongoose.isObjectIdOrHexString(receiverId) || !mongoose.isObjectIdOrHexString(postId) ||
      typeof messageText !== 'string' || !messageText.trim()) {
    throw new MessageInputError(400, 'A recipient, listing and message are required');
  }

  const [post, recipient] = await Promise.all([
    Post.findById(postId).select('userId'),
    User.exists({ _id: receiverId }),
  ]);
  if (!post || !recipient) {
    throw new MessageInputError(404, 'Listing or recipient not found');
  }
  if (senderId.equals(recipient._id) || (!post.userId.equals(senderId) && !post.userId.equals(recipient._id))) {
    throw new MessageInputError(403, 'A conversation must include the listing owner and another student');
  }

  return Message.create({ senderId, receiverId: recipient._id, postId: post._id, messageText });
}
