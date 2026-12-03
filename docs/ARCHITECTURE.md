# Swaply Capstone — System Architecture & Database ERD

## 1. High-Level System Architecture

```mermaid
flowchart LR
  User["Browser (React 18 + Vite)"] -->|HTTPS / REST /api/v1| Express["Express.js API v1 + RBAC"]
  User -->|WebSockets| SocketIO["Socket.IO Server"]
  Express --> RateLimit["Helmet + CORS + Rate Limiter"]
  Express --> Swagger["OpenAPI /api/v1/docs"]
  Express --> Jobs["Background Scheduler"]
  Express --> Media["Cloudinary / Local Uploads"]
  Express --> DB["PostgreSQL (Prod) / SQLite (Dev)"]
  SocketIO --> User
```

## 2. Entity-Relationship Diagram (12 Core Entities)

```mermaid
erDiagram
  USERS ||--o{ LISTINGS : owns
  USERS ||--o{ WISHLIST : saves
  LISTINGS ||--o{ WISHLIST : saved_in
  USERS ||--o{ REQUESTS : sends
  USERS ||--o{ REQUESTS : receives
  LISTINGS ||--o{ REQUESTS : targets
  REQUESTS ||--o| TRANSACTIONS : creates
  USERS ||--o{ TRANSACTIONS : participates
  TRANSACTIONS ||--o{ REVIEWS : has
  USERS ||--o{ CONVERSATIONS : joins
  CONVERSATIONS ||--o{ MESSAGES : contains
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ REPORTS : files
```

## 3. Role-Based Access Control (RBAC)
- **user**: Browse, list items, wishlist, send/accept/reject requests, complete transactions, review, chat, report.
- **moderator**: All `user` capabilities + `/dashboard` analytics, view/resolve/dismiss moderation reports, hide flagged listings.
- **admin**: All `moderator` capabilities + manage user roles (`user`/`moderator`/`admin`), suspend/activate accounts, trigger background analytics/cleanup jobs.
