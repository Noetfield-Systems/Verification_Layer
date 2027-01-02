import type { PrismaClient } from '@prisma/client'
import { db } from '@/lib/db'
import { POLICY_VERSION } from '@/lib/engine/gates'
import { createNativeCodingReview, NATIVE_REVIEW_VERIFIER_ID, type NativeReviewStore,
  type NativeReviewOwnerPort, type NativeReviewSourcePort } from '@/lib/engine/native-coding-review'

/** Existing IndependentAttestation table. No new DB/table, deploy token or queue.
 * PostgreSQL transaction advisory lock serializes exact receipt creation across replicas. */
export function nativeCodingReviewStore(client: PrismaClient = db): NativeReviewStore {
  return {
    async read(key){
      const rows=await client.independentAttestation.findMany({where:{verdictHash:key,verifierId:NATIVE_REVIEW_VERIFIER_ID},take:2})
      if(rows.length>1)throw Error('NATIVE_REVIEW_DUPLICATE_RECEIPT')
      return rows.length?{receiptJson:rows[0].attestationJson,signature:rows[0].attestationSig}:null
    },
    async saveOnce(key,receipt,verified){
      return client.$transaction(async tx=>{
        await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${key}))) AS held_lock`
        const rows=await tx.independentAttestation.findMany({where:{verdictHash:key,verifierId:NATIVE_REVIEW_VERIFIER_ID},take:2})
        if(rows.length>1)throw Error('NATIVE_REVIEW_DUPLICATE_RECEIPT')
        if(rows.length)return {receiptJson:rows[0].attestationJson,signature:rows[0].attestationSig}
        const row=await tx.independentAttestation.create({data:{verdictHash:key,verifierId:NATIVE_REVIEW_VERIFIER_ID,
          verified,signatureValid:true,gatesRecomputed:true,gatesMatched:verified,attestationJson:receipt.receiptJson,attestationSig:receipt.signature}})
        return {receiptJson:row.attestationJson,signature:row.attestationSig}
      },{timeout:15000})
    }
  }
}
/** Private source-owner factory, not a public route. No fallback or generic caller grants.
 * The existing authenticated Company OS owner resolver and independent source port must
 * be commissioned by their owner before any WorkPacket review may be invoked. */
export async function createPersistedNativeCodingReview(owner:NativeReviewOwnerPort,source:NativeReviewSourcePort){
  const secret=process.env.NOETFIELD_VERIFIER_SECRET
  const receiptSecret=process.env.NOETFIELD_RECEIPT_SECRET
  if(!secret||secret.length<32||!receiptSecret||receiptSecret.length<32||secret===receiptSecret)throw Error('NATIVE_REVIEW_SIGNER_UNCOMMISSIONED')
  const policy=await db.enginePolicy.findUnique({where:{version:POLICY_VERSION}})
  if(!policy)throw Error('NATIVE_REVIEW_POLICY_UNCOMMISSIONED')
  return createNativeCodingReview({owner,source,store:nativeCodingReviewStore(),secret,expectedPolicyHash:policy.policyHash})
}
