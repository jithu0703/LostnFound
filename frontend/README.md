# Frontend

React client for the Campus Lost & Found application.

## Stack

- **Build tool** — Vite
- **UI** — React 19 with the React Compiler
- **Language** — JavaScript

The React Compiler handles memoization automatically — avoid manually adding `useMemo`, `useCallback`, or `memo()` wrappers unless you have a specific reason to override the compiler's output.

---

## Setup

**1. Install dependencies**

Use Node.js 24 LTS.

```bash
npm install
```

**2. Configure the API base URL**

The browser sends requests directly to `VITE_API_BASE_URL`. The default is `http://localhost:5000/api`. Copy `.env.example` to `.env.local` and change that URL when you change the backend port or host. Set the backend `CLIENT_URL` to the frontend origin (normally `http://localhost:5173`).

For production builds, set `VITE_API_BASE_URL` to the deployed backend URL including `/api` before running the build. An unset value embeds the localhost default in the bundle. The frontend also uses the configured URL to locate its Socket.IO server.

**3. Start the dev server**

```bash
npm run dev
```

**Other commands**

```bash
npm run build    # production build → dist/
npm run preview  # preview the production build locally
```

---

## Project Structure

```
frontend/
├── public/
└── src/
    ├── assets/
    ├── components/
    ├── pages/
    ├── hooks/
    ├── services/      # API call functions
    ├── context/       # React context providers
    ├── utils/
    └── main.jsx
```

---

## Notes

- API requests should go through the `services/` layer rather than calling `fetch` directly in components.
- Auth state is managed via context and persists across page reloads using the HTTP-only session cookie set by the backend — there is no token stored in `localStorage`.
