import { createHash, timingSafeEqual } from 'node:crypto'
import { canonicalJson, sha256, hmacSha256 } from './hash'
import { gateG0, gateG1, gateG2, gateG3, gateG4, gateG5, gateG6, POLICY_HASH, POLICY_VERSION } from './gates'

export const NATIVE_REVIEW_SCHEMA = 'noetfield.native-coding-review.v1' as const
export const NATIVE_REVIEW_VERIFIER_ID = 'independent-native-coding-review-v1'
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/
const REPO = /^Noetfield-Systems\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/
const GIT_SHA = /^[a-f0-9]{40}$/
const DIGEST = /^sha256:[a-f0-9]{64}$/
const sig = /^[a-f0-9]{64}$/
const digest = (value: unknown) => 'sha256:' + sha256(canonicalJson(value))
const textDigest = (text: string) => 'sha256:' + sha256(text)
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const exact = (x: Record<string, unknown>, keys: readonly string[]) => Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k))
const safePath = (x: unknown): x is string => typeof x === 'string' && x.length <= 300 && /^[A-Za-z0-9_.@/+-]+$/.test(x) &&
  !x.startsWith('/') && x.split('/').every(p => !!p && p !== '.' && p !== '..' && !['__proto__', 'prototype', 'constructor'].includes(p))
const uniqueSorted = (xs: readonly string[]) => xs.length > 0 && new Set(xs).size === xs.length && xs.every((x, i) => i === 0 || xs[i - 1] < x)
const finiteTime = (v: string) => typeof v === 'string' && Number.isFinite(Date.parse(v))

export type NativeCodingReviewRequest = Readonly<{
  schema: typeof NATIVE_REVIEW_SCHEMA
  tenantId: string; projectId: string; workPacketId: string; childWorkId: string; leaseId: string; permitId: string
  repository: string; baseSha: string; headSha: string; artifactManifestDigest: string
  evaluatorRepository: string; evaluatorSha: string; evaluatorEnvironmentDigest: string
  changedPaths: readonly string[]; requiredChecks: readonly string[]
  budgetCeilingUsd: 0
}>
const REQUEST_KEYS = ['schema','tenantId','projectId','workPacketId','childWorkId','leaseId','permitId',
  'repository','baseSha','headSha','artifactManifestDigest','evaluatorRepository','evaluatorSha','evaluatorEnvironmentDigest',
  'changedPaths','requiredChecks','budgetCeilingUsd'] as const
export function validateNativeReviewRequest(value: unknown): NativeCodingReviewRequest {
  if (!object(value) || !exact(value, REQUEST_KEYS)) throw Error('NATIVE_REVIEW_INVALID_REQUEST')
  const r = value as unknown as NativeCodingReviewRequest
  if (r.schema !== NATIVE_REVIEW_SCHEMA ||
      ![r.tenantId,r.projectId,r.workPacketId,r.childWorkId,r.leaseId,r.permitId].every(v=>typeof v === 'string' && ID.test(v)) ||
      ![r.repository,r.evaluatorRepository].every(v=>typeof v === 'string' && REPO.test(v)) ||
      ![r.baseSha,r.headSha,r.evaluatorSha].every(v=>typeof v === 'string' && GIT_SHA.test(v)) || r.baseSha === r.headSha ||
      (r.repository === r.evaluatorRepository && r.headSha === r.evaluatorSha) ||
      ![r.artifactManifestDigest,r.evaluatorEnvironmentDigest].every(v=>typeof v === 'string' && DIGEST.test(v)) ||
      !Array.isArray(r.changedPaths) || r.changedPaths.length > 30 || !r.changedPaths.every(safePath) || !uniqueSorted(r.changedPaths) ||
      !Array.isArray(r.requiredChecks) || r.requiredChecks.length > 12 || !r.requiredChecks.every(v=>typeof v==='string' && ID.test(v)) || !uniqueSorted(r.requiredChecks) ||
      r.budgetCeilingUsd !== 0) throw Error('NATIVE_REVIEW_INVALID_SCOPE')
  return r
}
export const nativeReviewRequestDigest = (r: NativeCodingReviewRequest) => digest(r)
export const nativeReviewReceiptKey = (r: NativeCodingReviewRequest) => digest({ domain: NATIVE_REVIEW_SCHEMA, requestDigest: nativeReviewRequestDigest(r) })

/** Identity must be derived by the existing authenticated owner service, not a caller JSON field. */
export type ReviewIdentity = Readonly<{ ownerId: string; tenantId: string; projectId: string; verifierId: string }>
export type NativeReviewGrant = Readonly<{
  requestDigest: string; ownerId: string; tenantId: string; projectId: string; workPacketId: string; childWorkId: string
  permitId: string; leaseId: string; permitDigest: string; leaseDigest: string; builderReceiptDigest: string
  builderId: string; verifierId: string; leaseExecutorId: string
  permittedAction: 'repository-coding:review-only'; permitStatus: 'ACTIVE'; leaseStatus: 'LEASED'
  permitExpiresAt: string; leaseExpiresAt: string; maximumCostUsd: 0; builderReceiptSignatureVerified: true
}>
/** Trusted in-process owner adapter: independently resolves the existing Company OS permit and lease.
 * Implementations must authenticate their source and validate actual canonical permit/lease; no call-body grant.
 * The service is uncommissioned until this existing source-owned port is supplied. */
export interface NativeReviewOwnerPort {
  authorize(request: NativeCodingReviewRequest, identity: ReviewIdentity): Promise<NativeReviewGrant | null>
  canRead(request: NativeCodingReviewRequest, identity: ReviewIdentity): Promise<boolean>
}
export type NativeFile = Readonly<{ path: string; baseBlobSha: string | null; headBlobSha: string | null; baseText: string | null; headText: string | null }>
export type NativeCheck = Readonly<{
  checkId: string; runId: string; evaluatorId: string; headSha: string; evaluatorRepository: string; evaluatorSha: string
  conclusion: 'success' | 'failure'; attempt: number; passed: number; failed: number; skipped: number; log: string; logDigest: string
}>
export type IndependentSource = Readonly<{
  repository: string; baseSha: string; headSha: string; builderId: string; verifierId: string
  evaluatorRepository: string; evaluatorSha: string; environmentManifest: string; builderReceiptJson: string
  files: readonly NativeFile[]; checks: readonly NativeCheck[]
}>
/** Independently fetch exact immutable Git bytes and the already-executed pinned evaluator output. This is read-only; never start work in this port.
 * Never use builder/caller-provided artifact evidence as this port's authority. */
export interface NativeReviewSourcePort {
  read(request: NativeCodingReviewRequest, grant: NativeReviewGrant): Promise<IndependentSource | null>
}
type SignedReceipt = Readonly<{ receiptJson: string; signature: string }>
export interface NativeReviewStore {
  read(key: string): Promise<SignedReceipt | null>
  saveOnce(key: string, receipt: SignedReceipt, verified: boolean): Promise<SignedReceipt>
}
const identityMatches = (r: NativeCodingReviewRequest, i: ReviewIdentity) => i.tenantId === r.tenantId && i.projectId === r.projectId &&
  [i.ownerId,i.verifierId].every(v=>typeof v === 'string' && ID.test(v))
function grantMatches(r: NativeCodingReviewRequest, i: ReviewIdentity, g: NativeReviewGrant, now: number) {
  return identityMatches(r,i) && g.requestDigest === nativeReviewRequestDigest(r) && g.ownerId === i.ownerId &&
    g.tenantId === r.tenantId && g.projectId === r.projectId && g.workPacketId === r.workPacketId && g.childWorkId === r.childWorkId &&
    g.permitId === r.permitId && g.leaseId === r.leaseId && g.verifierId === i.verifierId && g.leaseExecutorId === i.verifierId &&
    [g.permitDigest,g.leaseDigest,g.builderReceiptDigest].every(v=>typeof v==='string'&&DIGEST.test(v)) &&
    g.builderReceiptSignatureVerified===true && typeof g.builderId==='string' && ID.test(g.builderId) && g.builderId !== i.verifierId && g.permittedAction === 'repository-coding:review-only' &&
    g.permitStatus === 'ACTIVE' && g.leaseStatus === 'LEASED' && g.maximumCostUsd === 0 &&
    finiteTime(g.permitExpiresAt)&&finiteTime(g.leaseExpiresAt) && Math.min(Date.parse(g.permitExpiresAt),Date.parse(g.leaseExpiresAt)) > now
}
const gitBlob = (text: string) => {
  const bytes = Buffer.from(text, 'utf8')
  return createHash('sha1').update('blob '+bytes.byteLength+'\0').update(bytes).digest('hex')
}
function validBlob(sha: string | null, text: string | null) {
  if (sha===null || text===null) return sha===null && text===null
  return typeof sha==='string' && typeof text==='string' && GIT_SHA.test(sha) && gitBlob(text)===sha
}
export function nativeReviewManifestDigest(files: readonly NativeFile[]) {
  return digest(files.map(f=>({ path:f.path, baseBlobSha:f.baseBlobSha, headBlobSha:f.headBlobSha,
    baseDigest:f.baseText===null?null:textDigest(f.baseText),headDigest:f.headText===null?null:textDigest(f.headText) })))
}
function verifySource(r: NativeCodingReviewRequest, g: NativeReviewGrant, source: IndependentSource) {
  if (source.repository!==r.repository || source.baseSha!==r.baseSha || source.headSha!==r.headSha ||
      source.builderId!==g.builderId || source.verifierId!==g.verifierId ||
      typeof source.builderReceiptJson!=='string'||Buffer.byteLength(source.builderReceiptJson)>65536 || textDigest(source.builderReceiptJson)!==g.builderReceiptDigest ||
      source.evaluatorRepository!==r.evaluatorRepository || source.evaluatorSha!==r.evaluatorSha ||
      typeof source.environmentManifest!=='string' || Buffer.byteLength(source.environmentManifest)>65536 ||
      textDigest(source.environmentManifest)!==r.evaluatorEnvironmentDigest ||
      !Array.isArray(source.files) || source.files.length!==r.changedPaths.length ||
      !source.files.every((f,i)=>f && f.path===r.changedPaths[i] && validBlob(f.baseBlobSha,f.baseText) && validBlob(f.headBlobSha,f.headText) &&
        f.baseBlobSha!==f.headBlobSha) ||
      source.files.reduce((n,f)=>n+Buffer.byteLength(f.baseText??'')+Buffer.byteLength(f.headText??''),0)>524288 ||
      nativeReviewManifestDigest(source.files)!==r.artifactManifestDigest ||
      !Array.isArray(source.checks) || source.checks.length!==r.requiredChecks.length) throw Error('NATIVE_REVIEW_SOURCE_MISMATCH')
  const checks=Array.from(r.requiredChecks,(checkId,i)=>{
    const c=source.checks[i]
    if (!c || c.checkId!==checkId || typeof c.runId!=='string' || !ID.test(c.runId) || c.evaluatorId!==g.verifierId ||
        c.headSha!==r.headSha || c.evaluatorRepository!==r.evaluatorRepository || c.evaluatorSha!==r.evaluatorSha ||
        !['success','failure'].includes(c.conclusion) || c.attempt!==1 || ![c.passed,c.failed,c.skipped].every(v=>Number.isSafeInteger(v)&&v>=0) ||
        typeof c.log!=='string' || Buffer.byteLength(c.log)>524288 || !c.log.trim() ||
        c.logDigest!==textDigest(c.log)) throw Error('NATIVE_REVIEW_CHECK_MISMATCH')
    return { checkId:c.checkId, runId:c.runId, evaluatorId:c.evaluatorId, conclusion:c.conclusion, passed:c.passed, failed:c.failed, skipped:c.skipped,
      logDigest:c.logDigest, accepted:c.conclusion==='success'&&c.passed>0&&c.failed===0&&c.skipped===0 }
  })
  const artifact: Record<string,string> = Object.create(null)
  for (const f of source.files) if (f.headText!==null) artifact[f.path]=f.headText
  return {artifact,checks}
}
function buildReviewGates(r: NativeCodingReviewRequest, artifact: Record<string,string>, expectedPolicyHash: string) {
  const text=canonicalJson(artifact)
  const ctx={artifactType:'code' as const,source:'custom',projectId:r.projectId}
  // Reuse G0–G6 only. Do not call runVerification or issueDeployToken (G7).
  const gates=[gateG0(ctx),gateG1(text),gateG2(text),gateG3(text,ctx),gateG4(text),gateG5(expectedPolicyHash),gateG6(artifact)]
  // Never include raw matched secret or source bytes in an independent receipt.
  return gates.map(g=>({index:g.index,name:g.name,passed:g.passed}))
}
export type NativeReviewReceipt = Readonly<{
  schema: typeof NATIVE_REVIEW_SCHEMA; receiptKey: string; requestDigest: string
  tenantId: string; projectId: string; ownerId: string; workPacketId: string; childWorkId: string; permitId: string; leaseId: string
  permitDigest:string; leaseDigest:string; builderReceiptDigest:string; builderReceiptSignatureVerified:true
  repository: string; baseSha: string; headSha: string; artifactManifestDigest: string
  evaluatorRepository:string; evaluatorSha:string; evaluatorEnvironmentDigest:string; builderId:string; verifierId:string
  policyHash: string; policyVersion: number; checks: ReturnType<typeof verifySource>['checks']; gates: ReturnType<typeof buildReviewGates>
  verified: boolean; reviewOnly: true; deployAuthorized: false; modelCalls: 0; verifiedAt: string
}>
export function decodeNativeReviewReceipt(signed: SignedReceipt, secret: string, r: NativeCodingReviewRequest, i: ReviewIdentity): NativeReviewReceipt {
  if (!signed || typeof signed.receiptJson!=='string' || typeof signed.signature!=='string' || !sig.test(signed.signature) ||
      !timingSafeEqual(Buffer.from(hmacSha256(secret,signed.receiptJson),'hex'),Buffer.from(signed.signature,'hex'))) throw Error('NATIVE_REVIEW_RECEIPT_TAMPERED')
  const v:NativeReviewReceipt=JSON.parse(signed.receiptJson)
  if(v.schema!==NATIVE_REVIEW_SCHEMA || v.receiptKey!==nativeReviewReceiptKey(r) || v.requestDigest!==nativeReviewRequestDigest(r) ||
     v.ownerId!==i.ownerId || v.tenantId!==r.tenantId || v.projectId!==r.projectId || v.verifierId!==i.verifierId ||
     v.workPacketId!==r.workPacketId || v.childWorkId!==r.childWorkId || v.permitId!==r.permitId || v.leaseId!==r.leaseId ||
     v.repository!==r.repository || v.baseSha!==r.baseSha || v.headSha!==r.headSha || v.artifactManifestDigest!==r.artifactManifestDigest ||
     v.evaluatorRepository!==r.evaluatorRepository || v.evaluatorSha!==r.evaluatorSha || v.evaluatorEnvironmentDigest!==r.evaluatorEnvironmentDigest ||
     ![v.permitDigest,v.leaseDigest,v.builderReceiptDigest].every(x=>typeof x==='string'&&DIGEST.test(x)) ||
     v.builderReceiptSignatureVerified!==true || v.builderId===v.verifierId || v.reviewOnly!==true || v.deployAuthorized!==false || v.modelCalls!==0) throw Error('NATIVE_REVIEW_RECEIPT_SCOPE_MISMATCH')
  return v
}
export function createNativeCodingReview(deps:{owner:NativeReviewOwnerPort;source:NativeReviewSourcePort;store:NativeReviewStore;secret:string;expectedPolicyHash:string;now?:()=>Date}){
  if(deps.secret.length<32 || !/^[a-f0-9]{64}$/.test(deps.expectedPolicyHash)) throw Error('NATIVE_REVIEW_UNCOMMISSIONED')
  const now=deps.now??(()=>new Date())
  return {
    async review(value:unknown,identity:ReviewIdentity){
      const r=validateNativeReviewRequest(value)
      if(!identityMatches(r,identity)) throw Error('NATIVE_REVIEW_OWNER_SCOPE_DENIED')
      const grant=await deps.owner.authorize(r,identity)
      if(!grant||!grantMatches(r,identity,grant,now().getTime())) throw Error('NATIVE_REVIEW_OWNER_GRANT_DENIED')
      const key=nativeReviewReceiptKey(r)
      const existing=await deps.store.read(key)
      if(existing){
        const receipt=decodeNativeReviewReceipt(existing,deps.secret,r,identity)
        if(receipt.permitDigest!==grant.permitDigest||receipt.leaseDigest!==grant.leaseDigest||receipt.builderReceiptDigest!==grant.builderReceiptDigest||receipt.builderId!==grant.builderId)throw Error('NATIVE_REVIEW_RECEIPT_GRANT_MISMATCH')
        return {receipt,signature:existing.signature,replayed:true}
      }
      const source=await deps.source.read(r,grant)
      if(!source)throw Error('NATIVE_REVIEW_SOURCE_UNAVAILABLE')
      const {artifact,checks}=verifySource(r,grant,source)
      if(!grantMatches(r,identity,grant,now().getTime()))throw Error('NATIVE_REVIEW_OWNER_GRANT_EXPIRED')
      const gates=buildReviewGates(r,artifact,deps.expectedPolicyHash)
      const receipt:NativeReviewReceipt={schema:NATIVE_REVIEW_SCHEMA,receiptKey:key,requestDigest:nativeReviewRequestDigest(r),
        tenantId:r.tenantId,projectId:r.projectId,ownerId:identity.ownerId,workPacketId:r.workPacketId,childWorkId:r.childWorkId,
        permitId:r.permitId,leaseId:r.leaseId,permitDigest:grant.permitDigest,leaseDigest:grant.leaseDigest,builderReceiptDigest:grant.builderReceiptDigest,
        builderReceiptSignatureVerified:true,repository:r.repository,baseSha:r.baseSha,headSha:r.headSha,artifactManifestDigest:r.artifactManifestDigest,
        evaluatorRepository:r.evaluatorRepository,evaluatorSha:r.evaluatorSha,evaluatorEnvironmentDigest:r.evaluatorEnvironmentDigest,
        builderId:grant.builderId,verifierId:identity.verifierId,policyHash:POLICY_HASH,policyVersion:POLICY_VERSION,checks,gates,
        verified:checks.every(c=>c.accepted)&&gates.every(g=>g.passed)&&Object.keys(artifact).length>0,
        reviewOnly:true,deployAuthorized:false,modelCalls:0,verifiedAt:now().toISOString()}
      const receiptJson=canonicalJson(receipt)
      const saved=await deps.store.saveOnce(key,{receiptJson,signature:hmacSha256(deps.secret,receiptJson)},receipt.verified)
      const persisted=decodeNativeReviewReceipt(saved,deps.secret,r,identity)
      if(persisted.permitDigest!==grant.permitDigest||persisted.leaseDigest!==grant.leaseDigest||persisted.builderReceiptDigest!==grant.builderReceiptDigest||persisted.builderId!==grant.builderId)throw Error('NATIVE_REVIEW_RECEIPT_GRANT_MISMATCH')
      return {receipt:persisted,signature:saved.signature,replayed:saved.receiptJson!==receiptJson}
    },
    async read(value:unknown,identity:ReviewIdentity){
      const r=validateNativeReviewRequest(value)
      if(!identityMatches(r,identity)||!await deps.owner.canRead(r,identity))throw Error('NATIVE_REVIEW_OWNER_SCOPE_DENIED')
      const existing=await deps.store.read(nativeReviewReceiptKey(r))
      return existing?{receipt:decodeNativeReviewReceipt(existing,deps.secret,r,identity),signature:existing.signature}:null
    }
  }
}
