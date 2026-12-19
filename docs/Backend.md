# Backend Documentation

The backend is built with Express.js and handles the core business logic, database interactions, and real-time sockets.

## Database Models

The models are defined using Mongoose (`backend/src/models/`).

### User Model (`User.js`)
Stores user information.
- `name`: String, required.
- `email`: String, required, unique. Includes Regex validation.
- `password`: String, required. Stored as a bcrypt hash. Signup requires at least six characters and at most 72 bytes.
- `phone`: String, required, unique. Must be exactly 10 digits.
- `timestamps`: Automatically manages `createdAt` and `updatedAt`.

### Post Model (`Post.js`)
Represents an item that is reported as lost or found.
- `userId`: ObjectId reference to `User`.
- `type`: String, Enum (`"lost"`, `"found"`).
- `itemName`: String, required.
- `description`: String, required.
- `imageUrl`: String, stores the URL to the uploaded image.
- `location`: Object containing `block`, `floor`, and `room`.
- `date`: Date, when the item was lost/found.

### Message Model (`Message.js`)
Handles chat messages between users.
- `senderId`: ObjectId reference to `User`.
- `receiverId`: ObjectId reference to `User`.
- `postId` references the post.
- `messageText` contains the message text.
- `isRead` defaults to false.

## API Routes Structure

Routes are grouped logically in `backend/src/routes/` and managed by controllers in `backend/src/controllers/`.

### Authentication (`/api/auth`)
- `POST /signup` requests a verification code or completes signup with `challengeId` and `code`.
- `POST /login` checks credentials and returns a token after any required email verification.
- Logout clears the browser session.
- `GET /me` returns the authenticated student.

### Posts (`/api/posts`)
- `GET /` retrieves posts with optional `type` and `search` filters.
- `GET /:id`: Retrieves a specific post by its ID.
- `POST /`: Creates a new post. (Protected route, uses Multer middleware for image upload).
- `DELETE /:id`: Deletes a post. (Protected).

### Messages (`/api/messages`)
- `GET /conversations`, `/unreadCount`, and `/:postId/:userId` provide the inbox, unread count, and history.
- `PATCH /:postId/:userId/read` marks selected incoming messages as read.
- `POST /` saves a message without emitting a socket event. Message routes require a student session.

## Middleware

- `authMiddleware.js` validates the bearer token and attaches the student to `req.user`.
- `uploadMiddleware.js` validates multipart images. The post service uploads to Cloudinary and schedules cleanup. The `/uploads` route serves existing local files.

## WebSocket Integration (`app.js` / `server.js`)

Socket.IO authenticates the student token in the handshake and joins a user room. The `sendMessage` event saves and emits to both user rooms, then acknowledges the result.
The HTTP send endpoint saves messages without emitting a socket event.
