import { sha256 } from '@/lib/engine/hash'
import { POLICY_VERSION } from '@/lib/engine/gates'
import { createNativeCodingReview, NATIVE_REVIEW_VERIFIER_ID, type NativeReviewStore,
  type NativeReviewOwnerPort, type NativeReviewSourcePort } from '@/lib/engine/native-coding-review'

/** Structural subset of the existing D1 binding. No Cloudflare account API,
 * provisioning, migration, or new storage allocation in this adapter. */
export interface ExistingVerifierD1Result<T> { results: T[]; success?: boolean }
export interface ExistingVerifierD1Statement {
  bind(...values:(string|number|null)[]):ExistingVerifierD1Statement
  all<T=Record<string,unknown>>():Promise<ExistingVerifierD1Result<T>>
}
export interface ExistingVerifierD1 {
  prepare(sql:string):ExistingVerifierD1Statement
  batch<T=Record<string,unknown>>(statements:ExistingVerifierD1Statement[]):Promise<ExistingVerifierD1Result<T>[]>
}
type ReceiptRow={attestationJson:string;attestationSig:string}
const SHA=/^sha256:[a-f0-9]{64}$/
const hash=(v:string)=>'sha256:'+sha256(v)
const receiptSelect='SELECT attestationJson, attestationSig FROM "IndependentAttestation" WHERE verdictHash=? AND verifierId=? LIMIT 2'
function receiptFrom(rows:ReceiptRow[]){
  if(rows.length>1)throw Error('NATIVE_REVIEW_DUPLICATE_RECEIPT')
  const r=rows[0]
  if(r&&(typeof r.attestationJson!=='string'||typeof r.attestationSig!=='string'))throw Error('NATIVE_REVIEW_PERSISTED_RECEIPT_INVALID')
  return r?{receiptJson:r.attestationJson,signature:r.attestationSig}:null
}
/** Adapter over the existing physically migrated IndependentAttestation table.
 * D1's atomic batch makes the WHERE NOT EXISTS + deterministic primary key
 * insert and readback one serialized operation. Prior migrated IDs are retained. */
export function nativeCodingReviewD1Store(db:ExistingVerifierD1):NativeReviewStore{
  return {
    async read(key){
      const r=await db.prepare(receiptSelect).bind(key,NATIVE_REVIEW_VERIFIER_ID).all<ReceiptRow>()
      return receiptFrom(r.results)
    },
    async saveOnce(key,receipt,verified){
      if(!SHA.test(key))throw Error('NATIVE_REVIEW_RECEIPT_KEY_INVALID')
      const id='native-review-'+key.slice(7)
      const q=db.prepare(`INSERT INTO "IndependentAttestation"
        (id, verdictHash, verified, signatureValid, gatesRecomputed, gatesMatched, attestationJson, attestationSig, verifierId, createdAt)
        SELECT ?, ?, ?, 1, 1, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM "IndependentAttestation" WHERE verdictHash=? AND verifierId=?)
        ON CONFLICT(id) DO NOTHING`).bind(id,key,verified?1:0,verified?1:0,receipt.receiptJson,receipt.signature,NATIVE_REVIEW_VERIFIER_ID,
          new Date().toISOString(),key,NATIVE_REVIEW_VERIFIER_ID)
      const r=await db.batch<ReceiptRow>([q,db.prepare(receiptSelect).bind(key,NATIVE_REVIEW_VERIFIER_ID)])
      const saved=receiptFrom(r[1].results)
      if(!saved)throw Error('NATIVE_REVIEW_PERSISTENCE_NOT_VERIFIED')
      return saved
    }
  }
}
export type ExistingVerifierStorageLineage=Readonly<{
  projectId:'noetfield-verification-layer'; status:'PHYSICAL_READBACK_VERIFIED'
  sourceEngine:'postgresql'; destinationEngine:'d1'; sourceArchiveDigest:string; destinationReadbackDigest:string
  policyHash:string; policyVersion:number
  // The source migration owner must pin an actual retained attestation row
  // from its pre-cutover export. A blank replacement cannot pass this check.
  anchor:{id:string;verdictHash:string;attestationSignatureDigest:string}
}>
/** Existing migration owner port must validate the signed source export,
 * target identity and physical independent restore receipt. No fallback. */
export interface ExistingVerifierStorageOwnerPort {
  readVerifiedLineage():Promise<ExistingVerifierStorageLineage|null>
}
export async function verifyExistingVerifierD1Storage(db:ExistingVerifierD1,owner:ExistingVerifierStorageOwnerPort):Promise<string>{
  const p=await owner.readVerifiedLineage()
  if(!p||p.projectId!=='noetfield-verification-layer'||p.status!=='PHYSICAL_READBACK_VERIFIED'||p.sourceEngine!=='postgresql'||p.destinationEngine!=='d1'||
    !SHA.test(p.sourceArchiveDigest)||!SHA.test(p.destinationReadbackDigest)||p.policyVersion!==POLICY_VERSION||!/^[a-f0-9]{64}$/.test(p.policyHash)||
    !p.anchor||typeof p.anchor.id!=='string'||!p.anchor.id||typeof p.anchor.verdictHash!=='string'||!SHA.test(p.anchor.attestationSignatureDigest))throw Error('VERIFIER_D1_LINEAGE_UNCOMMISSIONED')
  try{
    const policies=await db.prepare('SELECT policyHash FROM "EnginePolicy" WHERE version=? LIMIT 2').bind(p.policyVersion).all<{policyHash:string}>()
    const anchor=await db.prepare('SELECT verdictHash, attestationSig FROM "IndependentAttestation" WHERE id=? LIMIT 2').bind(p.anchor.id).all<{verdictHash:string;attestationSig:string}>()
    if(policies.results.length!==1||policies.results[0].policyHash!==p.policyHash||anchor.results.length!==1||
      anchor.results[0].verdictHash!==p.anchor.verdictHash||typeof anchor.results[0].attestationSig!=='string'||
      hash(anchor.results[0].attestationSig)!==p.anchor.attestationSignatureDigest)throw Error('VERIFIER_D1_PHYSICAL_LINEAGE_MISMATCH')
    return p.policyHash
  }catch{throw Error('VERIFIER_D1_PHYSICAL_LINEAGE_MISMATCH')}
}
export async function createExistingCloudflareNativeCodingReview(input:{db:ExistingVerifierD1;storageOwner:ExistingVerifierStorageOwnerPort;
  owner:NativeReviewOwnerPort;source:NativeReviewSourcePort;verifierSecret:string;receiptSecret:string;now?:()=>Date}){
  if(!input.verifierSecret||input.verifierSecret.length<32||!input.receiptSecret||input.receiptSecret.length<32||input.verifierSecret===input.receiptSecret)
    throw Error('NATIVE_REVIEW_SIGNER_UNCOMMISSIONED')
  const policyHash=await verifyExistingVerifierD1Storage(input.db,input.storageOwner)
  return createNativeCodingReview({owner:input.owner,source:input.source,store:nativeCodingReviewD1Store(input.db),
    secret:input.verifierSecret,expectedPolicyHash:policyHash,now:input.now})
}
