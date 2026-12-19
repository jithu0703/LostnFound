import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import bcrypt from 'bcryptjs';
import { io } from 'socket.io-client';
import app from '../src/app.js';
import { attachChatSocket } from '../src/chatSocket.js';
import Admin from '../src/models/Admin.js';
import Message from '../src/models/Message.js';
import EmailChallenge from '../src/models/EmailChallenge.js';
import ImageCleanup from '../src/models/ImageCleanup.js';
import cloudinary from '../src/config/cloudinary.js';
import { cleanPostImages } from '../src/services/postImages.js';
import Post from '../src/models/Post.js';
import User from '../src/models/User.js';

const studentId = new mongoose.Types.ObjectId();
const ownerId = new mongoose.Types.ObjectId();
const postId = new mongoose.Types.ObjectId();
const fixtures = new Map([studentId, ownerId].map((id) => [String(id), { _id: id, emailVerifiedAt: new Date() }]));
const messages = [];
const testSecret = 'local-authorization-test-only';
const originalSecret = process.env.JWT_SECRET;
const server = http.createServer(app);
let chat;
let url;

function tokenFor(id) {
  return jwt.sign({ id: String(id), emailVerified: true }, testSecret, { expiresIn: '5m' });
}

function connect(t, token) {
  const socket = io(url, {
    auth: { token }, autoConnect: false, reconnection: false, transports: ['websocket'],
  });
  t.after(() => socket.disconnect());
  socket.connect();
  return socket;
}

before(async () => {
  process.env.JWT_SECRET = testSecret;
  chat = attachChatSocket(server, app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await chat?.close();
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

test('admin provisioning is absent from the HTTP router', async () => {
  const response = await fetch(`${url}/api/admin/seed`, { method: 'POST' });
  assert.equal(response.status, 404);
});

test('admin UI endpoints authenticate an admin and support search and post deletion', async (t) => {
  const password = 'test-admin-password';
  const admin = {
    _id: new mongoose.Types.ObjectId(), name: 'Moderator', email: 'moderator@example.test',
    password: await bcrypt.hash(password, 4),
  };
  t.mock.method(Admin, 'findOne', async ({ email }) => email === admin.email ? admin : null);
  t.mock.method(Admin, 'findById', (id) => ({ select: async () => id === String(admin._id) ? admin : null }));
  const deletePost = t.mock.fn(async () => {});
  const listing = { _id: postId, itemName: 'Notes (lab)', imagePublicId: 'lost_found_posts/admin-delete', deleteOne: deletePost };
  const cleanup = t.mock.method(ImageCleanup, 'updateOne', async () => {});
  const query = t.mock.method(Post, 'find', () => ({
    populate: () => ({ sort: async () => [listing] }),
  }));
  t.mock.method(Post, 'findById', (id) => ({ select: async () => id === String(postId) ? listing : null }));

  const response = await fetch(url + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: admin.email, password }),
  });
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.admin.id, String(admin._id));
  const headers = { Authorization: 'Bearer ' + session.token };
  const adminPosts = url + '/api/admin/posts';
  const listingUrl = adminPosts + '/' + postId;

  const withoutSession = await fetch(adminPosts);
  assert.equal(withoutSession.status, 401);
  const studentHeaders = { Authorization: 'Bearer ' + tokenFor(studentId) };
  const studentList = await fetch(adminPosts, { headers: studentHeaders });
  assert.equal(studentList.status, 403);
  const studentDelete = await fetch(listingUrl, { method: 'DELETE', headers: studentHeaders });
  assert.equal(studentDelete.status, 403);
  assert.equal(deletePost.mock.callCount(), 0);

  const invalidFilter = await fetch(adminPosts + '?type=invalid', { headers });
  assert.equal(invalidFilter.status, 400);
  const posts = await fetch(adminPosts + '?type=lost&search=' + encodeURIComponent('Notes (lab)'), { headers });
  assert.equal(posts.status, 200);
  assert.equal((await posts.json())[0].itemName, listing.itemName);
  assert.deepEqual(query.mock.calls[0].arguments[0], {
    type: 'lost', itemName: { $regex: 'Notes \\(lab\\)', $options: 'i' },
  });

  const removed = await fetch(listingUrl, { method: 'DELETE', headers });
  assert.equal(removed.status, 200);
  assert.equal(deletePost.mock.callCount(), 1);
  assert.equal(cleanup.mock.callCount(), 2);
  assert.equal(cleanup.mock.calls[0].arguments[0]._id, listing.imagePublicId);
});

test('account deletion requires the account owner and closes their socket', { timeout: 5000 }, async (t) => {
  t.mock.method(User, 'findById', (id) => ({ select: async () => fixtures.get(String(id)) }));
  const deleteUser = t.mock.method(User, 'findByIdAndDelete', async (id) => fixtures.get(String(id)));
  const studentToken = tokenFor(studentId);
  const headers = { Authorization: `Bearer ${studentToken}` };
  const socket = connect(t, studentToken);
  await once(socket, 'connect');

  const unauthenticated = await fetch(`${url}/api/auth/${studentId}`, { method: 'DELETE' });
  const wrongAccount = await fetch(`${url}/api/auth/${ownerId}`, { method: 'DELETE', headers });
  assert.equal(unauthenticated.status, 401);
  assert.equal(wrongAccount.status, 403);
  assert.equal(deleteUser.mock.callCount(), 0);

  const disconnected = once(socket, 'disconnect');
  const ownAccount = await fetch(`${url}/api/auth/${studentId}`, { method: 'DELETE', headers });
  assert.equal(ownAccount.status, 200);
  assert.equal(deleteUser.mock.callCount(), 1);
  assert.equal(String(deleteUser.mock.calls[0].arguments[0]), String(studentId));
  await disconnected;
});

test('public profiles and listings omit contact details while signed-in students can request a listing email', async (t) => {
  const profile = { _id: ownerId, name: 'Reporter' };
  const post = { _id: postId, userId: profile };
  const listing = { _id: postId, userId: { email: 'reporter@example.test' } };
  const auth = { Authorization: `Bearer ${tokenFor(studentId)}` };

  t.mock.method(User, 'find', () => ({ select: async (fields) => {
    assert.equal(fields, 'name');
    return [profile];
  } }));
  t.mock.method(User, 'findById', (id) => ({ select: async (fields) => {
    if (fields === 'name') return profile;
    assert.equal(fields, '-password');
    return fixtures.get(String(id));
  } }));
  t.mock.method(Post, 'find', () => ({ populate: (path, fields) => {
    assert.equal(path, 'userId');
    assert.equal(fields, 'name');
    return { sort: async () => [post] };
  } }));
  t.mock.method(Post, 'findById', () => ({
    populate: async (path, fields) => {
      assert.equal(path, 'userId');
      assert.equal(fields, 'name');
      return post;
    },
    select: () => ({ populate: async (path, fields) => {
      assert.equal(path, 'userId');
      assert.equal(fields, 'email');
      return listing;
    } }),
  }));

  const publicPaths = ['/api/auth', `/api/auth/${ownerId}`, '/api/posts', `/api/posts/${postId}`];
  for (const path of publicPaths) {
    const response = await fetch(`${url}${path}`);
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /"(?:email|phone)"/);
  }

  const contactUrl = `${url}/api/posts/${postId}/contact`;
  assert.equal((await fetch(contactUrl)).status, 401);
  const contact = await fetch(contactUrl, { headers: auth });
  assert.equal(contact.status, 200);
  assert.equal(contact.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await contact.json(), { email: listing.userId.email });
});

test('unread counts use the inbox visibility rules and removed listings have no accessible history', async (t) => {
  const auth = { Authorization: `Bearer ${tokenFor(studentId)}` };
  t.mock.method(User, 'findById', (id) => ({ select: async () => fixtures.get(String(id)) }));
  t.mock.method(User, 'exists', async () => fixtures.get(String(ownerId)));
  t.mock.method(Post, 'exists', async () => null);
  const aggregate = t.mock.method(Message, 'aggregate', async () => []);

  const inbox = await fetch(`${url}/api/messages/conversations`, { headers: auth });
  const unread = await fetch(`${url}/api/messages/unreadCount`, { headers: auth });
  assert.deepEqual(await inbox.json(), []);
  assert.deepEqual(await unread.json(), { count: 0 });

  const visibilityStages = (pipeline) => pipeline.filter((stage) => stage.$lookup || stage.$unwind);
  const [inboxQuery, unreadQuery] = aggregate.mock.calls.map((call) => call.arguments[0]);
  assert.deepEqual(visibilityStages(unreadQuery), visibilityStages(inboxQuery));
  assert.equal(visibilityStages(unreadQuery).length, 4);

  const history = await fetch(`${url}/api/messages/${postId}/${ownerId}`, { headers: auth });
  assert.equal(history.status, 404);
});

test('campus signup and first login require an emailed code before creating a session', async (t) => {
  const env = {
    SMTP_HOST: 'smtp.example.test', SMTP_USER: 'mailer', SMTP_PASSWORD: 'test', SMTP_FROM: 'sender@example.test',
  };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  const sentCodes = new Map();
  const challenges = new Map();
  const password = 'test-password';
  const legacyUser = {
    _id: new mongoose.Types.ObjectId(), email: 'legacy@psgtech.ac.in', name: 'Legacy Student',
    password: await bcrypt.hash(password, 4), save: async () => {},
  };
  t.mock.method(User, 'findOne', async ({ email }) => email === legacyUser.email ? legacyUser : null);
  const saveNewUser = t.mock.method(User.prototype, 'save', async function () { return this; });
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async ({ to, text }) => {
    sentCodes.set(to.address, text.match(/\b\d{6}\b/)[0]);
  } }));
  t.mock.method(EmailChallenge, 'updateOne', async ({ _id, resendAfter }, { $set }) => {
    if (challenges.get(_id)?.resendAfter > resendAfter.$lte) throw Object.assign(new Error('Duplicate address'), { code: 11000 });
    challenges.set(_id, $set);
  });
  t.mock.method(EmailChallenge, 'findOneAndUpdate', async ({ _id, challengeId, purpose, expiresAt }) => {
    const entry = challenges.get(_id);
    if (entry?.challengeId !== challengeId || entry.purpose !== purpose || entry.expiresAt <= expiresAt.$gt || !entry.attemptsLeft) return null;
    entry.attemptsLeft -= 1;
    return entry;
  });
  t.mock.method(EmailChallenge, 'deleteOne', async ({ _id, challengeId, digest }) => {
    const entry = challenges.get(_id);
    const matches = entry?.challengeId === challengeId && (digest === undefined || digest === entry.digest);
    return { deletedCount: matches && challenges.delete(_id) ? 1 : 0 };
  });

  const authenticate = (path, body) => fetch(`${url}/api/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const signup = { name: 'New Student', phone: '1234567890', email: 'new@psgtech.ac.in', password };
  const requested = await authenticate('signup', signup);
  assert.equal(requested.status, 202);
  const challenge = await requested.json();
  assert.equal(challenge.token, undefined);
  assert.equal(saveNewUser.mock.callCount(), 0);
  assert.equal((await authenticate('signup', signup)).status, 429);

  const code = sentCodes.get(signup.email);
  const wrongCode = code === '000000' ? '000001' : '000000';
  assert.equal((await authenticate('signup', { ...signup, challengeId: challenge.challengeId, code: wrongCode })).status, 400);
  assert.equal(saveNewUser.mock.callCount(), 0);
  const verified = await authenticate('signup', { ...signup, challengeId: challenge.challengeId, code });
  assert.equal(verified.status, 201);
  assert.equal(jwt.verify((await verified.json()).token, testSecret).emailVerified, true);
  assert.ok(saveNewUser.mock.calls[0].this.emailVerifiedAt);
  assert.equal((await authenticate('signup', { ...signup, challengeId: challenge.challengeId, code })).status, 400);

  const credentials = { email: legacyUser.email, password };
  const pendingLogin = await authenticate('login', credentials);
  assert.equal(pendingLogin.status, 202);
  const loginChallenge = await pendingLogin.json();
  assert.equal(loginChallenge.token, undefined);
  const login = await authenticate('login', {
    ...credentials, challengeId: loginChallenge.challengeId, code: sentCodes.get(legacyUser.email),
  });
  assert.equal(login.status, 200);
  assert.ok(legacyUser.emailVerifiedAt);
  assert.equal((await authenticate('login', credentials)).status, 200);
});

test('post uploads validate fields and images before using Cloudinary and track the uploaded ID', async (t) => {
  const headers = { Authorization: 'Bearer ' + tokenFor(studentId) };
  t.mock.method(User, 'findById', (id) => ({ select: async () => fixtures.get(String(id)) }));
  const pending = t.mock.method(ImageCleanup, 'updateOne', async () => {});
  const save = t.mock.method(Post.prototype, 'save', async function () { return this; });
  const upload = t.mock.method(cloudinary.uploader, 'upload', async (_data, options) => ({
    secure_url: 'https://example.test/' + options.public_id,
  }));
  const request = (fields = {}, file, filename = 'image.png') => {
    const body = new FormData();
    const values = {
      type: 'found', date: '2024-01-01', itemName: 'Notebook', description: 'Blue',
      location: '{"block":"A","floor":"1","room":"102"}', ...fields,
    };
    for (const [name, value] of Object.entries(values)) body.set(name, value);
    if (file) body.set('image', file, filename);
    return fetch(url + '/api/posts', { method: 'POST', headers, body });
  };
  const png = new Blob([Buffer.from('89504e470d0a1a0a', 'hex')], { type: 'image/png' });

  assert.equal((await request({ date: '2099-01-01' }, png)).status, 400);
  assert.equal((await request({ date: '2024-02-31' }, png)).status, 400);
  assert.equal((await request({ type: 'other' }, png)).status, 400);
  assert.equal((await request({}, new Blob(['not an image'], { type: 'image/png' }))).status, 415);
  assert.equal((await request({}, new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' }))).status, 413);
  assert.equal(upload.mock.callCount(), 0);
  assert.equal(save.mock.callCount(), 0);
  assert.equal(pending.mock.callCount(), 0);

  const largestAllowed = Buffer.alloc(5 * 1024 * 1024);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(largestAllowed);
  const created = await request({}, new Blob([largestAllowed], { type: 'image/png' }));
  assert.equal(created.status, 201);
  const [job] = pending.mock.calls[0].arguments;
  const publicId = upload.mock.calls[0].arguments[1].public_id;
  const data = await created.json();
  assert.equal(job._id, publicId);
  assert.equal(save.mock.calls[0].this.imagePublicId, publicId);
  assert.equal(data.imageUrl, 'https://example.test/' + publicId);
  assert.equal(data.imagePublicId, undefined);

  upload.mock.mockImplementationOnce(async () => { throw new Error('private provider details'); });
  const failed = await request({}, png);
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { message: 'Could not upload the image. Try again.' });
  assert.equal(pending.mock.callCount(), 2);
  assert.equal(save.mock.callCount(), 1);

  save.mock.mockImplementationOnce(async () => { throw new Error('database unavailable'); });
  const unsaved = await request({}, png);
  assert.equal(unsaved.status, 500);
  assert.equal(pending.mock.callCount(), 3);
  assert.equal(pending.mock.calls[2].arguments[0]._id, upload.mock.calls[2].arguments[1].public_id);
});

test('listing deletion queues image cleanup and the worker preserves live assets and retries provider errors', async (t) => {
  const headers = { Authorization: 'Bearer ' + tokenFor(studentId) };
  t.mock.method(User, 'findById', (id) => ({ select: async () => fixtures.get(String(id)) }));
  const used = 'lost_found_posts/used';
  const removed = 'lost_found_posts/removed';
  const retry = 'lost_found_posts/retry';
  const writes = [];
  const expires = new Date();
  const post = { userId: studentId, imagePublicId: removed, deleteOne: async () => writes.push('deleted listing') };
  t.mock.method(Post, 'findById', () => ({ select: async () => post }));
  t.mock.method(ImageCleanup, 'updateOne', async (query) => writes.push(query._id));
  const response = await fetch(url + '/api/posts/' + postId, { method: 'DELETE', headers });
  assert.equal(response.status, 200);
  assert.deepEqual(writes, [removed, 'deleted listing', removed]);

  t.mock.method(ImageCleanup, 'find', () => ({ sort: () => ({ limit: () => ({
    lean: async () => [used, removed, retry].map((_id) => ({ _id, nextAttemptAt: expires })),
  }) }) }));
  t.mock.method(Post, 'exists', async ({ imagePublicId }) => imagePublicId === used);
  const cleanup = t.mock.method(ImageCleanup, 'deleteOne', async () => {});
  const destroy = t.mock.method(cloudinary.uploader, 'destroy', async (id) => {
    if (id === retry) throw new Error('provider unavailable');
    return { result: 'not found' };
  });
  await cleanPostImages();
  assert.deepEqual(destroy.mock.calls.map(({ arguments: args }) => args[0]), [removed, retry]);
  assert.deepEqual(cleanup.mock.calls.map(({ arguments: args }) => args[0]._id), [used, removed]);
  assert.equal(writes.at(-1), retry);
});

test('history and live read receipts apply only to the selected incoming message IDs', async (t) => {
  const headers = { Authorization: 'Bearer ' + tokenFor(studentId), 'Content-Type': 'application/json' };
  t.mock.method(User, 'findById', (id) => ({ select: async () => fixtures.get(String(id)) }));
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(Post, 'exists', async () => true);
  const readId = new mongoose.Types.ObjectId();
  const sentId = new mongoose.Types.ObjectId();
  const incoming = { _id: readId, receiverId: studentId, isRead: false };
  t.mock.method(Message, 'find', () => ({ sort: async () => [incoming, { _id: sentId, receiverId: ownerId, isRead: false }] }));
  const update = t.mock.method(Message, 'updateMany', async () => {});

  const historyUrl = url + '/api/messages/' + postId + '/' + ownerId;
  const history = await fetch(historyUrl, { headers });
  assert.equal(history.status, 200);
  assert.equal((await history.json())[0].isRead, true);
  const [readFilter] = update.mock.calls[0].arguments;
  assert.deepEqual(readFilter._id.$in, [readId]);
  assert.equal(readFilter.receiverId, studentId);
  assert.equal(readFilter.senderId, String(ownerId));
  assert.equal(readFilter.postId, String(postId));

  const liveId = String(new mongoose.Types.ObjectId());
  const live = await fetch(historyUrl + '/read', { method: 'PATCH', headers, body: JSON.stringify({ messageIds: [liveId] }) });
  assert.equal(live.status, 204);
  assert.deepEqual(update.mock.calls[1].arguments[0]._id.$in, [liveId]);
});

test('public search uses literal text, invalid IDs get JSON errors, and a disconnected DB is not ready', async (t) => {
  const lookup = t.mock.method(Post, 'find', () => ({ populate: () => ({ sort: async () => [] }) }));
  assert.equal((await fetch(url + '/api/posts?search=' + encodeURIComponent('Kit [A]'))).status, 200);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { itemName: { $regex: 'Kit \\[A\\]', $options: 'i' } });
  assert.equal((await fetch(url + '/api/posts?type=unknown')).status, 400);
  const invalid = await fetch(url + '/api/posts/invalid');
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { message: 'Invalid post ID' });
  const ready = await fetch(url + '/health/ready');
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { ready: false });
});

test('chat requires a student session and delivers an authenticated listing message', { timeout: 5000 }, async (t) => {
  t.mock.method(User, 'findById', (id) => ({ select: async () => fixtures.get(String(id)) }));
  t.mock.method(User, 'exists', async ({ _id }) => fixtures.get(String(_id)));
  t.mock.method(Post, 'findById', () => ({ select: async () => ({ _id: postId, userId: ownerId }) }));
  t.mock.method(Message, 'create', async (message) => {
    messages.push(message);
    return message;
  });

  const anonymous = connect(t);
  const [connectionError] = await once(anonymous, 'connect_error');
  assert.equal(connectionError.message, 'Not authorized');

  const student = connect(t, tokenFor(studentId));
  const owner = connect(t, tokenFor(ownerId));
  await Promise.all([once(student, 'connect'), once(owner, 'connect')]);

  const delivery = once(owner, 'receiveMessage');
  const result = await student.timeout(1000).emitWithAck('sendMessage', {
    receiverId: String(ownerId), postId: String(postId), messageText: 'I found your notebook.',
  });
  assert.deepEqual(result, { ok: true });
  const [delivered] = await delivery;
  assert.equal(delivered.senderId, String(studentId));
  assert.equal(delivered.receiverId, String(ownerId));
  assert.equal(String(messages[0].senderId), String(studentId));
});
