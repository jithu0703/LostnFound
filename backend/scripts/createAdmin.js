import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import Admin from '../src/models/Admin.js';

async function createAdmin() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;

  if (!name || !email || !password) {
    throw new Error('Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in the process environment.');
  }

  await connectDB();
  await Admin.init();
  const hashedPassword = await bcrypt.hash(password, 10);

  // Preserve numeric IDs on existing accounts. Retry if another operator got the next ID first.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const lastAdmin = await Admin.findOne().sort({ adminId: -1 }).select('adminId').lean();
    try {
      await Admin.create({ adminId: (lastAdmin?.adminId ?? 0) + 1, name, email, password: hashedPassword });
      console.log('Admin account created.');
      return;
    } catch (error) {
      if (error.code !== 11000) throw error;
      if (error.keyPattern?.email) throw new Error('An admin account already uses that email.');
      if (!error.keyPattern?.adminId) throw error;
    }
  }

  throw new Error('Could not allocate an admin ID. Retry the provisioning command.');
}

try {
  await createAdmin();
} catch (error) {
  console.error(error.code ? 'Database error creating admin account.' : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
