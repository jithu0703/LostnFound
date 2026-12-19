import 'dotenv/config';
import http from 'http';
import app from './src/app.js';
import { attachChatSocket } from './src/chatSocket.js';
import connectDB from './src/config/db.js';
import { startPostImageCleanup } from './src/services/postImages.js';

if (!process.env.JWT_SECRET?.trim()) {
  throw new Error('JWT_SECRET must be configured before starting the server.');
}

await connectDB();
startPostImageCleanup();

const server = http.createServer(app);
attachChatSocket(server, app, process.env.CLIENT_URL || 'http://localhost:5173');

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
