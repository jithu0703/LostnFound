# Architecture & Tech Stack

This project follows a standard MERN-like stack approach but leverages modern tooling to provide a better developer experience and improved performance.

## Tech Stack

### Frontend
- **Framework**: React 19
- **Build Tool**: Vite (Extremely fast HMR and optimized builds)
- **Compiler**: Babel React Compiler (Optimizes rendering performance by auto-memoizing components)
- **Styling**: TailwindCSS & Vanilla CSS (Rapid UI development with utility classes, combined with custom CSS for specific components like `LandingPage.css`)
- **Routing**: React Router DOM (v7)
- **Network Requests**: Axios
- **Real-time Communication**: `socket.io-client`

### Backend
- **Environment**: Node.js
- **Framework**: Express.js
- **Database**: MongoDB (via Mongoose ODM)
- **Authentication**: JWT bearer tokens and campus email verification
- **File Uploads**: Multer (handling multipart/form-data) and Cloudinary (Cloud storage for images)
- **Real-time Communication**: `socket.io`
- **Security**: Helmet and CORS

## High-Level Architecture

The application is structured into two main decoupled services:

1. **Frontend Client**: A Single Page Application (SPA) that runs in the browser. It communicates with the backend via RESTful APIs and WebSocket connections for real-time messaging.
2. **Backend Server**: A REST API that handles business logic, interacts with the MongoDB database, manages user authentication, and serves as the WebSocket server for the messaging feature.

### Authentication Flow
1. Signup and first login for unverified accounts require an emailed code.
2. The API returns a JWT and user details in JSON.
3. The browser stores the token in localStorage and sends it as an Authorization bearer token.
4. Protected routes validate the session through `/api/auth/me`. Logout clears the browser session.

### File Upload Flow
1. When creating a post with an image, the frontend sends a `multipart/form-data` request.
2. The backend uses **Multer** to parse the incoming file.
3. The backend validates the image and uploads it to Cloudinary. The `/uploads` route serves existing local files.
4. The image URL is saved in the MongoDB document representing the post.

### Real-Time Messaging Flow
1. The messages page connects with Socket.IO and supplies the student token.
2. The server authenticates the connection and joins the user room.
3. Socket messages are saved and emitted to sender and recipient rooms. The HTTP send endpoint only saves messages.
4. Conversation history and read receipts use the HTTP API.
