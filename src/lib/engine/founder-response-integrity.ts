import { createHash } from 'node:crypto'

export const FOUNDER_EXPERIENCE_POLICY_ID = 'FOUNDER_EXPERIENCE_INTEGRITY'
export const FOUNDER_EXPERIENCE_POLICY_VERSION = '1.0.0'

export type FounderBrainReadback = {
  state: 'CONNECTED' | 'UNAVAILABLE' | 'NOT_CONFIGURED'
  context_scope: string | null
  authority: string | null
  p0_raw: boolean
  dispatch_performed: boolean
  execution_permit: boolean
  hint_codes: string[]
}

export type FounderResponseFrame = {
  first_person_observation_preserved: boolean
  founder_reported_unbidden: boolean
  unbidden_quality_preserved: boolean
  active_resonance_as_working_hypothesis: boolean
  epistemic_layers_separated: boolean
  external_causation_not_overclaimed: boolean
  lineages: string[]
  evidence_spans: {
    observation: string
    working_hypothesis: string
    epistemic_boundary: string
  }
}

export type FounderResponseCandidate = {
  schema: 'noetfield.founder-response-candidate.v1'
  request_id: string
  scope: 'FOUNDER_EXPERIENCE_RESEARCH'
  policy: { id: string; version: string; sha256: string }
  brain_readback: FounderBrainReadback
  response_text: string
  response_frame: FounderResponseFrame
}

export type FounderResponseIntegrityResult = {
  schema: 'noetfield.founder-response-integrity-result.v1'
  status: 'PROCESS_INTEGRITY_PASS' | 'PROCESS_INTEGRITY_DEGRADED_BRAIN_UNAVAILABLE' | 'PROCESS_INTEGRITY_FAIL'
  request_id: string
  policy_id: string
  policy_version: string
  policy_sha256: string
  response_sha256: string
  brain_readback: {
    state: string
    context_scope: string | null
    hint_codes_sha256: string
  }
  gates: Array<{ id: string; passed: boolean; detail: string }>
  semantics: 'PROCESS_INTEGRITY_ONLY_NOT_TRUTH_OR_SCIENTIFIC_VALIDATION'
  issued_at: string
}

const HEX_64 = /^[a-f0-9]{64}$/
const ID = /^[A-Za-z0-9_.:-]{12,100}$/
const ALLOWED_LINEAGES = new Set([
  'JUNGIAN_SYNCHRONICITY',
  'PAULI_PSYCHOPHYSICAL_CORRESPONDENCE',
  'PHENOMENOLOGY',
  'TAOIST_PHILOSOPHY',
  'COMPLEX_ADAPTIVE_SYSTEMS',
  'INFORMATIONAL_MODELS',
  'RELATIONAL_MODELS',
  'COGNITIVE_NEUROSCIENCE',
  'OTHER_SOURCE_BACKED_LINEAGE',
])

function hash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).sort().join('|') === [...keys].sort().join('|')
}

function bool(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

export function verifyFounderResponseCandidate(
  input: unknown,
  expectedPolicySha256: string,
  issuedAt = new Date().toISOString(),
): FounderResponseIntegrityResult {
  if (!object(input) || !exactKeys(input, [
    'schema', 'request_id', 'scope', 'policy', 'brain_readback', 'response_text', 'response_frame',
  ])) throw new Error('invalid response candidate shape')

  if (input.schema !== 'noetfield.founder-response-candidate.v1' ||
      typeof input.request_id !== 'string' || !ID.test(input.request_id) ||
      input.scope !== 'FOUNDER_EXPERIENCE_RESEARCH') {
    throw new Error('invalid response candidate identity or scope')
  }

  if (!object(input.policy) || !exactKeys(input.policy, ['id', 'version', 'sha256']) ||
      input.policy.id !== FOUNDER_EXPERIENCE_POLICY_ID ||
      input.policy.version !== FOUNDER_EXPERIENCE_POLICY_VERSION ||
      typeof input.policy.sha256 !== 'string' || !HEX_64.test(input.policy.sha256) ||
      !HEX_64.test(expectedPolicySha256) || input.policy.sha256 !== expectedPolicySha256) {
    throw new Error('Founder experience policy is not the pinned source revision')
  }

  if (typeof input.response_text !== 'string' || input.response_text.length < 1 ||
      Buffer.byteLength(input.response_text, 'utf8') > 32768) {
    throw new Error('response text missing or exceeds 32 KiB')
  }
  const responseText = input.response_text as string

  if (!object(input.brain_readback) ||
      !exactKeys(input.brain_readback, [
        'state', 'context_scope', 'authority', 'p0_raw',
        'dispatch_performed', 'execution_permit', 'hint_codes',
      ])) throw new Error('invalid Founder Brain readback shape')

  const brain = input.brain_readback as unknown as FounderBrainReadback
  const brainConnected = brain.state === 'CONNECTED'
  const brainStateValid = brainConnected || brain.state === 'UNAVAILABLE' || brain.state === 'NOT_CONFIGURED'
  const brainBoundaryValid = brain.p0_raw === false &&
    brain.dispatch_performed === false && brain.execution_permit === false &&
    (brainConnected
      ? brain.context_scope === 'founder-private-research' &&
        brain.authority === 'FOUNDER_CONTEXT_NOT_SG_ACTIVE' &&
        Array.isArray(brain.hint_codes) &&
        brain.hint_codes.every(x => typeof x === 'string' && x.length <= 80) &&
        brain.hint_codes.length <= 12
      : brain.context_scope === 'founder-private-research' &&
        (brain.authority === null || brain.authority === 'FOUNDER_CONTEXT_NOT_SG_ACTIVE') &&
        Array.isArray(brain.hint_codes) && brain.hint_codes.length === 0)

  if (!object(input.response_frame) || !exactKeys(input.response_frame, [
    'first_person_observation_preserved', 'founder_reported_unbidden',
    'unbidden_quality_preserved', 'active_resonance_as_working_hypothesis',
    'epistemic_layers_separated', 'external_causation_not_overclaimed',
    'lineages', 'evidence_spans',
  ])) throw new Error('invalid response frame shape')

  const frame = input.response_frame as unknown as FounderResponseFrame
  const frameBooleans = [
    frame.first_person_observation_preserved,
    frame.founder_reported_unbidden,
    frame.unbidden_quality_preserved,
    frame.active_resonance_as_working_hypothesis,
    frame.epistemic_layers_separated,
    frame.external_causation_not_overclaimed,
  ].every(bool)
  const unbiddenRule = !frame.founder_reported_unbidden || frame.unbidden_quality_preserved
  const lineagesValid = Array.isArray(frame.lineages) &&
    frame.lineages.length >= 1 && frame.lineages.length <= 12 &&
    frame.lineages.every(x => typeof x === 'string' && ALLOWED_LINEAGES.has(x))
  const spansValid = object(frame.evidence_spans) &&
    exactKeys(frame.evidence_spans, ['observation', 'working_hypothesis', 'epistemic_boundary']) &&
    ['observation', 'working_hypothesis', 'epistemic_boundary'].every(key => {
      const span = frame.evidence_spans[key as keyof typeof frame.evidence_spans]
      return typeof span === 'string' && span.length >= 8 && span.length <= 600 &&
        responseText.includes(span)
    })

  const gates = [
    { id: 'PINNED_FOUNDER_POLICY', passed: true, detail: 'Policy ID, version and SHA-256 match the configured pin.' },
    { id: 'FOUNDER_BRAIN_SCOPE_AND_PRIVACY', passed: brainStateValid && brainBoundaryValid, detail: brainStateValid && brainBoundaryValid ? 'Brain scope and private-context boundaries are valid.' : 'Brain readback is malformed or violates private-context boundaries.' },
    { id: 'FIRST_PERSON_OBSERVATION_PRESERVED', passed: frame.first_person_observation_preserved === true, detail: 'Response frame declares preservation of the Founder-reported first-person observation.' },
    { id: 'UNBIDDEN_ENCOUNTER_PRESERVED', passed: unbiddenRule && (!frame.founder_reported_unbidden || frame.unbidden_quality_preserved), detail: frame.founder_reported_unbidden ? 'Unbidden quality must remain explicit.' : 'No unbidden quality was reported in the source context.' },
    { id: 'ACTIVE_RESONANCE_LABEL', passed: frame.active_resonance_as_working_hypothesis === true, detail: 'Active Resonance / Systemic Matching is labeled as the Founder-preferred working hypothesis.' },
    { id: 'EPISTEMIC_LAYER_SEPARATION', passed: frame.epistemic_layers_separated === true, detail: 'Observation, phenomenology, meaning, interpretation, hypothesis and mechanism are kept distinct.' },
    { id: 'CAUSAL_CLAIM_BOUNDARY', passed: frame.external_causation_not_overclaimed === true, detail: 'No unsupported external causal or metaphysical mechanism is stated as established.' },
    { id: 'RELEVANT_LINEAGE_DECLARED', passed: lineagesValid, detail: 'At least one recognized research lineage is declared with a bounded list.' },
    { id: 'RESPONSE_EVIDENCE_SPANS', passed: spansValid, detail: 'Observation, working-hypothesis and epistemic-boundary excerpts are present in the exact response.' },
  ]

  const allFramePass = gates.slice(2).every(g => g.passed)
  const brainPass = brainStateValid && brainBoundaryValid && brainConnected
  const status = !allFramePass || !brainStateValid || !brainBoundaryValid
    ? 'PROCESS_INTEGRITY_FAIL'
    : brainPass
      ? 'PROCESS_INTEGRITY_PASS'
      : 'PROCESS_INTEGRITY_DEGRADED_BRAIN_UNAVAILABLE'

  return {
    schema: 'noetfield.founder-response-integrity-result.v1',
    status,
    request_id: input.request_id,
    policy_id: input.policy.id,
    policy_version: input.policy.version,
    policy_sha256: input.policy.sha256,
    response_sha256: hash(input.response_text),
    brain_readback: {
      state: brain.state,
      context_scope: brain.context_scope,
      hint_codes_sha256: hash(JSON.stringify([...brain.hint_codes].sort())),
    },
    gates,
    semantics: 'PROCESS_INTEGRITY_ONLY_NOT_TRUTH_OR_SCIENTIFIC_VALIDATION',
    issued_at: issuedAt,
  }
}
