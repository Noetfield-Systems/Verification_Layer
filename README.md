# Noetfield Verification Layer

Governed artifact verification with eight deterministic gates, project-scoped API keys, signed receipts, a customer dashboard and a PostgreSQL-backed audit trail.

**Security:** API keys and email OTPs must never be committed. Do not promote the previous sandbox's `.env` or SQLite database. This service requires PostgreSQL and live `NOETFIELD_RECEIPT_SECRET`, `NOETFIELD_VERIFIER_SECRET` and `NOETFIELD_SINA_CONTROL_TOKEN` before public signup.

## Build and tests

```bash
bun install --frozen-lockfile
cp prisma/schema.postgres.prisma prisma/schema.prisma
DATABASE_URL='postgresql://...' bunx prisma generate
DATABASE_URL='postgresql://...' bunx prisma db push --skip-generate
bun run lint
bunx tsc --noEmit
bun run build
node tests/engine-regression.cjs
node tests/e2e-api.mjs  # real PostgreSQL and mock email transport, CI=true
```

GitHub Actions runs integration tests against a disposable Postgres service; E2E covers email OTP, two-tenancy, 8-gate verification, receipt isolation, idempotency, free-tier quota and concurrent requests. Details: `download/docs/deploy-to-production.md` and `RELEASE_NOTES.md`.

**Scope:** Deterministic artifact checks and HMAC receipt signatures are not equivalent to an independently audited software supply chain, cryptographic non-repudiation, or a third-party verifier. Upgrade claims only after separate verification infrastructure exists.


## Founder response process-integrity endpoint

The internal `POST /api/internal/v1/founder-response/verify` route is separate from the eight artifact-verification gates. It requires a dedicated `NOETFIELD_FOUNDER_RESPONSE_CONTROL_TOKEN` bearer secret (minimum 32 characters), distinct from the general `NOETFIELD_SINA_CONTROL_TOKEN` used by other Sina operator APIs. It checks a typed Founder-experience response frame against `NOETFIELD_FOUNDER_EXPERIENCE_POLICY_SHA256`, verifies the reported private Brain scope and authority boundary, hashes the exact response without persisting its text, signs a process receipt with the already separate `NOETFIELD_VERIFIER_SECRET`, and records that receipt in the existing PostgreSQL AuditLog. The receipt means **process integrity only**; it does not certify the truth, ontology or scientific validity of the experience or hypothesis. No word blacklist is used. The route returns 503 until the policy SHA-256 pin is configured.

Required additional service variables when enabling this endpoint: `NOETFIELD_FOUNDER_EXPERIENCE_POLICY_SHA256` (64 lowercase hex characters computed from the exact canonical Founder OS directive file) and `NOETFIELD_FOUNDER_RESPONSE_CONTROL_TOKEN` (dedicated bearer secret, minimum 32 characters). Do not reuse or replace `NOETFIELD_SINA_CONTROL_TOKEN`. Never use an unpinned policy revision. The route does not change G0–G7.


## Execution Fabric scope boundary

This repository continues to own its documented product/content/business artifact gates. It does not claim source-to-build provenance, NCSP permit/lease verification or SLSA-level supply-chain proof. Those are a separate proposed execution-verifier scope; see [execution-fabric-boundary.md](docs/execution-fabric-boundary.md). Both independent results may be required for publication, and neither substitutes for the other.
