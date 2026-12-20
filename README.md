# Ledgerline

Ledgerline is a B2B operations dashboard for importing daily metrics, detecting anomalies, and triaging follow-up tickets. It uses Next.js App Router, TypeScript, PostgreSQL, Prisma, Zod, and Gemini with a deterministic triage fallback.

## Problem and use case

E-commerce operations teams often review revenue, refund rates, and conversion metrics across spreadsheets, then coordinate investigation in separate tools. That makes unusual changes easy to miss and follow-up difficult to track.

Ledgerline demonstrates a single workflow: an operations admin uploads daily metrics, the system highlights statistical outliers, and Gemini-assisted triage turns anomaly groups into tickets with recommended actions. Team members review assigned tickets, add investigation notes, and move work through resolution. Role-based access and an audit log make the workflow traceable.

For example, a sudden increase in refunds can be flagged against the metric's recent baseline, summarized with investigation steps, assigned to an operations member, and tracked alongside comments and status changes. Gemini enhances ticket summaries when configured; validated deterministic triage remains available when it is not.

## What the application does

- Imports validated CSV metrics for revenue, refund rate, and conversion rate.
- Detects anomalies with per-metric Z-scores and highlights trends on the dashboard.
- Creates and updates triage tickets with severity, Gemini-assisted summaries, and recommended actions.
- Supports admin/member workflows for assignment, status changes, comments, and read-only access.
- Records dataset and ticket actions in an audit history.

## Local setup

Requirements: Node.js 22+, npm, and Docker.

1. Install packages and prepare environment values:

   ```powershell
   npm ci
   Copy-Item .env.example .env
   ```

   Set `SESSION_SECRET` to at least 32 bytes. For demo accounts, set `DEMO_ADMIN_PASSWORD` and `DEMO_MEMBER_PASSWORD` to at least 12 characters each. `GEMINI_API_KEY` is optional; scans use deterministic fallback triage when it is absent.

2. Start PostgreSQL, apply the schema, and add demo data:

   ```powershell
   docker compose up -d postgres
   npx prisma migrate dev --config prisma7.config.ts
   npx prisma db seed --config prisma7.config.ts
   ```

3. Start the application:

   ```powershell
   npm run dev
   ```

   Open `http://localhost:3000`. Demo login buttons are available outside production after the demo users have been seeded.

CSV uploads expect headers `date,revenue,refund_rate,conversion_rate`; rates are ratios from 0 to 1. Uploads are limited to 5 MB and 10,000 rows.

## Architecture

- `src/app/api/` contains authenticated routes for uploads, scans, tickets, comments, datasets, dashboard metrics, and audit history. Mutations enforce roles server-side and write audit entries transactionally.
- `src/lib/anomaly.ts` calculates per-metric Z-scores. `src/lib/triage.ts` validates Gemini JSON and supplies deterministic fallback tickets.
- `src/components/` contains the dashboard, dataset, ticket, and audit views plus shared loading, empty, error, and badge components.
- `prisma/schema.prisma` defines the PostgreSQL data model; Prisma migrations are in `prisma/migrations/`.
- Technical trade-offs are recorded in [docs/decisions.md](./docs/decisions.md).

## Validation and deployment

```powershell
npx tsc --noEmit
npm run lint
npm run test
npx playwright install chromium
npm run test:e2e
npm run build
```

The Playwright triage test stubs authenticated API responses and does not require seeded database data. For production, build the standalone container with `docker build -t ledgerline .`, apply migrations with `npx prisma migrate deploy --config prisma7.config.ts`, and run the image with `DATABASE_URL`, `SESSION_SECRET`, and optional `GEMINI_API_KEY` configured. Demo login is disabled in production.
