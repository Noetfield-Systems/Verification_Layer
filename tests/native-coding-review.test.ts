import { test, expect } from 'bun:test'
import { createHash } from 'node:crypto'
import { sha256 } from '../src/lib/engine/hash'
import { POLICY_HASH } from '../src/lib/engine/gates'
import {
  createNativeCodingReview, nativeReviewManifestDigest, nativeReviewRequestDigest, nativeReviewReceiptKey,
  NATIVE_REVIEW_SCHEMA, NATIVE_REVIEW_VERIFIER_ID, type NativeCodingReviewRequest, type NativeReviewGrant,
  type ReviewIdentity, type IndependentSource, type NativeReviewOwnerPort, type NativeReviewSourcePort, type NativeReviewStore,
} from '../src/lib/engine/native-coding-review'

const digest=(s:string)=>'sha256:'+sha256(s)
const blob=(s:string)=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex')
const secret='fixture-native-review-verifier-key-not-production'
const fixed=new Date('2026-12-29T04:00:00.000Z')
const identity:ReviewIdentity={ownerId:'internal-owner',tenantId:'tenant-exact',projectId:'project-exact',verifierId:'independent-worker-1'}
const base='// SPDX-License-Identifier: MIT\nexport const result = 1\n'
const head='// SPDX-License-Identifier: MIT\nexport const result = 2\n'
const files=[{path:'src/result.ts',baseBlobSha:blob(base),headBlobSha:blob(head),baseText:base,headText:head}]
const environment='node24;dependency-lock:fixture;isolated=true'
const originalReceipt='{"fixture":"actual owner builder receipt bytes","status":"complete"}'
const request:NativeCodingReviewRequest={schema:NATIVE_REVIEW_SCHEMA,tenantId:identity.tenantId,projectId:identity.projectId,
  workPacketId:'coding-independent-verification',childWorkId:'child-exact',leaseId:'lease-native-1',permitId:'permit-native-1',
  repository:'Noetfield-Systems/NOETFIELD-RUNTIME',baseSha:'a'.repeat(40),headSha:'b'.repeat(40),artifactManifestDigest:nativeReviewManifestDigest(files),
  evaluatorRepository:'Noetfield-Systems/Verification_Layer',evaluatorSha:'c'.repeat(40),evaluatorEnvironmentDigest:digest(environment),
  changedPaths:['src/result.ts'],requiredChecks:['unit'],budgetCeilingUsd:0}
const grant:NativeReviewGrant={requestDigest:nativeReviewRequestDigest(request),ownerId:identity.ownerId,tenantId:request.tenantId,projectId:request.projectId,
  workPacketId:request.workPacketId,childWorkId:request.childWorkId,permitId:request.permitId,leaseId:request.leaseId,
  permitDigest:digest('canonical fixture permit'),leaseDigest:digest('canonical fixture lease'),builderReceiptDigest:digest(originalReceipt),
  builderReceiptSignatureVerified:true,builderId:'builder-one',verifierId:identity.verifierId,leaseExecutorId:identity.verifierId,
  permittedAction:'repository-coding:review-only',permitStatus:'ACTIVE',leaseStatus:'LEASED',maximumCostUsd:0,
  permitExpiresAt:'2026-12-29T04:05:00.000Z',leaseExpiresAt:'2026-12-29T04:03:00.000Z'}
const log='unit passed: 3 independent fixture assertions'
const source:IndependentSource={repository:request.repository,baseSha:request.baseSha,headSha:request.headSha,builderId:grant.builderId,
  verifierId:identity.verifierId,evaluatorRepository:request.evaluatorRepository,evaluatorSha:request.evaluatorSha,environmentManifest:environment,
  builderReceiptJson:originalReceipt,files,checks:[{checkId:'unit',runId:'independent-run-1',evaluatorId:identity.verifierId,
    headSha:request.headSha,evaluatorRepository:request.evaluatorRepository,evaluatorSha:request.evaluatorSha,conclusion:'success',
    attempt:1,passed:3,failed:0,skipped:0,log,logDigest:digest(log)}]}
function fixture(opts:{grant?:NativeReviewGrant|null;source?:IndependentSource|null;store?:NativeReviewStore;now?:()=>Date}={}){
  let reads=0,writes=0
  const rows=new Map<string,{receiptJson:string;signature:string}>()
  const owner:NativeReviewOwnerPort={async authorize(){return opts.grant===undefined?grant:opts.grant},
    async canRead(r,i){return r.tenantId===identity.tenantId&&r.projectId===identity.projectId&&i.ownerId===identity.ownerId&&i.verifierId===identity.verifierId}}
  const independent:NativeReviewSourcePort={async read(){reads++;return opts.source===undefined?source:opts.source}}
  const store:NativeReviewStore=opts.store??{async read(key){return rows.get(key)??null},
    async saveOnce(key,receipt){if(!rows.has(key)){writes++;rows.set(key,receipt)}return rows.get(key)!}}
  return {service:createNativeCodingReview({owner,source:independent,store,secret,expectedPolicyHash:POLICY_HASH,now:opts.now??(()=>fixed)}),
    owner,independent,store,rows,reads:()=>reads,writes:()=>writes}
}
test('exact owner WorkPacket/lease/permit + independent immutable Git/evaluator evidence produces signed review only',async()=>{
  const f=fixture(),result=await f.service.review(request,identity)
  expect(result.receipt.verified).toBe(true)
  expect(result.receipt.reviewOnly).toBe(true)
  expect(result.receipt.deployAuthorized).toBe(false)
  expect(result.receipt.modelCalls).toBe(0)
  expect(result.receipt.workPacketId).toBe(request.workPacketId)
  expect(result.receipt.permitDigest).toBe(grant.permitDigest)
  expect(result.receipt.builderReceiptDigest).toBe(grant.builderReceiptDigest)
  expect(result.receipt.evaluatorSha).toBe(request.evaluatorSha)
  expect(result.receipt.checks[0].logDigest).toBe(digest(log))
  expect(result.receipt.gates).toHaveLength(7)
  expect(JSON.stringify(result)).not.toContain('deploy_token')
  expect(JSON.stringify(result)).not.toContain(head)
  expect(JSON.stringify(result)).not.toContain(log)
  const replay=await f.service.review(request,identity)
  expect(replay.replayed).toBe(true);expect(replay.signature).toBe(result.signature)
  expect(f.reads()).toBe(1);expect(f.writes()).toBe(1)
  const reopened=createNativeCodingReview({owner:f.owner,source:f.independent,store:f.store,secret,expectedPolicyHash:POLICY_HASH,now:()=>new Date('2026-12-30')})
  expect((await reopened.read(request,identity))?.signature).toBe(result.signature)
  await expect(reopened.review(request,identity)).rejects.toThrow('NATIVE_REVIEW_OWNER_GRANT_DENIED')
})
test('wrong project, identity collision, lease scope, expired grant and extra request fields deny before source or persistence',async()=>{
  for(const bad of [
    null,{...grant,tenantId:'foreign'},{...grant,childWorkId:'foreign'},{...grant,builderId:identity.verifierId},
    {...grant,leaseExecutorId:'wrong-runner'},{...grant,maximumCostUsd:1 as 0},{...grant,builderReceiptSignatureVerified:false as true},
    {...grant,leaseExpiresAt:'2026-12-29T03:00:00Z'}
  ]){
    const f=fixture({grant:bad})
    await expect(f.service.review(request,identity)).rejects.toThrow('NATIVE_REVIEW_OWNER_GRANT_DENIED')
    expect(f.reads()).toBe(0);expect(f.writes()).toBe(0)
  }
  const f=fixture()
  await expect(f.service.review(request,{...identity,tenantId:'foreign'})).rejects.toThrow('NATIVE_REVIEW_OWNER_SCOPE_DENIED')
  await expect(f.service.review({...request,deployToken:'forged'},identity)).rejects.toThrow('NATIVE_REVIEW_INVALID_REQUEST')
  await expect(f.service.read(request,{...identity,ownerId:'foreign'})).rejects.toThrow('NATIVE_REVIEW_OWNER_SCOPE_DENIED')
  await expect(f.service.review({...request,evaluatorRepository:request.repository,evaluatorSha:request.headSha},identity)).rejects.toThrow('NATIVE_REVIEW_INVALID_SCOPE')
  expect(f.reads()).toBe(0);expect(f.writes()).toBe(0)
})
test('source mismatch, tampered bytes/log, altered evaluator and missing checks deny without receipt',async()=>{
  for(const bad of [
    {...source,headSha:'d'.repeat(40)}, {...source,builderReceiptJson:'tampered'}, {...source,environmentManifest:'tampered'},
    {...source,files:[{...files[0],headText:'tampered'}]}, {...source,checks:[]},
    {...source,checks:[{...source.checks[0],evaluatorSha:request.headSha}]}, {...source,checks:[{...source.checks[0],log:'tampered'}]},
    {...source,checks:[{...source.checks[0],evaluatorId:grant.builderId}]}
  ]){
    const f=fixture({source:bad})
    await expect(f.service.review(request,identity)).rejects.toThrow(/NATIVE_REVIEW_(SOURCE|CHECK)_MISMATCH/)
    expect(f.writes()).toBe(0)
  }
})
test('actual independent failed or skipped tests produce signed negative review, never deployment authority',async()=>{
  for(const check of [{...source.checks[0],conclusion:'failure' as const,failed:1},{...source.checks[0],skipped:1}]){
    const f=fixture({source:{...source,checks:[check]}})
    const result=await f.service.review(request,identity)
    expect(result.receipt.verified).toBe(false);expect(result.receipt.deployAuthorized).toBe(false)
    expect(result.receipt.checks[0].accepted).toBe(false);expect(f.writes()).toBe(1)
  }
})
test('tampered persisted receipt and changed authentic grant cannot replay',async()=>{
  const f=fixture();await f.service.review(request,identity)
  const key=nativeReviewReceiptKey(request),old=f.rows.get(key)!
  const changed=fixture({store:f.store,grant:{...grant,permitDigest:digest('changed permit')}})
  await expect(changed.service.review(request,identity)).rejects.toThrow('NATIVE_REVIEW_RECEIPT_GRANT_MISMATCH')
  f.rows.set(key,{...old,receiptJson:old.receiptJson.replace('tenant-exact','tenant-other')})
  await expect(f.service.read(request,identity)).rejects.toThrow('NATIVE_REVIEW_RECEIPT_TAMPERED')
})
test('real existing PostgreSQL attestation store serializes exact review receipt and reopens independently',async()=>{
  if(process.env.NATIVE_CODING_REVIEW_TEST_DB!=='1')return
  if(!/^postgresql:\/\/verification:test-only@127\.0\.0\.1:5432\/verification_e2e\?schema=public$/.test(process.env.DATABASE_URL??''))throw Error('FIXTURE_DATABASE_ONLY')
  const [{PrismaClient},{nativeCodingReviewStore}]=await Promise.all([import('@prisma/client'),import('../src/lib/native-coding-review')])
  const one=new PrismaClient(),two=new PrismaClient(),key=nativeReviewReceiptKey(request)
  try{
    const f=fixture({store:nativeCodingReviewStore(one)})
    const [a,b]=await Promise.all([f.service.review(request,identity),f.service.review(request,identity)])
    expect(a.signature).toBe(b.signature)
    expect(await one.independentAttestation.count({where:{verdictHash:key,verifierId:NATIVE_REVIEW_VERIFIER_ID}})).toBe(1)
    await one.$disconnect()
    const reopened=fixture({store:nativeCodingReviewStore(two)})
    expect((await reopened.service.read(request,identity))?.signature).toBe(a.signature)
  }finally{
    await two.independentAttestation.deleteMany({where:{verdictHash:key,verifierId:NATIVE_REVIEW_VERIFIER_ID}})
    await Promise.all([one.$disconnect(),two.$disconnect()])
  }
})

for (const [label, check] of [
  ['missing run ID', {...source.checks[0], runId: undefined}],
  ['empty test log', {...source.checks[0], log: '', logDigest: digest('')}],
  ['blank test log', {...source.checks[0], log: '  ', logDigest: digest('  ')}],
] as const) {
  test(`reject incomplete check evidence: ${label}`, async () => {
    const checks = [check] as IndependentSource['checks']
    const f = fixture({source: {...source, checks}})
    await expect(f.service.review(request, identity)).rejects.toThrow('NATIVE_REVIEW_CHECK_MISMATCH')
    expect(f.writes()).toBe(0)
  })
}

test('reject a missing required check in a sparse source array', async () => {
  const f = fixture({source: {...source, checks: new Array(1)}})
  await expect(f.service.review(request, identity)).rejects.toThrow('NATIVE_REVIEW_CHECK_MISMATCH')
  expect(f.writes()).toBe(0)
})
