# Edu by DeenJourney

Edu by DeenJourney is an all-in-one interactive teaching, live whiteboard, classroom management, and AI education platform built with React, Vite, TypeScript, Express, WebSockets, and SQLite (`better-sqlite3`).

## Local Development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env` and configure your environment variables before starting.

## Deploy

Edu by DeenJourney runs as a single Node.js service (Express + WebSockets + built Vite frontend in `dist/`), ready for Render, Railway, or Google Cloud Run.

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Health check endpoint:** `GET /api/health` (returns `{ "ok": true }`)
- **Required environment variables:**
  - `GEMINI_API_KEY` — Google Gemini API key for AI teaching, grading, PDF/PPT explanation, and study assistant features
  - `FOUNDER_PASSCODE` — Passcode for the Founder Admin portal
  - `SESSION_SECRET` — Secret key for signing user sessions and media tokens (use a random 32+ character string)
- **Optional environment variables:**
  - `PORT` — HTTP listening port (defaults to `3000`; binds to `0.0.0.0`)
  - `FOUNDER_EMAIL` — Founder Admin email address
  - `GEMINI_MODEL` — Override the Gemini model name (defaults to `gemini-2.5-flash`)
- **Persistent storage:** Mount a persistent disk / volume at the `data/` directory (`data/deskboard.db`, `data/recordings/`, `data/uploads/`, and `data/.session_secret`) so database records, uploads, and session keys survive deploys and container restarts.
