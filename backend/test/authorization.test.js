import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { io } from 'socket.io-client';
import app from '../src/app.js';
import { attachChatSocket } from '../src/chatSocket.js';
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
