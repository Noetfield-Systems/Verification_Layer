// Test-only local Workerd fixture. Never a deployable production entry or owner authority.
import { createHash } from 'node:crypto'
import { sha256 } from '../../src/lib/engine/hash'
import { POLICY_HASH, POLICY_VERSION } from '../../src/lib/engine/gates'
import { NATIVE_REVIEW_SCHEMA, NATIVE_REVIEW_VERIFIER_ID, nativeReviewManifestDigest, nativeReviewRequestDigest,
  type NativeCodingReviewRequest, type NativeReviewGrant, type ReviewIdentity, type IndependentSource,
  type NativeReviewOwnerPort, type NativeReviewSourcePort } from '../../src/lib/engine/native-coding-review'
import { createExistingCloudflareNativeCodingReview, type ExistingVerifierD1,
  type ExistingVerifierStorageOwnerPort } from '../../src/lib/native-coding-review-d1'

const digest=(s:string)=>'sha256:'+sha256(s)
const blob=(s:string)=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex')
const fixed=new Date('2026-12-29T04:00:00.000Z')
const identity:ReviewIdentity={ownerId:'fixture-owner',tenantId:'fixture-tenant',projectId:'fixture-project',verifierId:'fixture-independent-worker'}
const old='// SPDX-License-Identifier: MIT\nexport const value = 10\n'
const next='// SPDX-License-Identifier: MIT\nexport const value = 11\n'
const files=[{path:'src/value.ts',baseBlobSha:blob(old),headBlobSha:blob(next),baseText:old,headText:next}]
const environment='workerd fixture evaluator pinned; no provider'
const builderReceipt='{"fixture":"source builder receipt","status":"complete"}'
const request:NativeCodingReviewRequest={schema:NATIVE_REVIEW_SCHEMA,tenantId:identity.tenantId,projectId:identity.projectId,
  workPacketId:'coding-independent-verification',childWorkId:'fixture-child',leaseId:'fixture-lease',permitId:'fixture-permit',
  repository:'Noetfield-Systems/NOETFIELD-RUNTIME',baseSha:'a'.repeat(40),headSha:'b'.repeat(40),artifactManifestDigest:nativeReviewManifestDigest(files),
  evaluatorRepository:'Noetfield-Systems/Verification_Layer',evaluatorSha:'c'.repeat(40),evaluatorEnvironmentDigest:digest(environment),
  changedPaths:['src/value.ts'],requiredChecks:['fixture-unit'],budgetCeilingUsd:0}
const grant:NativeReviewGrant={requestDigest:nativeReviewRequestDigest(request),ownerId:identity.ownerId,tenantId:identity.tenantId,projectId:identity.projectId,
  workPacketId:request.workPacketId,childWorkId:request.childWorkId,permitId:request.permitId,leaseId:request.leaseId,
  permitDigest:digest('fixture permit'),leaseDigest:digest('fixture lease'),builderReceiptDigest:digest(builderReceipt),
  builderReceiptSignatureVerified:true,builderId:'fixture-builder',verifierId:identity.verifierId,leaseExecutorId:identity.verifierId,
  permittedAction:'repository-coding:review-only',permitStatus:'ACTIVE',leaseStatus:'LEASED',maximumCostUsd:0,
  permitExpiresAt:'2026-12-29T04:10:00.000Z',leaseExpiresAt:'2026-12-29T04:08:00.000Z'}
const log='fixture independent evaluator passed 3 tests'
const source:IndependentSource={repository:request.repository,baseSha:request.baseSha,headSha:request.headSha,builderId:grant.builderId,
  verifierId:identity.verifierId,evaluatorRepository:request.evaluatorRepository,evaluatorSha:request.evaluatorSha,environmentManifest:environment,
  builderReceiptJson:builderReceipt,files,checks:[{checkId:'fixture-unit',runId:'fixture-independent-run',evaluatorId:identity.verifierId,headSha:request.headSha,
    evaluatorRepository:request.evaluatorRepository,evaluatorSha:request.evaluatorSha,conclusion:'success',attempt:1,passed:3,failed:0,skipped:0,log,logDigest:digest(log)}]}
const anchorId='migrated-existing-attestation',anchorVerdict='sha256:'+'a'.repeat(64),anchorSignature='f'.repeat(64)
const storageOwner:ExistingVerifierStorageOwnerPort={async readVerifiedLineage(){return {projectId:'noetfield-verification-layer',
  status:'PHYSICAL_READBACK_VERIFIED',sourceEngine:'postgresql',destinationEngine:'d1',sourceArchiveDigest:digest('fixture source export'),
  destinationReadbackDigest:digest('fixture verified restore'),policyVersion:POLICY_VERSION,policyHash:POLICY_HASH,
  anchor:{id:anchorId,verdictHash:anchorVerdict,attestationSignatureDigest:digest(anchorSignature)}}}}
const owner:NativeReviewOwnerPort={async authorize(){return grant},
  async canRead(r,i){return r.projectId===identity.projectId&&r.tenantId===identity.tenantId&&i.ownerId===identity.ownerId&&i.verifierId===identity.verifierId}}
const independent:NativeReviewSourcePort={async read(){return source}}

async function seed(db:ExistingVerifierD1){
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS "EnginePolicy" (id TEXT PRIMARY KEY, version INTEGER NOT NULL UNIQUE, policyHash TEXT NOT NULL UNIQUE, config TEXT NOT NULL, createdAt TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS "IndependentAttestation" (id TEXT PRIMARY KEY, verdictHash TEXT NOT NULL, verified BOOLEAN NOT NULL, signatureValid BOOLEAN NOT NULL, gatesRecomputed BOOLEAN NOT NULL, gatesMatched BOOLEAN NOT NULL, attestationJson TEXT NOT NULL, attestationSig TEXT NOT NULL, verifierId TEXT NOT NULL, createdAt TEXT NOT NULL)'),
    db.prepare('INSERT OR IGNORE INTO "EnginePolicy" (id,version,policyHash,config,createdAt) VALUES (?,?,?,?,?)')
      .bind('migrated-policy',POLICY_VERSION,POLICY_HASH,'{}',fixed.toISOString()),
    db.prepare('INSERT OR IGNORE INTO "IndependentAttestation" (id,verdictHash,verified,signatureValid,gatesRecomputed,gatesMatched,attestationJson,attestationSig,verifierId,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(anchorId,anchorVerdict,1,1,1,1,'{"existing":"fixture-migrated"}',anchorSignature,'independent-verifier-v1',fixed.toISOString())
  ])
}
export default {
  async fetch(req:Request,env:{VERIFIER_DB:ExistingVerifierD1}){
    if(req.headers.get('authorization')!=='Bearer workerd-local-fixture-only')return Response.json({error:'fixture-auth-denied'},{status:401})
    const path=new URL(req.url).pathname
    if(path==='/health')return Response.json({status:'local-fixture-only'})
    if(path==='/seed'&&req.method==='POST'){await seed(env.VERIFIER_DB);return Response.json({seeded:true})}
    if(path==='/status'){
      const rows=await env.VERIFIER_DB.prepare('SELECT id,verifierId,verdictHash FROM "IndependentAttestation" ORDER BY id').all()
      return Response.json({rows:rows.results})
    }
    try{
      const service=await createExistingCloudflareNativeCodingReview({db:env.VERIFIER_DB,storageOwner,owner,source:independent,
        verifierSecret:'local-fixture-independent-verifier-only-secret',receiptSecret:'local-fixture-distinct-builder-receipt-secret',now:()=>fixed})
      if(path==='/review'&&req.method==='POST')return Response.json(await service.review(request,identity))
      if(path==='/foreign'&&req.method==='POST')return Response.json(await service.review(request,{...identity,tenantId:'foreign'}))
      if(path==='/receipt')return Response.json(await service.read(request,identity))
      if(path==='/fixture-info')return Response.json({verifierId:NATIVE_REVIEW_VERIFIER_ID})
      return Response.json({error:'not-found'},{status:404})
    }catch(error){return Response.json({error:error instanceof Error?error.message:'fixture-failed'},{status:409})}
  }
}
