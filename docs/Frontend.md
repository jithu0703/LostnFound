# Frontend Documentation

The frontend is a Single Page Application (SPA) built with React 19 and Vite.

## Tooling Highlights

- **Vite**: Provides lightning-fast Hot Module Replacement (HMR) during development and highly optimized rollup builds for production.
- **Babel React Compiler**: Automatically memoizes components and hooks. This means we don't have to manually write `useMemo` and `useCallback` to prevent unnecessary re-renders, greatly improving default performance.

## Routing (`App.jsx`)

React Router v7 is used to manage navigation without full page reloads.

Key Routes:
- `/`: `LandingPage.jsx` - The marketing/home page.
- `/posts`: `PostsPage.jsx` - The main feed showing lost and found items.
- `/posts/:id`: `PostDetailsPage.jsx` - Detailed view of a specific item.
- Student login and signup open in `LoginModal.jsx` on the landing page.
- `/messages` opens the protected chat page.
- `/admin/login` and `/admin/posts` provide admin sign-in and moderation.

## Key Components

- **Navbar (`Navbar.jsx`)**: Global navigation. Handles checking authentication state and displays conditional links (e.g., Login vs Logout/Messages).
- **Post Forms (`PostFoundForm.jsx`, `ReportLostForm.jsx`)**: Forms that use `FormData` API to handle image uploads and text data, sending `multipart/form-data` to the backend.
- **ProtectedRoute (`ProtectedRoute.jsx`)**: A wrapper component that checks if a user is authenticated. If not, it redirects them to the login page/modal.

## State Management

State is primarily managed locally within components using React hooks (`useState`, `useEffect`).
Student and admin sessions use separate localStorage entries and API clients.

### API Communication

Axios is used for HTTP requests.
- The student Axios interceptor attaches the localStorage token as a bearer token. The admin client uses a separate admin token.

### Real-Time Sockets

`MessagesPage.jsx` connects to the API origin with `socket.io-client` and supplies the student token in the handshake.
- It listens for `receiveMessage` events to update the local chat state immediately, providing a seamless user experience.
