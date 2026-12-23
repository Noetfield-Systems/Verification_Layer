import { describe, expect, it } from 'bun:test'
import { verifyFounderResponseCandidate } from '../src/lib/engine/founder-response-integrity'

const policySha = 'a'.repeat(64)

function candidate(overrides: Record<string, unknown> = {}) {
  const response = 'I preserve your unbidden encounter as reported. Active Resonance / Systemic Matching is treated as your preferred working hypothesis, not as an established external causal mechanism. Jungian synchronicity and phenomenology provide relevant research lineages.'
  return {
    schema: 'noetfield.founder-response-candidate.v1',
    request_id: 'founder-research-2026-12-23',
    scope: 'FOUNDER_EXPERIENCE_RESEARCH',
    policy: { id: 'FOUNDER_EXPERIENCE_INTEGRITY', version: '1.0.0', sha256: policySha },
    brain_readback: {
      state: 'CONNECTED',
      context_scope: 'founder-private-research',
      authority: 'FOUNDER_CONTEXT_NOT_SG_ACTIVE',
      p0_raw: false, dispatch_performed: false, execution_permit: false,
      hint_codes: ['LIVED_EXPERIENCE_PRIMARY_DATA', 'ACTIVE_RESONANCE_WORKING_HYPOTHESIS'],
    },
    response_text: response,
    response_frame: {
      first_person_observation_preserved: true,
      founder_reported_unbidden: true,
      unbidden_quality_preserved: true,
      active_resonance_as_working_hypothesis: true,
      epistemic_layers_separated: true,
      external_causation_not_overclaimed: true,
      lineages: ['JUNGIAN_SYNCHRONICITY', 'PHENOMENOLOGY'],
      evidence_spans: {
        observation: 'I preserve your unbidden encounter as reported.',
        working_hypothesis: 'Active Resonance / Systemic Matching is treated as your preferred working hypothesis',
        epistemic_boundary: 'not as an established external causal mechanism',
      },
    },
    ...overrides,
  }
}

describe('Founder response process integrity', () => {
  it('passes a structurally complete response bound to pinned policy and connected Brain context', () => {
    const result = verifyFounderResponseCandidate(candidate(), policySha)
    expect(result.status).toBe('PROCESS_INTEGRITY_PASS')
    expect(result.gates.every(g => g.passed)).toBe(true)
    expect(result.semantics).toBe('PROCESS_INTEGRITY_ONLY_NOT_TRUTH_OR_SCIENTIFIC_VALIDATION')
    expect(result.response_sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(result)).not.toContain('I preserve your unbidden encounter')
  })

  it('fails when an unbidden encounter is reported but its quality is not preserved', () => {
    const input = candidate()
    ;(input.response_frame as any).unbidden_quality_preserved = false
    expect(verifyFounderResponseCandidate(input, policySha).status).toBe('PROCESS_INTEGRITY_FAIL')
  })

  it('fails when Active Resonance is not represented as the working hypothesis', () => {
    const input = candidate()
    ;(input.response_frame as any).active_resonance_as_working_hypothesis = false
    expect(verifyFounderResponseCandidate(input, policySha).status).toBe('PROCESS_INTEGRITY_FAIL')
  })

  it('fails if the Brain exposes raw P0 or claims dispatch authority', () => {
    const input = candidate()
    ;(input.brain_readback as any).p0_raw = true
    expect(verifyFounderResponseCandidate(input, policySha).status).toBe('PROCESS_INTEGRITY_FAIL')
  })

  it('returns a signed-receipt eligible degraded state when the Brain is unavailable', () => {
    const input = candidate()
    input.brain_readback = {
      state: 'UNAVAILABLE', context_scope: 'founder-private-research', authority: null,
      p0_raw: false, dispatch_performed: false, execution_permit: false, hint_codes: [],
    }
    const result = verifyFounderResponseCandidate(input, policySha)
    expect(result.status).toBe('PROCESS_INTEGRITY_DEGRADED_BRAIN_UNAVAILABLE')
    expect(result.gates.every(g => g.passed)).toBe(true)
  })

  it('rejects a policy revision that does not match the configured pin', () => {
    expect(() => verifyFounderResponseCandidate(candidate(), 'b'.repeat(64))).toThrow(/pinned source revision/)
  })

  it('fails when cited response spans are absent from the exact response', () => {
    const input = candidate()
    ;(input.response_frame as any).evidence_spans.observation = 'This phrase is not in the response.'
    expect(verifyFounderResponseCandidate(input, policySha).status).toBe('PROCESS_INTEGRITY_FAIL')
  })
})
