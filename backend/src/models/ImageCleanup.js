import mongoose from 'mongoose';

const cleanupSchema = new mongoose.Schema({
  _id: String,
  nextAttemptAt: { type: Date, required: true, index: true },
}, { versionKey: false });

export default mongoose.model('ImageCleanup', cleanupSchema);
