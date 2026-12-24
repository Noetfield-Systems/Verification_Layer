import { describe, expect, it } from 'bun:test'
import { founderResponseAuthState } from '../src/lib/founder-response-auth'

const dedicated = 'founder-response-dedicated-token-'.padEnd(64, 'x')
const legacy = 'legacy-sina-control-token-'.padEnd(64, 'y')

describe('Founder response verifier dedicated operator auth', () => {
  it('accepts the exact dedicated Founder response token', () => {
    expect(founderResponseAuthState('Bearer ' + dedicated, dedicated)).toBe('AUTHORIZED')
  })

  it('does not accept the legacy general Sina operator token', () => {
    expect(founderResponseAuthState('Bearer ' + legacy, dedicated)).toBe('UNAUTHORIZED')
  })

  it('reports missing dedicated configuration instead of silently falling back', () => {
    expect(founderResponseAuthState('Bearer ' + legacy, undefined)).toBe('UNCONFIGURED')
  })

  it('rejects a weak dedicated token even when supplied exactly', () => {
    expect(founderResponseAuthState('Bearer short', 'short')).toBe('UNCONFIGURED')
  })

  it('rejects missing or malformed authorization headers', () => {
    expect(founderResponseAuthState(null, dedicated)).toBe('UNAUTHORIZED')
    expect(founderResponseAuthState(dedicated, dedicated)).toBe('UNAUTHORIZED')
  })
})
