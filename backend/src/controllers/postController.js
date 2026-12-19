import Post from '../models/Post.js';

import { postFilter, postInput } from '../services/postInputs.js';
import { PostImageUploadError, removePost, uploadPostImage } from '../services/postImages.js';

export const createPost = async (req, res) => {
  const { error, data } = postInput(req.body);
  if (error) return res.status(400).json({ message: error });

  try {
    const post = new Post({ ...data, userId: req.user._id });
    await post.validate();
    if (req.file) post.set(await uploadPostImage(req.file));
    await post.save();

    const result = post.toObject();
    delete result.imagePublicId;
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof PostImageUploadError) return res.status(502).json({ message: error.message });
    if (error.name === 'ValidationError') return res.status(400).json({ message: 'Invalid post fields.' });
    console.error('Could not save a post.');
    res.status(500).json({ message: 'Error creating post' });
  }
};

export const getPosts = async (req, res) => {
  try {
    const filter = postFilter(req.query);
    if (!filter) return res.status(400).json({ message: 'Invalid post filter' });

    const posts = await Post.find(filter)
      .populate('userId', 'name')
      .sort({ createdAt: -1 }); // latest first

    res.json(posts);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching posts' });
  }
};

export const getPostById = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id).populate('userId', 'name');
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }
    res.json(post);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching post' });
  }
};

export const getPostContact = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id).select('userId').populate('userId', 'email');
    if (!post?.userId) {
      return res.status(404).json({ message: 'Post contact not found' });
    }

    res.set('Cache-Control', 'private, no-store');
    res.json({ email: post.userId.email });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching post contact' });
  }
};

export const deletePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id).select('+imagePublicId');
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    if (post.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'User not authorized to delete this post' });
    }

    await removePost(post);
    res.json({ message: 'Post deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error deleting post' });
  }
};
