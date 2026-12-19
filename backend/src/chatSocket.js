import { Server } from 'socket.io';
import { authenticateUser } from './middleware/authMiddleware.js';
import { createMessage, MessageInputError } from './services/createMessage.js';

const userRoom = (userId) => `user:${userId}`;

export function attachChatSocket(server, app, origin) {
  const io = new Server(server, { cors: { origin, credentials: true } });

  io.use(async (socket, next) => {
    try {
      const { user, expiresAt } = await authenticateUser(socket.handshake.auth.token);
      socket.data.userId = user._id;
      socket.data.expiresAt = expiresAt;
      next();
    } catch {
      next(new Error('Not authorized'));
    }
  });

  io.on('connection', (socket) => {
    const { userId, expiresAt } = socket.data;
    let expirationTimer;

    function scheduleExpiration() {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        socket.disconnect(true);
        return;
      }
      // A remembered session can outlast Node's maximum timeout delay.
      expirationTimer = setTimeout(scheduleExpiration, Math.min(remaining, 2_147_483_647));
    }

    socket.once('disconnect', () => clearTimeout(expirationTimer));
    scheduleExpiration();
    if (!socket.connected) return;

    socket.join(userRoom(userId));
    socket.on('sendMessage', async (input, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      if (Date.now() >= expiresAt) {
        reply({ error: 'Session expired' });
        socket.disconnect(true);
        return;
      }

      try {
        const message = await createMessage(userId, input);
        io.to(userRoom(message.receiverId)).to(userRoom(userId)).emit('receiveMessage', message);
        reply({ ok: true });
      } catch (error) {
        if (error instanceof MessageInputError) {
          reply({ error: error.message });
        } else {
          console.error('Error sending socket message:', error);
          reply({ error: 'Error sending message' });
        }
      }
    });
  });

  app.on('userDeleted', (userId) => io.in(userRoom(userId)).disconnectSockets(true));
  return io;
}
