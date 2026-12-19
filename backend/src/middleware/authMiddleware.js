import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const authenticateUser = async (token) => {
  const claims = jwt.verify(token, process.env.JWT_SECRET);
  if (typeof claims.id !== 'string' || claims.role || claims.emailVerified !== true || !Number.isFinite(claims.exp)) {
    throw new Error('Invalid student session');
  }

  const user = await User.findById(claims.id).select('-password');
  if (!user?.emailVerifiedAt) {
    throw new Error('Verified user not found');
  }

  return { user, expiresAt: claims.exp * 1000 };
};

export const protect = async (req, res, next) => {
  const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const { user } = await authenticateUser(token);
    req.user = user;
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }

  next();
};
