# Swaply — Community Fashion Marketplace (Capstone Edition)

Full-stack community fashion marketplace built with **React 18 + Vite**, **Node.js + Express (`/api/v1`)**, **Socket.IO**, **Chart.js**, **Swagger/OpenAPI**, **PostgreSQL** (with zero-setup SQLite local fallback), and **Cloudinary** cloud media support.

## Architecture & Docs
- **System Architecture & ERD:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Live Swagger API Docs:** `http://localhost:3000/api/v1/docs`
- **Health Check:** `http://localhost:3000/api/v1/health`

## Demo Credentials (All 3 RBAC Roles)
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@swaply.com` | `Swaply123!` |
| **Moderator** | `mod@swaply.com` | `Swaply123!` |
| **User** | `demo@swaply.com` | `Swaply123!` |
| **User 2** | `mariam@swaply.com` | `Swaply123!` |

## Local Setup & Run
1. Install dependencies:
   ```bash
   npm run install:all
   ```
2. Run database migrations & seed demo data:
   ```bash
   npm run migrate
   npm run seed
   ```
3. Run automated tests (Backend + Frontend):
   ```bash
   npm test
   ```
4. Build the React frontend & start the unified server:
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:3000` (or run `npm run dev` in `backend` and `npm run dev` in `frontend` for hot-reload on `http://localhost:5173`).

## Cloud Deployment (Render / Railway + Neon / Supabase + Cloudinary)
1. Push repository to GitHub (`.github/workflows/ci.yml` runs tests & build automatically on `main`).
2. Provision a PostgreSQL database (e.g., Neon, Supabase, or Render Postgres via `render.yaml`).
3. Set environment variables in your host:
   - `NODE_ENV=production`
   - `SESSION_SECRET=<long-random-secret>`
   - `DATABASE_URL=<postgresql-connection-string>`
   - `CORS_ORIGIN=https://your-live-domain.onrender.com`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (optional for cloud image uploads)
4. Deploy using `render.yaml` (`npm run build && npm run migrate && npm run seed && npm start`).
