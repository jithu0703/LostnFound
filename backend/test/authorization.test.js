import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';
import app from '../src/app.js';
import { attachChatSocket } from '../src/chatSocket.js';
import Admin from '../src/models/Admin.js';
import Message from '../src/models/Message.js';
import Post from '../src/models/Post.js';
import User from '../src/models/User.js';

const studentId = new mongoose.Types.ObjectId();
const ownerId = new mongoose.Types.ObjectId();
const postId = new mongoose.Types.ObjectId();
const fixtures = new Map([[String(studentId), { _id: studentId }], [String(ownerId), { _id: ownerId }]]);
const messages = [];
const testSecret = 'local-authorization-test-only';
const originalSecret = process.env.JWT_SECRET;
const server = http.createServer(app);
let chat;
let url;

function tokenFor(id) {
  return jwt.sign({ id: String(id) }, testSecret, { expiresIn: '5m' });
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
  const listing = { _id: postId, itemName: 'Notes (lab)', deleteOne: deletePost };
  const query = t.mock.method(Post, 'find', () => ({
    populate: () => ({ sort: async () => [listing] }),
  }));
  t.mock.method(Post, 'findById', async (id) => id === String(postId) ? listing : null);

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
