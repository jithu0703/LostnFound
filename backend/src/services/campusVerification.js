import { createHmac, randomInt, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import EmailChallenge from '../models/EmailChallenge.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_DELAY_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

function digestCode(challengeId, code) {
  return createHmac('sha256', process.env.JWT_SECRET)
    .update(`campus-email:${challengeId}:${code}`)
    .digest('hex');
}

function getMailer() {
  const { SMTP_HOST, SMTP_PORT = '587', SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  const port = Number(SMTP_PORT);
  if (!SMTP_HOST || !SMTP_FROM || !SMTP_USER || !SMTP_PASSWORD || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP verification is unconfigured');
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  }, { from: SMTP_FROM });
}

export async function checkCampusVerification(req, res, email, purpose) {
  const { challengeId, code } = req.body;
  const now = new Date();

  if (challengeId !== undefined || code !== undefined) {
    if (typeof challengeId === 'string' && typeof code === 'string' && /^\d{6}$/.test(code)) {
      const filter = { _id: email, challengeId, purpose, expiresAt: { $gt: now }, attemptsLeft: { $gt: 0 } };
      const challenge = await EmailChallenge.findOneAndUpdate(filter, { $inc: { attemptsLeft: -1 } });
      if (challenge) {
        const consumed = await EmailChallenge.deleteOne({
          _id: email, challengeId, purpose, expiresAt: { $gt: new Date() }, digest: digestCode(challengeId, code),
        });
        if (consumed.deletedCount === 1) return true;
      }
    }

    res.status(400).json({ message: 'The code is invalid or expired. Try again or request a new code.' });
    return false;
  }

  let mailer;
  try {
    mailer = getMailer();
  } catch {
    res.status(503).json({ message: 'Email verification is currently unavailable.' });
    return false;
  }

  const newId = randomUUID();
  const newCode = String(randomInt(0, 1000000)).padStart(6, '0');
  try {
    await EmailChallenge.updateOne(
      { _id: email, resendAfter: { $lte: now } },
      { $set: {
        challengeId: newId, purpose, digest: digestCode(newId, newCode), attemptsLeft: MAX_ATTEMPTS,
        resendAfter: new Date(now.getTime() + RESEND_DELAY_MS), expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    res.status(429).json({ message: 'Wait one minute before requesting another code.' });
    return false;
  }

  try {
    await mailer.sendMail({
      to: { address: email, name: '' },
      subject: 'Campus Lost & Found verification code',
      text: `Your verification code is ${newCode}. It expires in 10 minutes. If you did not request it, ignore this message.`,
    });
  } catch {
    await EmailChallenge.deleteOne({ _id: email, challengeId: newId });
    res.status(503).json({ message: 'We could not send the verification code. Try again later.' });
    return false;
  }

  res.set('Cache-Control', 'no-store');
  res.status(202).json({ challengeId: newId, message: 'Check your campus inbox for a six-digit verification code.' });
  return false;
}
