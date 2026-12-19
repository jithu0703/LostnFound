import express from "express";
import {
  adminLogin,
  adminGetPosts,
  adminDeletePost,
} from "../controllers/adminController.js";
import { protectAdmin } from "../middleware/adminMiddleware.js";
import { validatePostId } from "../services/postInputs.js";

const router = express.Router();
router.param('id', validatePostId);

// Public
router.post("/login", adminLogin);

// Protected — admin token required
router.get("/posts", protectAdmin, adminGetPosts);
router.delete("/posts/:id", protectAdmin, adminDeletePost);

export default router;
