import express from "express";
import {
  adminLogin,
  adminGetPosts,
  adminDeletePost,
} from "../controllers/adminController.js";
import { protectAdmin } from "../middleware/adminMiddleware.js";

const router = express.Router();

// Public
router.post("/login", adminLogin);

// Protected — admin token required
router.get("/posts", protectAdmin, adminGetPosts);
router.delete("/posts/:id", protectAdmin, adminDeletePost);

export default router;
