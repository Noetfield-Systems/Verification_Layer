/**
 * G7 — Deploy Token
 *
 * On PASS, Noetfield issues a short-lived HMAC token bound to the artifact
 * hash. Infrastructure (Cloudflare, Railway, AWS) calls /api/v1/verify-token
 * to check the token before deploying the artifact.
 *
 * Token format:  nf_tok_<version>.<expiryUnix>.<hmacHex>
 *   - version: policy version (so a policy bump invalidates old tokens)
 *   - expiryUnix: seconds since epoch when the token expires
 *   - hmacHex: HMAC-SHA256(secret, project_id + "|" + artifact_hash + "|" + expiryUnix + "|" + version)
 *
 * Bound to project_id + artifact_hash: re-computing the HMAC for a
 * different project or hash fails (cross-tenant replay rejection).
 * 15-minute TTL (configurable in POLICY_CONFIG.tokenTtlSeconds).
 */

import { timingSafeEqual } from 'crypto'
import { hmacSha256 } from './hash'
import { POLICY_CONFIG, POLICY_VERSION } from './gates'

const TOKEN_PREFIX = 'nf_tok'
const MAX_UNIX_SECONDS = 8_640_000_000_000 // largest valid ECMAScript Date, in seconds
const TOKEN_PATTERN = /^nf_tok_([1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,12})\.([a-f0-9]{64})$/

// Project IDs are generated CUIDs; bounded opaque fixture/legacy IDs also fit.
// A separator, whitespace, empty or non-string value is not a project identity.
export function isValidProjectId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === value && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)
}

export function isValidArtifactHash(value: unknown): value is string {
  return typeof value === 'string' && value.length === 71 && /^sha256:[a-f0-9]{64}$/.test(value)
}

function isValidUnix(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_UNIX_SECONDS
}

export interface IssuedToken {
  token: string
  expiryUnix: number
  expiresAt: string // ISO
}

export function issueDeployToken(
  secret: string,
  artifactHash: string,
  issuedAtUnix: number,
  projectId: string,
): IssuedToken | null {
  if (!isValidProjectId(projectId) || !isValidArtifactHash(artifactHash) || !isValidUnix(issuedAtUnix)) return null
  const expiryUnix = issuedAtUnix + POLICY_CONFIG.tokenTtlSeconds
  if (!isValidUnix(expiryUnix)) return null
  // Bind to issuing project/tenant too: same artifact verified by two
  // tenants must not yield a cross-tenant replayable token (MUSE-09).
  const payload = `${projectId}|${artifactHash}|${expiryUnix}|${POLICY_VERSION}`
  const mac = hmacSha256(secret, payload)
  return {
    token: `${TOKEN_PREFIX}_${POLICY_VERSION}.${expiryUnix}.${mac}`,
    expiryUnix,
    expiresAt: new Date(expiryUnix * 1000).toISOString(),
  }
}

export interface TokenVerification {
  valid: boolean
  expired: boolean
  signatureValid: boolean
  artifactHashMatches: boolean
  expiry: string | null
  verdictHash: string | null
  reason: string
}

/**
 * Verify a deploy token presented by infrastructure.
 * `expectedArtifactHash` is the hash of the artifact the infrastructure is
 * about to deploy. The token is only valid if it was issued for the same hash.
 */
export function verifyDeployToken(
  secret: string,
  token: string,
  expectedArtifactHash: string,
  nowUnix: number,
  expectedProjectId: string,
  verdictHashLookup?: (artifactHash: string) => string | null,
): TokenVerification {
  const invalid = (reason: string): TokenVerification => ({
    valid: false, expired: false, signatureValid: false, artifactHashMatches: false,
    expiry: null, verdictHash: null, reason,
  })
  if (!isValidProjectId(expectedProjectId)) return invalid('invalid project identity')
  if (!isValidArtifactHash(expectedArtifactHash)) return invalid('invalid artifact hash')
  if (!isValidUnix(nowUnix)) return invalid('invalid verification time')
  if (typeof token !== 'string' || token.length > 128) return invalid('malformed token')
  const parts = TOKEN_PATTERN.exec(token)
  if (!parts || parts[0] !== token) return invalid('malformed token')
  const version = Number(parts[1])
  const expiry = Number(parts[2])
  const mac = parts[3]
  if (!isValidUnix(expiry)) return invalid('invalid expiry')
  if (version !== POLICY_VERSION) {
    return {
      valid: false,
      expired: false,
      signatureValid: false,
      artifactHashMatches: false,
      expiry: new Date(expiry * 1000).toISOString(),
      verdictHash: null,
      reason: `policy version mismatch: token v${version}, engine v${POLICY_VERSION}`,
    }
  }
  const expectedMac = hmacSha256(secret, `${expectedProjectId}|${expectedArtifactHash}|${expiry}|${version}`)
  const macBuf = Buffer.from(mac)
  const expectedBuf = Buffer.from(expectedMac)
  const signatureValid =
    macBuf.length === expectedBuf.length && timingSafeEqual(macBuf, expectedBuf)
  const expired = nowUnix >= expiry
  const artifactHashMatches = signatureValid // signature already binds hash
  const verdictHash = signatureValid && !expired && verdictHashLookup ? verdictHashLookup(expectedArtifactHash) : null
  const valid = signatureValid && !expired
  return {
    valid,
    expired,
    signatureValid,
    artifactHashMatches,
    expiry: new Date(expiry * 1000).toISOString(),
    verdictHash,
    reason: valid
      ? 'ok'
      : !signatureValid
        ? 'signature does not match project and artifact'
        : 'token expired',
  }
}

export const DEPLOY_TOKEN_PREFIX = TOKEN_PREFIX
