import express from 'express';
import {
  createPost,
  getPosts,
  getPostById,
  getPostContact,
  deletePost
} from '../controllers/postController.js';
import { protect } from '../middleware/authMiddleware.js';
import { parsePostImage } from '../middleware/uploadMiddleware.js';
import { validatePostId } from '../services/postInputs.js';

const router = express.Router();
router.param('id', validatePostId);

router.get('/', getPosts);
router.get('/:id', getPostById);
router.get('/:id/contact', protect, getPostContact);
router.delete('/:id', protect, deletePost);
router.post(
  '/',
  protect,
  parsePostImage,
  createPost
);

export default router;
