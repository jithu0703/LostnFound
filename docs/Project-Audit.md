# Campus Lost & Found project audit

Priority reflects the likely impact on the project as written. P0 is a release blocker involving unauthorized control or private data. P1 is a serious privacy, reliability, or core workflow issue. P2 is a bounded defect or a gap that makes failures harder to prevent. P3 is documentation or maintenance drift with little immediate user impact.

The review covered signup and sessions, posting and browsing, messaging, moderation, setup, and verification scripts. This report records the original findings and their resolution status on main. Live deployments and integrations with MongoDB, Cloudinary, and SMTP remain outside runtime verification.

## P0 · Release blockers resolved

| ID | Original finding | Resolution |
| --- | --- | --- |
| P0-01 | Public admin provisioning undermined the moderation boundary. | **Fixed.** The public seed route was removed. Administrators are provisioned from a trusted operator environment using `npm run admin:create`. [Admin routes](../backend/src/routes/adminRoutes.js), [Provisioning command](../backend/scripts/createAdmin.js), [Operator instructions](../backend/README.md#provision-an-administrator) |
| P0-02 | Account deletion lacked authentication and an ownership check. | **Fixed.** A valid student session may delete only its own account. Successful deletion disconnects that account's chat sessions. [User routes](../backend/src/routes/userRoutes.js), [User controller](../backend/src/controllers/userController.js#L120) |
| P0-03 | Socket chat trusted the client to choose a room and identify the sender. | **Fixed.** The server verifies a student token on every connection, assigns its room, and derives the sender from the session. HTTP and socket sends share validation that requires a conversation between a listing owner and another student. [Socket server](../backend/src/chatSocket.js), [Message service](../backend/src/services/createMessage.js), [HTTP message controller](../backend/src/controllers/messageController.js#L5) |

## P1 · High priority resolved in code

| ID | Inconsistency and impact | Recommended correction |
| --- | --- | --- |
| P1-01 | **Public profile and post reads disclosed contact details.** | **Fixed.** Public reads return names and IDs. Verified campus sessions can request a listing's email, and the listing does not expose its reporter's phone number. [Post routes](../backend/src/routes/postRoutes.js), [Public user projections](../backend/src/controllers/userController.js) |
| P1-02 | **Missing signing configuration activated a built-in secret.** This would have undermined the new socket authentication. | **Fixed with P0-03.** Startup requires `JWT_SECRET`, and student and admin signing and verification use only the configured secret. [Server startup](../backend/server.js#L7), [Student verification](../backend/src/middleware/authMiddleware.js), [Admin verification](../backend/src/middleware/adminMiddleware.js#L13) |
| P1-03 | **Campus signup checked the domain without verifying mailbox ownership.** | **Fixed in code.** New signups and existing unverified accounts must prove mailbox ownership using an expiring, single-use SMTP code. Old unverified sessions are rejected. Production delivery still requires SMTP credentials and a host that permits outbound SMTP. [Verification service](../backend/src/services/campusVerification.js), [SMTP setup](../backend/README.md#verify-campus-email-addresses) |
| P1-04 | **Starting a chat from a post could strand mobile users in the inbox.** | **Fixed.** The mobile pane opens when the listing link resolves, including for a first conversation. [Chat URL handling](../frontend/src/pages/MessagesPage.jsx) |
| P1-05 | **Chat could lose an unsaved draft or stop showing live deliveries after reconnect.** | **Fixed with P0-03.** The server joins the authenticated room on each connection and acknowledges persistence. The composer retains the draft when delivery fails or remains unconfirmed. [Socket server](../backend/src/chatSocket.js), [Composer](../frontend/src/pages/MessagesPage.jsx#L179) |
| P1-06 | **A slow history response could overwrite another chat or drop live messages.** | **Fixed.** History and live messages use separate cache entries for each conversation. Switching chats cancels the prior history request, and updates merge by message ID. [Chat state and history](../frontend/src/pages/MessagesPage.jsx) |
| P1-07 | **Hidden threads could keep the unread badge active after a deletion.** | **Fixed.** Stored messages are retained. Inbox, history, and unread counts now exclude threads whose listings or other participants were deleted. [Message controller](../backend/src/controllers/messageController.js) |
| P1-08 | **The documented Node.js 18 minimum could not run the installed stack.** | **Fixed.** Setup and deployment docs, manifests, and lockfiles specify Node.js 24. [Root README](../README.md), [Frontend manifest](../frontend/package.json), [Backend manifest](../backend/package.json), [Vite 8 requirements](https://v8.vite.dev/blog/announcing-vite8#node-js-support) |

## P2 · Medium

| ID | Inconsistency and impact | Recommended correction |
| --- | --- | --- |
| P2-01 | **The browser route guard trusted the presence of a token.** | **Fixed.** The guard verifies the student session through /auth/me before showing a protected page, clears expired sessions, and lets the user retry a connection error. [Route guard](../frontend/src/components/ProtectedRoute.jsx) |
| P2-02 | **Sign-up validation differed across layers.** The browser's password rule was absent from the API, and the model only checked the stored hash. | **Fixed with P1-03.** The API validates name, phone, campus address, and password before signing up, and reports duplicate email or phone numbers as a conflict. [Login modal](../frontend/src/components/LoginModal.jsx), [Signup controller](../backend/src/controllers/userController.js) |
| P2-03 | **Login discarded the requested destination.** | **Fixed.** Login preserves a validated internal path, query string, and fragment across the sign-in flow, including expired-session redirects. [Session utilities](../frontend/src/utils/studentSession.js), [Landing page](../frontend/src/pages/LandingPage.jsx) |
| P2-04 | **Post forms and the API applied different field and upload rules.** | **Fixed.** The forms use the supported image formats and 5 MiB limit. The API validates report fields, dates, IDs, and image bytes and responds with JSON 4xx errors. [Post input validation](../backend/src/services/postInputs.js), [Upload middleware](../backend/src/middleware/uploadMiddleware.js), [Form validation](../frontend/src/utils/postForm.js) |
| P2-05 | **Managed assets could outlive a failed create or deleted listing.** | **Fixed.** The server validates the post before upload, records new asset IDs, and queues retryable cleanup for failed creates and owner or admin deletion. The worker leaves retained listings and legacy or external URLs without an authoritative ID alone. [Image lifecycle service](../backend/src/services/postImages.js), [Backend setup](../backend/README.md) |
| P2-06 | **History reads marked unseen incoming messages and left badges stale.** | **Fixed.** History marks only returned incoming message IDs. Visible live messages send exact read receipts, and the inbox and navigation badge refresh after reads. [Message controller](../backend/src/controllers/messageController.js), [Inbox](../frontend/src/pages/MessagesPage.jsx) |
| P2-07 | **Search interpreted punctuation as regex and allowed older responses to override newer ones.** | **Fixed.** Public and admin API searches share a bounded literal filter. Public search cancels superseded requests and displays errors with a retry action. [Post search validation](../backend/src/services/postInputs.js), [Inventory](../frontend/src/pages/PostsPage.jsx) |
| P2-08 | **HTTP could accept traffic before MongoDB connected.** | **Fixed.** Startup awaits MongoDB before listening, and /health/ready returns 503 when the connection is unavailable. [Server](../backend/server.js), [Readiness route](../backend/src/app.js) |
| P2-09 | **Setup documentation referred to a development proxy that did not exist.** | **Fixed.** Setup now documents direct API requests, both sides of local configuration, the production fallback, and a sample frontend environment. [Root README](../README.md), [Frontend README](../frontend/README.md), [Environment example](../frontend/.env.example) |
| P2-10 | **Frontend lint failed and automated coverage was limited.** | **Fixed.** Frontend lint passes. The backend suite covers managed uploads and image cleanup, exact chat read receipts, public search, and database readiness, alongside the previous P0 and P1 cases. [Backend regression suite](../backend/test/authorization.test.js) |
| P2-11 | **Upload logs contained Cloudinary configuration, response metadata and upload buffers.** | **Fixed.** Cloudinary startup and upload no longer log keys or file data. Upload failures return a stable message without the provider response. [Cloudinary setup](../backend/src/config/cloudinary.js), [Image lifecycle service](../backend/src/services/postImages.js) |

## P3 · Low

| ID | Inconsistency and impact | Recommended correction |
| --- | --- | --- |
| P3-01 | Documentation or legacy code inconsistency. | **Fixed.** Authentication docs now describe email verification and bearer tokens. |
| P3-02 | Documentation or legacy code inconsistency. | **Fixed.** Messaging and upload docs now reflect the implemented transports and Cloudinary flow. |
| P3-03 | Documentation or legacy code inconsistency. | **Fixed.** The unused legacy login page was removed and the route guide updated. |

## Verification

- Node.js `24.14.0` and npm `11.9.0`. Both app lockfiles installed successfully with `npm ci --offline --no-audit --no-fund`.
- Frontend production build passed with `npm run build -- --configLoader native`. The default loader failed in the Windows sandbox with `spawn EPERM` while Vite attempted to run `net use`.
- After the P0 fixes, `node --check` passed for all 25 backend JavaScript files. All three authorization tests passed with `node --test --test-isolation=none`. The default test runner could not spawn a worker in the Windows sandbox. The admin provisioner rejected missing configuration before attempting a database connection. Provisioning against MongoDB was outside verification.
- Frontend lint still fails as detailed in P2-10. The production build with the native config loader also passed after the P0 fixes.
- After the P1 changes, all six backend regression tests passed and the frontend production build passed with the native config loader. The API tests stubbed MongoDB and SMTP. Browser workflows and live SMTP delivery remain unverified.
- After merging the P1 fixes, all seven backend tests, the frontend build, and a mobile admin browser smoke test passed with local mocks. The P2 changes cleared the remaining lint findings.
- On the P2 branch, all eleven backend tests, frontend lint, and the production build passed. A headless Edge smoke test passed for expired sessions, returning to the requested route after login, out-of-order searches, visible request failures, and the mobile admin flow. Database, SMTP, and Cloudinary interactions used mocks.
- Authorization remediation follows [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [Socket.IO middleware guidance](https://socket.io/docs/v4/middlewares/), and [Socket.IO room guidance](https://socket.io/docs/v4/rooms/).
