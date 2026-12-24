# Verification Platform — deployment and runtime integration contract

**State reconciled:** 24 December 2026. The clean source repository and independent process-integrity endpoint are merged to `main`; the previously reserved `verification-layer-api` service and `verify.noetfield.com` domain are existing resources, currently offline until the staged release is commissioned. The older November deployment instructions below are superseded where they conflict with the canonical Founder OS database and Cloudflare-first placement decisions.

**Source:** `Noetfield-Systems/Verification_Layer` · Dockerfile root = `Dockerfile` · application port = 3000 · health endpoint = `GET /api/health`.

## Canonical database and data isolation

Use only the existing Founder-selected shared database target:
- Neon project: `noetfield-platform` (`noisy-hill-82052804`)
- Database: `noetfield`
- Branch: `app-v2-database-convergence-staging` (`br-ancient-sky-bfr9i6wf`)
- Prisma URL parameter: `schema=verification_layer`

The canonical database authority is [Sina Founder OS](https://github.com/Noetfield-Systems/sina_founder_os/blob/main/portfolio/CANONICAL-SHARED-DATABASE-AUTHORITY.md). The separate `verification_layer` schema keeps this service's models isolated from existing `app_v2`, `noetfield` and `public` objects. Do not provision or select a Railway PostgreSQL service, create a parallel database, switch to another Neon project/branch, or point Prisma at `public`.

The empty `verification_layer` schema was created idempotently on the exact canonical branch on 24 December 2026. The database URL is supplied through the existing `DATABASE_URL` variable; it must remain secret and must include `?schema=verification_layer` (or `&schema=verification_layer` when other query parameters exist).

## Release sequence

1. Use the reserved existing `verification-layer-api` service and `verify.noetfield.com` domain. Do not attach this repository to `platform-api`; that is a different app. Do not replace `www.noetfield.com`.
2. Connect the service to this repository's `main` branch, Dockerfile root = `Dockerfile`, Bun 1.3 and port 3000. Keep the existing DNS/domain mapping.
3. The first deployment's pre-deploy command may run the additive-only Prisma bootstrap `bunx prisma db push --skip-generate --schema prisma/schema.postgres.prisma`, with the canonical Neon URL scoped to `verification_layer`. Never add `--accept-data-loss`. After the initial schema is established, clear the one-time pre-deploy bootstrap and use reviewed migrations for subsequent releases.
4. Keep application data in schema `verification_layer`; the canonical Founder/Company OS schemas remain untouched.

## Required service variables — never commit values
   - `DATABASE_URL` (Railway Postgres URL)
   - `NOETFIELD_RECEIPT_SECRET` (unique >= 32 random bytes)
   - `NOETFIELD_VERIFIER_SECRET` (a *different* unique >= 32 random bytes)
   - `NOETFIELD_SINA_CONTROL_TOKEN` (general Sina operator token; unique >= 32 random bytes)
   - `NOETFIELD_FOUNDER_RESPONSE_CONTROL_TOKEN` (a separate unique >= 32 random bytes, used only by `/api/internal/v1/founder-response/verify`; do not reuse the general Sina token)
   - `NOETFIELD_FOUNDER_EXPERIENCE_POLICY_SHA256` (required only to enable the internal Founder response-integrity endpoint; exactly 64 lowercase hex characters for the canonical Founder OS directive file; keep synchronized to its reviewed source revision)
   - `RESEND_API_KEY` and `NOETFIELD_EMAIL_FROM` (verified sending domain)
   - `NOETFIELD_PUBLIC_BASE_URL=https://verify.noetfield.com`
   - `NOETFIELD_FREE_TIER_LIMIT=100`, `NOETFIELD_FREE_TIER_WINDOW_DAYS=30`
   - `NOETFIELD_COST_PER_VERIFY_USD=0.0008` (an ESTIMATE, not real provider metering)
   - Optionally `NOETFIELD_DEMO_SEED_TOKEN` for operator-only synthetic data — **never use production customer DB for demos**.
6. Set Railway healthcheck separately and verify a 200 response from `GET /api/health` after DB connectivity. Then map `verify.noetfield.com` using DNS / Railway custom domain; never replace existing root or platform subdomains without independent approvals.
7. Configure email-provider rate limiting, abuse protection, retry policy, error monitoring, and DB backups before public traffic. These are external infrastructure requirements, not supplied by this codebase.

## Build and preflight

The project includes a Bun lockfile. Build in Railway from `Dockerfile` with Bun 1.3, then check the build logs. Local scripts (`bun run lint`, `bun run build`) require dependencies to be installed. Release only after typechecking and build pass in a networked environment — a syntax parser is not a substitute.

## Live smoke suite — required gates

Use two DIFFERENT verified email addresses. For each complete POST `/api/signup` → emailed code → PUT `/api/signup`, then open dashboard with that recipient's key.

- A and B must have different project IDs, keys, 0 initial verifications, and no access to one another's ID, detail view, PDF, receipt, project filters or API-key management.
- A submits a known PASS artifact, then a known FAIL artifact; both appear in A only.
- Re-submit the same artifact to A 100x: one verdict hash and one stored verification. Submit the same artifact as B: independent hash and record scoped to B.
- Revoke a spare key; confirm 401 for that key and no self-revoke of the only active key.
- Confirm monthly free tier is scoped at the **project** level, not a newly minted key; test concurrent requests as well (known race condition).
- Verify no public demo seed, no unauthenticated Sina execution, no cross-tenant receipt/PDF exposure, no missing production secret defaults.
- Independently check HMAC/attestation semantics; the current verifier is in-process and is **NOT** a separate security boundary. Do not market it as a third-party cryptographic attestation.
- Validate Stripe billing before advertising paid plan checkout. Current $49 Pro is a proposal/inquiry, **not** an active subscription flow.

## Honest production scope

This release candidate hardens public signup and tenant API authorization. It does **not** include external security testing, audited billing, high-concurrency quota transactions, a separately isolated verifier, identity provider-grade sessions, SAML, or SOC 2 certification. API keys are still cached in browser localStorage and so require XSS controls and preferably a future HttpOnly session redesign.
