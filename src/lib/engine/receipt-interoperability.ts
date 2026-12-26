/**
 * Read-only Receipt v0 interoperability projections.
 *
 * Not an execution, authorization, signing, acceptance or persistence engine.
 * Expected context is supplied ONLY by the server-side source owner's
 * authenticated readback, never by a model or a public receipt request.
 * Native receipts remain canonical. A digest does not authenticate a producer.
 */
import { timingSafeEqual } from 'node:crypto'
import { canonicalJson, sha256, hmacSha256 } from './hash'

export const RECEIPT_INTEROP_V0 = 'noetfield.receipt-interop/v0' as const
type Row = Record<string, unknown>
type App = 'AETHER' | 'VERIDCODE_STUDIO' | 'NOETFIELD_RUNTIME' | 'VERIFICATION_LAYER'
type DigestKind = 'native-artifact' | 'native-verifier-evidence' | 'native-result-json' | 'signed-gate-list' | 'studio-revision-json' | 'missing'
type Authenticity = 'not-present' | 'hash-match-only' | 'native-hmac-verified' | 'native-hmac-and-attestation-verified'
type Admission = 'incomplete' | 'source-reported' | 'native-hash-match' | 'native-signed-gate-evidence'
type Separation = 'reported-distinct' | 'same-verifier-process' | 'not-evidenced'
export type SourceContext = Readonly<{
  project_id: string
  organization_id: string | null
  owner_id: string | null
  operation_id: string
  source_sha: string | null
}>
export type ReceiptInteropV0 = Readonly<{
  schema: typeof RECEIPT_INTEROP_V0
  app: App
  project_id: string
  organization_id: string | null
  owner_id: string | null
  operation_id: string
  operation_kind: string
  source_repository: string
  source_sha: string | null
  native_source_revision: string | null
  source_sha_provenance: 'source-owner-readback-context-not-native-signed' | 'not-evidenced'
  native_receipt_sha256: string
  native_integrity_hash: string | null
  artifact_sha256: string | null
  artifact_digest_kind: DigestKind
  evidence_sha256: string | null
  evidence_digest_kind: DigestKind
  verifier: Readonly<{
    identity: string | null
    exit_code: number | null
    result: 'pass' | 'fail' | 'unknown'
    separation: Separation
  }>
  native_authenticity: Authenticity
  // No signature of this projection is created or implied.
  native_attestation_sha256: string | null
  measurements: Readonly<{
    input_tokens: number | null
    output_tokens: number | null
    elapsed_ms: number | null
    actual_cost_usd: number | null
    usage_provenance: string | null
    cost_provenance: string | null
    reported_cost_usd: number | null
  }>
  observation: Admission
  missing: readonly string[]
  // Deliberately impossible to turn evidence transport into permission.
  execution_authorized: false
  delivery_verified: false
}>
const REPOS: Record<App,string> = {
  AETHER: 'Noetfield-Systems/AETHER',
  VERIDCODE_STUDIO: 'Noetfield-Systems/Launch-Factory-Engine',
  NOETFIELD_RUNTIME: 'Noetfield-Systems/NOETFIELD-RUNTIME',
  VERIFICATION_LAYER: 'Noetfield-Systems/Verification_Layer',
}
const HEX = /^[0-9a-f]{64}$/
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
function row(x: unknown, reason: string): Row {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw Error(reason)
  return x as Row
}
function id(x: unknown): x is string {
  return typeof x === 'string' && x.length > 0 && x.length <= 256 && x.trim() === x && !/[\x00-\x1f\x7f]/.test(x)
}
function digest(x: unknown): x is string { return typeof x === 'string' && HEX.test(x) }
function nullableInt(x: unknown): number | null {
  if (x === null || x === undefined) return null
  if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0) throw Error('receipt_invalid_measurement')
  return x
}
function nullableAmount(x: unknown): number | null {
  if (x === null || x === undefined) return null
  if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) throw Error('receipt_invalid_cost')
  return x
}
function assertContext(c: SourceContext) {
  if (!id(c.project_id) || !id(c.operation_id) ||
      (c.organization_id !== null && !id(c.organization_id)) ||
      (c.owner_id !== null && !id(c.owner_id)) ||
      (c.source_sha !== null && (typeof c.source_sha !== 'string' || !SHA.test(c.source_sha)))) throw Error('receipt_invalid_source_context')
}
function emptyMeasurements(): ReceiptInteropV0['measurements'] {
  return {input_tokens:null,output_tokens:null,elapsed_ms:null,actual_cost_usd:null,usage_provenance:null,cost_provenance:null,reported_cost_usd:null}
}
function base(app: App, c: SourceContext, kind: string, nativeHash: string): ReceiptInteropV0 {
  assertContext(c)
  return {
    schema: RECEIPT_INTEROP_V0, app, project_id:c.project_id,
    organization_id:c.organization_id,owner_id:c.owner_id,operation_id:c.operation_id,operation_kind:kind,
    source_repository:REPOS[app],source_sha:c.source_sha,native_source_revision:null,
    source_sha_provenance:c.source_sha===null?'not-evidenced':'source-owner-readback-context-not-native-signed',
    native_receipt_sha256:nativeHash,native_integrity_hash:null,artifact_sha256:null,artifact_digest_kind:'missing',
    evidence_sha256:null,evidence_digest_kind:'missing',
    verifier:{identity:null,exit_code:null,result:'unknown',separation:'not-evidenced'},
    native_authenticity:'not-present',native_attestation_sha256:null,
    measurements:emptyMeasurements(),observation:'incomplete',missing:[],
    execution_authorized:false,delivery_verified:false,
  }
}
function finish(r: ReceiptInteropV0, extraMissing: string[], observed: Admission): ReceiptInteropV0 {
  const missing = [...extraMissing]
  if (r.source_sha === null) missing.push('source_sha')
  if (r.artifact_sha256 === null) missing.push('artifact_sha256')
  if (r.evidence_sha256 === null) missing.push('evidence_sha256')
  if (r.verifier.identity === null) missing.push('verifier_identity')
  if (r.verifier.exit_code === null) missing.push('verifier_exit_code')
  return {...r,missing:[...new Set(missing)].sort(),observation:missing.length ? 'incomplete':observed}
}

/** AETHER source-native FirstWorkflow snapshot:
 * runtime/first-workflow.ts: completed stage and StageReceipt.
 * The stage record and nested verification bind the same operation/artifact.
 * Identity and exit are source claims; no HMAC is present in StageReceipt.
 */
export function projectAetherStage(workflow: unknown, stage: 'validation'|'mvp'|'launch', c: SourceContext, expectedWorkflowId: string): ReceiptInteropV0 {
  assertContext(c)
  if (!['validation','mvp','launch'].includes(stage) || !id(expectedWorkflowId)) throw Error('receipt_invalid_aether_stage')
  const w = row(workflow,'receipt_invalid_aether_workflow')
  if (w.version !== 1 || c.organization_id === null || c.owner_id === null ||
      w.id !== expectedWorkflowId || w.organization !== c.organization_id || w.project !== c.project_id || w.owner !== c.owner_id) throw Error('receipt_scope_mismatch')
  const stages = row(w.stages,'receipt_missing_aether_stages')
  const sr = row(stages[stage],'receipt_missing_aether_stage')
  if (sr.status !== 'completed' || sr.operationKey !== c.operation_id) throw Error('receipt_operation_mismatch_or_incomplete')
  const n = row(sr.receipt,'receipt_missing_aether_stage_receipt')
  const v = row(n.verification,'receipt_missing_aether_verification')
  if (n.operationKey !== c.operation_id || v.operationKey !== c.operation_id ||
      !digest(n.artifactHash) || n.artifactHash !== v.artifactHash || n.artifactHash !== sr.artifactHash ||
      !digest(v.evidenceHash) || !id(n.executor) || !id(v.verifier) || n.executor === v.verifier ||
      !id(n.artifactRef) || !Number.isSafeInteger(v.exitCode) || v.exitCode !== 0) throw Error('receipt_invalid_aether_evidence')
  const duration = nullableAmount(n.durationMs)
  if (duration===null || !Object.prototype.hasOwnProperty.call(n,'costUsd')) throw Error('receipt_missing_aether_measurement')
  const cost = nullableAmount(n.costUsd)
  return finish({
    ...base('AETHER',c,'workflow.'+stage,sha256(canonicalJson(n))),
    artifact_sha256:n.artifactHash,artifact_digest_kind:'native-artifact',
    evidence_sha256:v.evidenceHash,evidence_digest_kind:'native-verifier-evidence',
    verifier:{identity:v.verifier,exit_code:0,result:'pass',separation:'reported-distinct'},
    measurements:{...emptyMeasurements(),elapsed_ms:duration,usage_provenance:'aether.StageReceipt.durationMs (source-reported)',reported_cost_usd:cost,
      cost_provenance:cost===null?null:'aether.StageReceipt.costUsd (source-reported; billing not reconciled)'},
  },[], 'source-reported')
}

/** VeridCode Studio stores vc_runtime_receipts rows. The native result proves a
 * Linux test status only; it lacks a native sandbox input digest, independent verifier ID or
 * signature. An optional immutable revision row can provide a distinct bundle digest, but cannot be promoted into a complete cross-product receipt.
 * Optional vc_usage is accepted only for the exact tenant/project/test run.
 */
export function projectStudioTest(nativeRow: unknown, c: SourceContext, expectedRevision: number, readback: Readonly<{projectRow:unknown;revisionRow?:unknown;usageRow?:unknown}>): ReceiptInteropV0 {
  assertContext(c)
  if (!Number.isSafeInteger(expectedRevision)||expectedRevision<1) throw Error('receipt_invalid_studio_revision')
  const p = row(readback.projectRow,'receipt_invalid_studio_project')
  if(c.owner_id===null||c.organization_id!==null||p.id!==c.project_id||p.owner!==c.owner_id)throw Error('receipt_studio_owner_binding_mismatch')
  const n = row(nativeRow,'receipt_invalid_studio_row')
  if (n.id!==c.operation_id || n.project!==c.project_id || n.revision!==expectedRevision || n.kind!=='test' ||
      !['PASS','FAIL'].includes(String(n.status)) || typeof n.data!=='string' || n.data.length>18000) throw Error('receipt_studio_binding_mismatch')
  const r = row(JSON.parse(n.data),'receipt_invalid_studio_result')
  if (typeof r.ok!=='boolean'||(typeof r.linuxVerified!=='boolean' && !(r.ok===false&&r.linuxVerified===undefined))) throw Error('receipt_invalid_studio_result')
  const checkedExit = r.linuxVerified===true && Number.isSafeInteger(r.exitCode) ? r.exitCode as number : null
  if ((n.status==='PASS')!==(r.ok===true&&r.linuxVerified===true&&checkedExit===0)) throw Error('receipt_studio_verdict_mismatch')
  let artifact:string|null=null
  if(readback.revisionRow!==undefined){
    const rev=row(readback.revisionRow,'receipt_invalid_studio_revision_row')
    if(rev.project_id!==c.project_id||rev.revision!==expectedRevision||typeof rev.files!=='string'||Buffer.byteLength(rev.files,'utf8')>500000)throw Error('receipt_studio_revision_binding_mismatch')
    const bundle=row(JSON.parse(rev.files),'receipt_invalid_studio_bundle')
    if(!Object.keys(bundle).length||Object.values(bundle).some(x=>typeof x!=='string'))throw Error('receipt_invalid_studio_bundle')
    // Hash the exact immutable revision JSON, not the sandbox-selected subset.
    artifact=sha256(rev.files)
  }
  let measurement=emptyMeasurements()
  if (readback.usageRow!==undefined) {
    const u=row(readback.usageRow,'receipt_invalid_studio_usage')
    if (c.owner_id===null || u.id!==c.operation_id || u.project!==c.project_id || u.owner!==c.owner_id ||
        u.kind!=='sandbox' || u.provider!=='cloudflare-container' || u.status!==n.status) throw Error('receipt_studio_usage_binding_mismatch')
    measurement={...measurement,input_tokens:nullableInt(u.input_tokens),output_tokens:nullableInt(u.output_tokens),elapsed_ms:nullableInt(u.duration_ms),
      usage_provenance:'vc_usage exact sandbox run; provider-reported tokens or null; no reconciled billing'}
  }
  return finish({
    ...base('VERIDCODE_STUDIO',c,'studio.test',sha256(canonicalJson(n))),native_source_revision:String(expectedRevision),
    artifact_sha256:artifact,artifact_digest_kind:artifact===null?'missing':'studio-revision-json',
    evidence_sha256:sha256(n.data),evidence_digest_kind:'native-result-json',
    verifier:{identity:null,exit_code:checkedExit,result:checkedExit===null?'unknown':n.status==='PASS'?'pass':'fail',separation:'not-evidenced'},
    measurements:measurement,
  },['native_sandbox_input_digest_not_evidenced','independent_verifier_proof'],'source-reported')
}

/** Existing NOETFIELD-RUNTIME cockpit summary hash, not a trust signature.
 * This accepts only the bare native summary, not ambiguous nested wrappers.
 * Exact canonicalization agrees with runway-receipt-verify.ts:
 * sorted JSON, receipt_hash set to empty string.
 */
export function projectRuntimeSummary(native: unknown,c: SourceContext): ReceiptInteropV0 {
  assertContext(c)
  const n=row(native,'receipt_invalid_runtime_summary')
  if(n.run_id!==c.operation_id||!digest(n.receipt_hash))throw Error('receipt_runtime_binding_mismatch')
  if (sha256(canonicalJson({...n,receipt_hash:''}))!==n.receipt_hash)throw Error('receipt_runtime_hash_mismatch')
  if ((n.project_id!==undefined&&n.project_id!==c.project_id)||(n.owner_id!==undefined&&n.owner_id!==c.owner_id)||(n.organization_id!==undefined&&n.organization_id!==c.organization_id))throw Error('receipt_scope_mismatch')
  return finish({...base('NOETFIELD_RUNTIME',c,'runway.summary',sha256(canonicalJson(n))),native_integrity_hash:n.receipt_hash,native_authenticity:'hash-match-only'},
    ['native_artifact_binding','native_verifier_binding',...(n.project_id===undefined?['native_scope_binding']:[])],'native-hash-match')
}

function parseCanonical(s: string, reason: string): Row {
  if(typeof s!=='string'||s.length>250000) throw Error(reason)
  const r=row(JSON.parse(s),reason)
  if(canonicalJson(r)!==s)throw Error(reason)
  return r
}
function hmacValid(secret: string, payload: string, sig: string): boolean {
  if (!digest(sig)) return false
  return timingSafeEqual(Buffer.from(hmacSha256(secret,payload),'hex'),Buffer.from(sig,'hex'))
}
export type NativeGateMaterial = Readonly<{
  receiptJson:string
  receiptSignature:string
  attestationJson:string | null
  attestationSignature:string | null
}>
export type ConfiguredSecrets = Readonly<{receiptSecret:string;verifierSecret:string}>
/** Verify native signed bytes using the existing HMAC-SHA256 mechanism.
 * Never issue a new signature, use the development fallback, expose a deploy
 * token, or equate same-process G0-G7 attestation with independent execution.
 * Both key values are server-owned explicit configuration, never model input.
 */
export function projectNativeGateReceipt(material: NativeGateMaterial, c:SourceContext, secrets:ConfiguredSecrets):ReceiptInteropV0 {
  assertContext(c)
  if (typeof secrets.receiptSecret!=='string'||typeof secrets.verifierSecret!=='string'||
      secrets.receiptSecret.length<32||secrets.verifierSecret.length<32||secrets.receiptSecret===secrets.verifierSecret||
      secrets.receiptSecret.startsWith('dev-')||secrets.verifierSecret.startsWith('dev-')) throw Error('receipt_signer_not_configured')
  const n=parseCanonical(material.receiptJson,'receipt_invalid_native_json')
  if(!hmacValid(secrets.receiptSecret,material.receiptJson,material.receiptSignature))throw Error('receipt_native_hmac_invalid')
  if(n.schema!=='noetfield.receipt/v1'||n.verdict_hash!==c.operation_id||n.project_id!==c.project_id||
     typeof n.verdict_hash!=='string'||!/^sha256:[0-9a-f]{64}$/.test(n.verdict_hash)||
     typeof n.artifact_hash!=='string'||!/^sha256:[0-9a-f]{64}$/.test(n.artifact_hash)||
     !['pass','fail'].includes(String(n.verdict))||!Array.isArray(n.gates)||n.gates.length!==8)throw Error('receipt_native_binding_mismatch')
  let authenticity:Authenticity='native-hmac-verified', attestationHash:string|null=null, verifier:string|null=null
  let verifiedGates=false
  if (material.attestationJson!==null||material.attestationSignature!==null) {
    if(material.attestationJson===null||material.attestationSignature===null)throw Error('receipt_attestation_missing_part')
    const a=parseCanonical(material.attestationJson,'receipt_invalid_attestation_json')
    if(!hmacValid(secrets.verifierSecret,material.attestationJson,material.attestationSignature))throw Error('receipt_attestation_hmac_invalid')
    if(a.schema!=='noetfield.attestation/v1'||a.verifier_id!=='independent-verifier-v1'||
       a.verdict_hash!==n.verdict_hash||a.receipt_signature!==material.receiptSignature||
       a.receipt_signature_valid!==true||typeof a.verified!=='boolean'||
       typeof a.gates_recomputed!=='boolean'||typeof a.gates_matched!=='boolean'||
       typeof a.verified_at!=='string'||!Number.isFinite(Date.parse(a.verified_at)))throw Error('receipt_attestation_binding_mismatch')
    authenticity='native-hmac-and-attestation-verified';attestationHash=sha256(material.attestationJson);verifier=a.verifier_id
    verifiedGates=a.verified===true&&a.gates_recomputed===true&&a.gates_matched===true
  }
  const configuredCost=nullableAmount(n.cost_usd)
  return finish({
    ...base('VERIFICATION_LAYER',c,'artifact.gates',sha256(material.receiptJson)),
    artifact_sha256:n.artifact_hash.slice(7),artifact_digest_kind:'native-artifact',
    evidence_sha256:sha256(canonicalJson(n.gates)),evidence_digest_kind:'signed-gate-list',
    verifier:{identity:verifier,exit_code:null,result:verifiedGates?n.verdict as 'pass'|'fail':'unknown',separation:'same-verifier-process'},
    native_authenticity:authenticity,native_attestation_sha256:attestationHash,
    measurements:{...emptyMeasurements(),reported_cost_usd:configuredCost,cost_provenance:configuredCost===null?null:'configured verification fee; not provider execution cost'},
  },verifiedGates?['independent_execution_proof_not_supplied']:['gates_not_independently_recomputed','independent_execution_proof_not_supplied'],'native-signed-gate-evidence')
}
