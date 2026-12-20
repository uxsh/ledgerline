# Ledgerline technical decisions

## PostgreSQL and Prisma

Use PostgreSQL for relational datasets, metric records, tickets, comments, and audit history. Prisma migrations keep local Docker and Neon schemas reproducible; Prisma 7 uses the PostgreSQL driver adapter.

## Session security

Use signed, short-lived JWTs in HttpOnly, SameSite cookies. Passwords are hashed with scrypt, and every protected mutation enforces authentication and role permissions on the server. Demo login is disabled in production.

## Anomaly triage

Calculate Z-scores independently for each metric. Send anomaly groups to Gemini as structured JSON, validate the response with Zod, and use deterministic rules if the provider is unavailable or returns invalid data.

## Audit consistency

Commit multi-table mutations and their audit records in the same Prisma transaction so successful changes have a corresponding history entry.
