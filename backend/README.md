# Backend

REST API for the Campus Lost & Found application. Handles authentication, item listings, and file uploads.

## Stack

- **Runtime** — Node.js
- **Framework** — Express
- **Database** — MongoDB via Mongoose
- **Auth** — JWT stored in HTTP-only cookies
- **Uploads** — Multer
- **Password hashing** — bcrypt

---

## Setup

Use Node.js 24 LTS.

**1. Install dependencies**

```bash
npm install
```

**2. Create a `.env` file** in the `backend/` root:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
CLIENT_URL=http://localhost:5173
```

**3. Start the server**

```bash
npm run dev    # development (nodemon)
npm start      # production
```

The server requires a configured `JWT_SECRET` and waits for MongoDB before listening. Use `GET /health/ready` for deployment checks. It returns 503 if MongoDB disconnects.

New Cloudinary uploads retain their public ID. The server retries deferred cleanup when a post with a managed image is deleted or a create request fails. Legacy posts with only a URL and externally hosted images have no authoritative public ID, so the cleanup worker leaves those images alone. [Cloudinary asset deletion](https://cloudinary.com/documentation/image_upload_api_reference#destroy_by_public_id)

### Verify campus email addresses

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` for an SMTP service that permits the configured From address. Use port 587 with STARTTLS or port 465 with implicit TLS. Add the same values as private environment settings on the backend deployment. [Nodemailer SMTP configuration](https://nodemailer.com/smtp)

On Render, standard SMTP ports 465 and 587 require a paid web service. Confirm the hosting plan and SMTP settings before deploying the verification flow. [Render outbound port limits](https://render.com/docs/outbound-connections#blocked-ports)

Signup and the first login for an existing account require a code sent to the student's campus inbox. Codes expire after 10 minutes, allow five attempts, and can be resent once per minute. Existing users sign in again to verify their address. Student tokens issued before verification was introduced no longer grant API or chat access.

### Provision an administrator

From `backend/`, set `MONGO_URI`, `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in a trusted operator process environment and run `npm run admin:create`. Supply the password through your secret manager or other private environment injection and clear it when finished. The command rejects an existing email and preserves existing accounts. Administrator login remains at `POST /api/admin/login`.

---

## Project Structure

```
backend/
├── src/
│   ├── config/        # Database connection, env validation
│   ├── controllers/   # Route handler logic
│   ├── middleware/    # Auth guard, error handler, morgan logging
│   ├── models/        # Mongoose schemas
│   ├── routes/        # Express routers
│   ├── services/      # Business logic layer
│   ├── utils/         # Shared helpers
│   └── app.js         # Express app setup, middleware chain
└── server.js          # Entry point
```

---

## API Reference

### Auth

| Method | Endpoint | Description | Auth required |
|---|---|---|---|
| `POST` | `/api/auth/register` | Create a new account | No |
| `POST` | `/api/auth/login` | Log in and receive a session cookie | No |
| `GET` | `/api/auth/me` | Get the current authenticated user | Yes |
| `DELETE` | `/api/auth/:id` | Delete your own account | Yes |

### Items

| Method | Endpoint | Description | Auth required |
|---|---|---|---|
| `POST` | `/api/items` | Post a lost or found item | Yes |
| `GET` | `/api/items` | List all items | No |
| `GET` | `/api/items/:id` | Get a single item by ID | No |
| `PUT` | `/api/items/:id` | Update an item | Yes |
| `DELETE` | `/api/items/:id` | Delete an item | Yes |

---

## Authentication

All protected routes expect a valid JWT. The token is issued on login and stored in an HTTP-only cookie — it is never exposed to JavaScript on the client.

Protected routes use the `protect` middleware:

```js
router.get('/me', protect, getMe)
```

---

## Roadmap

- [ ] Real-time chat between users (Socket.io)
- [ ] In-app notifications
- [ ] Advanced search and filtering
- [ ] Role-based access control (admin, student)
