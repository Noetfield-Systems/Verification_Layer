import { timingSafeEqual } from 'node:crypto'

export type FounderResponseAuthState = 'AUTHORIZED' | 'UNAUTHORIZED' | 'UNCONFIGURED'

/**
 * Dedicated, constant-time bearer check for the Founder response verifier.
 * This credential is intentionally separate from NOETFIELD_SINA_CONTROL_TOKEN,
 * which remains the auth boundary for the pre-existing operator APIs.
 */
export function founderResponseAuthState(
  authorization: string | null,
  dedicatedToken: string | undefined,
): FounderResponseAuthState {
  if (!dedicatedToken || dedicatedToken.length < 32) return 'UNCONFIGURED'
  if (!authorization?.startsWith('Bearer ')) return 'UNAUTHORIZED'

  const supplied = Buffer.from(authorization.slice(7), 'utf8')
  const expected = Buffer.from(dedicatedToken, 'utf8')
  if (supplied.length !== expected.length) return 'UNAUTHORIZED'
  return timingSafeEqual(supplied, expected) ? 'AUTHORIZED' : 'UNAUTHORIZED'
}
