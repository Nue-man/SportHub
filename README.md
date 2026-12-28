# SportHub — Multi-Sport Academy & Club Membership Management System

**Course:** SWEG5107 – Software Component Design (Addis Ababa Science and Technology University, 5th Year Software Engineering)  
**Project:** P6 — Member Management System  
**Architecture:** REST-only, 6 independently deployable student-owned NestJS components + Keycloak 26 (reused IdP) + Chapa Sandbox + PostgreSQL 16 (isolated logical DB per component) + React/Vite/Tailwind web portal.

> **Important architectural rules:**
> - **REST-only** component-to-component communication (no RabbitMQ, Kafka, or AsyncAPI).
> - Exactly **three application roles**: `ADMIN`, `RECEPTIONIST`, `MEMBER` (plus `INTERNAL_SERVICE` for service-to-service client-credentials JWTs).
> - **Authoritative ownership:** Lifecycle owns actual monthly (30-day) membership periods, expiry dates, activities, 7-day renewal window, minimal who/when approval/suspension/termination fields, and reminders (`T-7`, `T-3`, `T-0`). Billing owns monthly plans, pricing, and invoices (incl. `selected_activities`). Payment Adapter is domain-agnostic with durable `activation_deliveries` retries (`next_retry_at = NOW()`, fixed 30s delay, max 5 attempts → `FAILED_NEEDS_RETRY`, plus one Admin `Retry activation` button). Notification Management is pure/reusable with zero domain dependencies.
> - **QR security:** CSPRNG opaque tokens stored as `token_hash` (SHA-256) + `encrypted_token` (AES-256-GCM, IV + auth tag; `QR_ENCRYPTION_KEY` in env only). Unchanged across renewals; 7 verification outcomes incl. `NOT_ACTIVE` (`PENDING_APPROVAL`, `AWAITING_PAYMENT`, `REJECTED`). Raw tokens are never logged.
> - **Removed in v3.0:** No plan upgrades, no annual plans, no early renewal / future-period arrangements, no dashboards, no manual reconciliation screens, no detailed audit tables. On termination, remaining paid time is forfeited unless refunded manually by an Admin.

## Team Ownership (6 Students)

| # | Student (ID) | Component | Service Path | Port (internal) | Database |
|---|---|---|---|---|---|
| 1 | Mekdelawit Belay (`ETS0890/15`) | C1: Member Registration & Profile | `services/member-service` | `3001` | `sporthub_member` |
| 2 | Nueman Mohammednur (`ETS1101/15`) | C2: Membership Lifecycle | `services/lifecycle-service` | `3002` | `sporthub_lifecycle` |
| 3 | Meskerem Fekede (`ETS0914/15`) | C3: Membership Plans & Billing | `services/billing-service` | `3003` | `sporthub_billing` |
| 4 | Lamrot Hiwote (`ETS1542/15`) | C4: Payment Adapter | `services/payment-adapter` | `3004` | `sporthub_payment` |
| 5 | Mery Demissie (`ETS0909/15`) | C5: Notification Management | `services/notification-service` | `3005` | `sporthub_notification` |
| 6 | Liben Gebremedhin (`ETS0825/15`) | C6: Report Management | `services/report-service` | `3006` | `sporthub_report` |

## Repository Structure

```text
├── services/
│   ├── member-service/         # C1 — NestJS + Prisma + Dockerfile + tests
│   ├── lifecycle-service/      # C2 — NestJS + Prisma + Dockerfile + tests
│   ├── billing-service/        # C3 — NestJS + Prisma + Dockerfile + tests
│   ├── payment-adapter/        # C4 — NestJS + Prisma + Dockerfile + tests
│   ├── notification-service/   # C5 — NestJS + Prisma + Dockerfile + tests
│   └── report-service/         # C6 — NestJS + Prisma + Dockerfile + tests
├── apps/
│   └── web-portal/             # React 19 + Vite + TypeScript + Tailwind CSS
├── packages/
│   └── openapi/                # OpenAPI 3.1 YAML contracts for C1–C6
└── infra/
    ├── docker-compose.yml      # Acyclic Compose orchestration (11 containers)
    ├── nginx/nginx.conf        # Reverse proxy, rate limiting, blocks /internal/*
    ├── postgres/init-dbs.sh    # 7 logical databases + isolated DB users
    └── keycloak/sporthub-realm.json  # Auto-imported realm, roles, clients & demo users
```

## Quick Start (Docker Compose)

1. Ensure **Docker Desktop** is running.
2. Copy environment template and generate a real 32-byte `QR_ENCRYPTION_KEY`:
   ```bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   Paste the output into `QR_ENCRYPTION_KEY` in `.env`, and add your **Chapa Sandbox** test key (`CHASECK_TEST-...`) if testing live checkout.
3. Start the full stack:
   ```bash
   docker compose -f infra/docker-compose.yml --env-file .env up --build
   ```
4. Endpoints:
   - **Web Portal:** http://localhost:3000
   - **API Gateway:** http://localhost:8080/api/v1/
   - **Keycloak Admin / Realm:** http://localhost:8180 (realm: `sporthub`)
   - **Mailpit Web Inbox:** http://localhost:8025
   - **Swagger / OpenAPI (dev, per service inside container):** `/openapi.json` and `/docs`

## Synthetic Demo Accounts (Seeded in Keycloak — Dev Only)

| Role | Email | Password |
|---|---|---|
| `ADMIN` | `admin@sporthub.local` | `Admin123!` |
| `RECEPTIONIST` | `receptionist@sporthub.local` | `Reception123!` |
| `MEMBER` | `abebe.premium@sporthub.local` | `Member123!` |
| `MEMBER` | `sara.basic@sporthub.local` | `Member123!` |
| `MEMBER` | `dawit.standard@sporthub.local` | `Member123!` |

> All data in this repository is **synthetic / anonymized** — no real personal data is used (SWEG5107 Section 10).

## Local Service Commands (Without Docker)

Each service is fully independent—install, generate Prisma client, test, and build inside its folder:

```bash
cd services/member-service
npm install
npm run prisma:generate
npm test
npm run build
```

## Sports & Plans

- **Supported activities (5):** `Football`, `Basketball`, `Swimming`, `Gym`, `Tennis`
- **Plans (monthly 30-day only, no age category, no upgrades, no annual option):** `Basic` (1 sport), `Standard` (3 sports), `Premium` (5 sports)
- **Renewal rule:** Allowed from **7 days before expiry** (extends `expiry_date` by +30d) or **after expiry** (starts new 30d period from payment date). Suspended renewals never auto-reactivate; reactivation does not move dates.
- **Termination rule:** Remaining paid time is **forfeited** unless an Admin issues a manual refund outside SportHub.

## Citations & Reused Components

- **Keycloak 26** (Apache 2.0) — Authentication, OIDC, RS256 JWT, RBAC & OAuth2 client credentials
- **Chapa Sandbox API** — Test-mode Ethiopian payment integration
- **NestJS** (MIT), **Prisma ORM** (Apache 2.0), **PostgreSQL 16** (PostgreSQL License), **React / Vite / Tailwind CSS** (MIT), **Mailpit** (MIT), **`jose`** (MIT), **`pdfkit`** (MIT), **`exceljs`** (MIT), **`qrcode`** (MIT), **`nodemailer`** (MIT)
- *Update this section with AI tools used and what they were used for prior to final submission (SWEG5107 Section 10).*
