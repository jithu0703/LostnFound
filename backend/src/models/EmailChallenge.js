import mongoose from 'mongoose';

const emailChallengeSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // The normalized campus address
  challengeId: { type: String, required: true },
  purpose: { type: String, enum: ['signup', 'login'], required: true },
  digest: { type: String, required: true },
  attemptsLeft: { type: Number, required: true },
  resendAfter: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });

export default mongoose.model('EmailChallenge', emailChallengeSchema);
