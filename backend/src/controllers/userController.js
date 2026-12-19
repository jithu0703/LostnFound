import bcrypt from "bcryptjs";
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { checkCampusVerification } from '../services/campusVerification.js';

const campusAddress = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@psgtech\.ac\.in$/;

function createSession(user, rememberMe) {
  const token = jwt.sign(
    { id: user._id, email: user.email, emailVerified: true },
    process.env.JWT_SECRET,
    { expiresIn: rememberMe === true ? '30d' : '1h' }
  );
  return { token, user: { id: user._id, email: user.email, name: user.name, phone: user.phone } };
}

export const getUsers = async (req, res) => {
  try {
    const users = await User.find().select('name');
    res.json(users);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error reading users' });
  }
};

export const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('name');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error reading user' });
  }
};

export const addUser = async (req, res) => {
  try {
    const { name, email: address, password, phone, rememberMe } = req.body ?? {};
    const email = typeof address === 'string' ? address.trim().toLowerCase() : '';

    if (typeof name !== 'string' || name.trim().length < 3 || typeof phone !== 'string' || !/^\d{10}$/.test(phone)) {
      return res.status(400).json({ message: 'Enter your name and a 10-digit phone number' });
    }
    if (!campusAddress.test(email) || email.length > 254) {
      return res.status(400).json({ message: 'Enter a valid campus email address' });
    }
    if (typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Use at least six characters and at most 72 bytes for the password' });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }
    if (!await checkCampusVerification(req, res, email, 'signup')) return;

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name,
      email,
      password: hashedPassword,
      phone,
      emailVerifiedAt: new Date(),
    });

    await newUser.save();

    res.status(201).json({ 
      message: 'Signup successful',
      ...createSession(newUser, rememberMe),
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Email or phone number is already registered' });
    }
    console.error(error);
    res.status(500).json({ message: 'Error during signup' });
  }
};

export const loginUser = async (req, res) => {
  try {
    const { email: address, password, rememberMe } = req.body ?? {};
    const email = typeof address === 'string' ? address.trim().toLowerCase() : '';

    if (!campusAddress.test(email) || email.length > 254 || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'A valid campus email and password are required' });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Incorrect password' });
    }

    if (!user.emailVerifiedAt) {
      if (!await checkCampusVerification(req, res, email, 'login')) return;

      user.emailVerifiedAt = new Date();
      await user.save();
    }

    res.status(200).json({
      message: 'Login successful',
      ...createSession(user, rememberMe),
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error during login' });
  }
};

export const deleteUser = async (req, res) => {
  if (!req.user._id.equals(req.params.id)) {
    return res.status(403).json({ message: 'You can only delete your own account' });
  }

  try {
    const deletedUser = await User.findByIdAndDelete(req.user._id);

    if (!deletedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    req.app.emit('userDeleted', req.user._id.toString());
    res.json({ message: 'User deleted' });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error deleting user' });
  }
};

export const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error fetching user data' });
  }
};
