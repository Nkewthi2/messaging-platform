# Convo (`messaging-platform`)

A realtime web messaging platform built with Spring Boot, React, WebSocket (STOMP/SockJS), PostgreSQL, MongoDB, and Redis.

## Purpose

This repository contains the full-stack source code for **Convo**, a 1-to-1 and group chat application featuring:

- **Authentication & Security:** JWT authentication, Redis-backed token revocation and user auth caching, password change, role-based access control (`USER` / `ADMIN`), and an admin-only Security Audit Log (`LOGIN`, `REGISTER`, `PASSWORD_CHANGED`, `TOKEN_REVOKED`).
- **Realtime Messaging:** REST + STOMP/SockJS message delivery, optimistic UI with retry, cursor-based message history pagination, typing indicators, read receipts, and realtime avatar/profile sync.
- **Presence:** Multi-tab online/offline status and last-seen tracking backed by Redis and WebSocket events.
- **Frontend UX:** Responsive light/dark theme, live `VI` / `EN` language switching, circular avatar cropping, Messenger-style grouped message bubbles, and lazy draft conversations.

## Status

**Active** — Deployed and maintained on `main`.

- **Web App (Vercel):** https://messaging-platform-ecru.vercel.app
- **Backend API (Render):** https://messaging-platform-rljf.onrender.com/api/health
- **Automated Tests:** 45 JUnit 5 / Mockito / Spring Boot MockMvc tests (`86.2%` line coverage across core services via JaCoCo), verified on GitHub Actions CI.

## Directory Layout

| Path | Description |
| --- | --- |
| [`backend/`](backend/) | Spring Boot 3.5 (Java 21) REST API, STOMP WebSocket broker, Flyway migrations, and JUnit 5 test suite. |
| [`frontend/`](frontend/) | React 19 + TypeScript + Vite 8 + Tailwind CSS client application. |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | GitHub Actions CI running backend tests (with JaCoCo report artifact) and frontend production builds. |
| [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) | Scheduled health-check workflow for the Render free-tier backend. |
| [`docker-compose.dev.yml`](docker-compose.dev.yml) | Local development Docker Compose configuration. |

## Usage

### Prerequisites

- **Java 21** (Eclipse Temurin) and **Maven 3.9+**
- **Node.js 22+** and **npm**
- **PostgreSQL 16+**, **MongoDB 7+**, and optionally **Redis 7+** (the backend falls back gracefully to in-memory storage if Redis is unavailable locally)

### 1. Configure Environment Variables

Create `backend/.env.local` (gitignored) with your database and secret settings:

```properties
SPRING_DATASOURCE_URL=jdbc:postgresql://<host>/neondb?sslmode=require
SPRING_DATASOURCE_USERNAME=<user>
SPRING_DATASOURCE_PASSWORD=<password>
SPRING_FLYWAY_URL=jdbc:postgresql://<host>/neondb?sslmode=require
SPRING_FLYWAY_USER=<user>
SPRING_FLYWAY_PASSWORD=<password>
SPRING_DATA_MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/messaging?retryWrites=true&w=majority
SPRING_DATA_REDIS_URL=redis://:123456@localhost:6379
SPRING_JPA_HIBERNATE_DDL_AUTO=update
APP_JWT_SECRET=<base64-encoded-secret-at-least-32-bytes>
```

For production frontend builds, set:

```env
VITE_API_URL=https://<backend-host>/api
VITE_WS_URL=https://<backend-host>/ws
```

### 2. Run Locally

**Backend (port `8080`):**

```bash
cd backend
mvn spring-boot:run -DskipTests
```

**Frontend (port `5173`):**

```bash
cd frontend
npm install
npm run dev
```

**Optional local Redis (port `6379`):**

```bash
docker run -d --name messaging-redis-dev -p 6379:6379 redis:7-alpine redis-server --requirepass 123456
```

### 3. Build & Run Tests

**Backend Unit & Integration Tests + JaCoCo Coverage Report:**

```bash
cd backend
mvn test
```

The test suite runs against an isolated in-memory H2 database (`application-test.properties`) and generates a coverage report at `backend/target/site/jacoco/index.html`.

**Frontend Type Check & Production Build:**

```bash
cd frontend
npm run build
```

## Documentation & Key References

- **Backend Configuration:** [`backend/src/main/resources/application.properties`](backend/src/main/resources/application.properties)
- **Database Migrations (Flyway):** [`backend/src/main/resources/db/migration/`](backend/src/main/resources/db/migration/)
- **Backend Container:** [`backend/Dockerfile`](backend/Dockerfile)
- **Frontend Routing & SPA Rewrites:** [`frontend/vercel.json`](frontend/vercel.json)
- **CI/CD Workflows:** [`.github/workflows/`](.github/workflows/)

### Core API Endpoints

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/change-password`, `POST /api/auth/logout`
- `GET /api/users/me`, `PUT /api/users/me`, `GET /api/users/search?q=...`, `GET /api/users/presence?ids=...`
- `GET /api/conversation`, `POST /api/conversation/create`, `PUT /api/conversation/{id}/name`
- `GET /api/conversations/{id}/messages?before=<iso>&limit=30`, `POST /api/conversations/{id}/messages`, `POST /api/conversations/{id}/messages/read`
- `GET /api/admin/audit-logs` (`ROLE_ADMIN` only)
- `GET /api/health`

## Points of Contact

- **Maintainer:** [@Nkewthi2](https://github.com/Nkewthi2)
- **Issues & Bug Reports:** https://github.com/Nkewthi2/messaging-platform/issues
