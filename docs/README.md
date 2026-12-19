# Campus Lost & Found - Documentation

Welcome to the documentation for the Campus Lost & Found project! This repository contains a full-stack web application for reporting and recovering lost items on campus.

## Documentation Index

- [Project audit](./Project-Audit.md) - Prioritized findings and fix status.
- [Architecture & Tech Stack](./Architecture.md) - High-level overview of the technologies used.
- [Backend Documentation](./Backend.md) - Details on API endpoints, database models, file uploads, and websockets.
- [Frontend Documentation](./Frontend.md) - Information about the React application structure, routing, and key components.
- [Interview Preparation](./Interview_Prep.md) - A guide designed to help you prepare for an interview, featuring likely questions, architectural decisions, and conceptual explanations based on this project.

## Getting Started

Use Node.js 24 LTS and two terminals to run the project locally.

**Terminal 1 (Backend)**
```bash
cd backend
npm install
npm run dev
```

**Terminal 2 (Frontend)**
```bash
cd frontend
npm install
npm run dev
```

Copy `backend/.env.example` to `backend/.env` and configure MongoDB, JWT, SMTP and Cloudinary. Copy `frontend/.env.example` to `frontend/.env.local` if you need to override the local API address. The frontend calls the API directly, so align its `VITE_API_BASE_URL` with the backend `PORT` and the backend `CLIENT_URL` with the frontend origin.
