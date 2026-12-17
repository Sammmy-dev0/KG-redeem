# Kami Games Keys (KG-redeem) — Digital Key Redemption & Automated Delivery Platform

A full-stack Next.js (App Router) + TypeScript + Tailwind CSS + PostgreSQL platform for authorized digital product key redemption, encrypted credential delivery, customer inventory management, and administrative operations.

## Tech Stack
- **Frontend & API**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Database**: PostgreSQL 16+ (`pg` connection pooling & atomic row-level locking)
- **Security**:
  - Passwords hashed with **Argon2id**
  - Inventory credentials encrypted at rest with **AES-256-GCM** (`DATA_ENCRYPTION_KEY`)
  - 24-character recovery codes hashed with **HMAC-SHA256** (`HMAC_PEPPER`)
  - Separate HttpOnly `SameSite=Lax` sessions for customers (`sid`) and admins (`asid`)
  - Origin-verified CSRF protection on all mutating endpoints
  - DB-backed login & redemption attempt rate limiting
  - Atomic transactions (`FOR UPDATE` + `SKIP LOCKED`) for key redemption and account replacement

## Quick Start

1. Copy `.env.example` to `.env` and generate 64-hex-character secrets:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run schema migration and seed demo data:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. Start development or production server:
   ```bash
   npm run dev
   ```

## Scripts
- `npm run dev` — Start development server
- `npm run build` — Production build
- `npm run start` — Start production server
- `npm run test` — Run Vitest suite
- `npm run db:migrate` — Apply `schema.sql` to PostgreSQL
- `npm run db:seed` — Seed demo admin, customer, products, encrypted stock, and sample keys
- `npm run db:backup` — Export logical JSON backup to `backups/`
