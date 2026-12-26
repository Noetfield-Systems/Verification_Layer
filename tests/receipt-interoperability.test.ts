import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {canonicalJson,sha256,hmacSha256} from '../src/lib/engine/hash'
import {runVerification} from '../src/lib/engine/verify'
import {POLICY_HASH} from '../src/lib/engine/gates'
import {projectAetherStage,projectStudioTest,projectRuntimeSummary,projectNativeGateReceipt,type SourceContext,type NativeGateMaterial} from '../src/lib/engine/receipt-interoperability'

const ctx:SourceContext={project_id:'fixture-project',organization_id:'fixture-org',owner_id:'fixture-owner',operation_id:'op-001',source_sha:'a'.repeat(40)}
const artifactHash='b'.repeat(64), evidenceHash='c'.repeat(64)
function aether(){
 const receipt={operationKey:ctx.operation_id,artifactHash,artifactRef:'fixture:artifact',executor:'executor-fixture',durationMs:25,costUsd:null,
  verification:{operationKey:ctx.operation_id,artifactHash,verifier:'verifier-fixture',exitCode:0,evidenceHash}}
 return {version:1,id:'wf-fixture',organization:ctx.organization_id,project:ctx.project_id,owner:ctx.owner_id,stages:{validation:{status:'completed',operationKey:ctx.operation_id,artifactHash,receipt}}}
}
test('AETHER exact native operation, scope, artifact and independent-role evidence; unsigned and unknown cost',()=>{
 const v=projectAetherStage(aether(),'validation',ctx,'wf-fixture')
 assert.equal(v.app,'AETHER');assert.equal(v.source_sha,ctx.source_sha)
 assert.equal(v.artifact_sha256,artifactHash);assert.equal(v.evidence_sha256,evidenceHash)
 assert.equal(v.native_receipt_sha256,sha256(canonicalJson(aether().stages.validation.receipt)))
 assert.equal(v.verifier.identity,'verifier-fixture');assert.equal(v.verifier.exit_code,0)
 assert.equal(v.verifier.separation,'reported-distinct')
 assert.equal(v.native_authenticity,'not-present');assert.equal(v.native_attestation_sha256,null)
 assert.equal(v.measurements.actual_cost_usd,null);assert.equal(v.measurements.reported_cost_usd,null)
 assert.equal(v.observation,'source-reported');assert.deepEqual(v.missing,[])
 assert.equal(v.execution_authorized,false);assert.equal(v.delivery_verified,false)
})
test('AETHER refuses cross-tenant or workflow mismatches and non-completed stages',()=>{
 for(const c of [{...ctx,project_id:'other'},{...ctx,owner_id:'other'},{...ctx,organization_id:null},{...ctx,operation_id:'other'},{...ctx,source_sha:'main'}])
  assert.throws(()=>projectAetherStage(aether(),'validation',c,'wf-fixture'))
 assert.throws(()=>projectAetherStage(aether(),'validation',ctx,'other'))
 const w=aether();w.stages.validation.status='running';assert.throws(()=>projectAetherStage(w,'validation',ctx,'wf-fixture'))
})
test('AETHER rejects operation/hash disagreement, self-verifier, nonzero exit, missing evidence or invalid cost',()=>{
 const changes=[
  (w:ReturnType<typeof aether>)=>w.stages.validation.receipt.verification.operationKey='other',
  (w:ReturnType<typeof aether>)=>w.stages.validation.receipt.verification.artifactHash='d'.repeat(64),
  (w:ReturnType<typeof aether>)=>w.stages.validation.receipt.verification.verifier='executor-fixture',
  (w:ReturnType<typeof aether>)=>w.stages.validation.receipt.verification.exitCode=1,
  (w:ReturnType<typeof aether>)=>w.stages.validation.receipt.verification.evidenceHash='missing',
  (w:ReturnType<typeof aether>)=>Object.assign(w.stages.validation.receipt,{costUsd:-1})
 ]
 for(const change of changes){const w=aether();change(w);assert.throws(()=>projectAetherStage(w,'validation',ctx,'wf-fixture'))}
})
test('AETHER reported cost remains separate from reconciled cost; absent source SHA stays incomplete',()=>{
 const w=aether();Object.assign(w.stages.validation.receipt,{costUsd:0.12})
 const v=projectAetherStage(w,'validation',{...ctx,source_sha:null},'wf-fixture')
 assert.equal(v.measurements.reported_cost_usd,0.12);assert.equal(v.measurements.actual_cost_usd,null)
 assert.equal(v.observation,'incomplete');assert.ok(v.missing.includes('source_sha'))
})
const studioCtx={...ctx,organization_id:null};const projectRow={id:ctx.project_id,owner:ctx.owner_id};
const studio={id:ctx.operation_id,project:ctx.project_id,revision:7,kind:'test',status:'PASS',
 data:JSON.stringify({ok:true,linuxVerified:true,exitCode:0,stdout:'fixture result',stderr:''})}
const usage={id:ctx.operation_id,project:ctx.project_id,owner:ctx.owner_id,kind:'sandbox',provider:'cloudflare-container',status:'PASS',duration_ms:80,input_tokens:null,output_tokens:null}
test('Studio real native row shape preserves exact run, revision, measured duration and missing verifier/artifact without inventing proof',()=>{
 const v=projectStudioTest(studio,studioCtx,7,{projectRow,usageRow:usage})
 assert.equal(v.app,'VERIDCODE_STUDIO');assert.equal(v.evidence_sha256,sha256(studio.data))
 assert.equal(v.evidence_digest_kind,'native-result-json');assert.equal(v.artifact_sha256,null)
 assert.equal(v.verifier.identity,null);assert.equal(v.verifier.exit_code,0)
 assert.equal(v.measurements.elapsed_ms,80);assert.equal(v.measurements.actual_cost_usd,null)
 assert.equal(v.observation,'incomplete');assert.ok(v.missing.includes('independent_verifier_proof'))
 assert.equal(v.execution_authorized,false);assert.equal(v.delivery_verified,false)
})
test('Studio rejects wrong scope/run/revision, inconsistent pass and injected usage; failure exit preserved',()=>{
 assert.throws(()=>projectStudioTest({...studio,project:'other'},studioCtx,7,{projectRow}))
 assert.throws(()=>projectStudioTest({...studio,id:'different'},studioCtx,7,{projectRow}))
 assert.throws(()=>projectStudioTest(studio,studioCtx,8,{projectRow}))
 assert.throws(()=>projectStudioTest({...studio,data:JSON.stringify({ok:true,linuxVerified:true,exitCode:1})},studioCtx,7,{projectRow}))
 assert.throws(()=>projectStudioTest(studio,studioCtx,7,{projectRow,usageRow:{...usage,owner:'other'}}))
 assert.throws(()=>projectStudioTest(studio,studioCtx,7,{projectRow:{...projectRow,owner:'other'}}))
 const fail=projectStudioTest({...studio,status:'FAIL',data:JSON.stringify({ok:false,linuxVerified:true,exitCode:3})},studioCtx,7,{projectRow})
 assert.equal(fail.verifier.exit_code,3);assert.equal(fail.verifier.result,'fail');assert.equal(fail.observation,'incomplete')
})
test('Studio immutable revision digest is not a native sandbox input digest or independent verification',()=>{
 const revisionRow={project_id:ctx.project_id,revision:7,files:JSON.stringify({'src/app.mjs':'export const v=1','test/app.test.mjs':'fixture'})}
 const v=projectStudioTest(studio,studioCtx,7,{projectRow,revisionRow})
 assert.equal(v.native_source_revision,'7');assert.equal(v.artifact_sha256,sha256(revisionRow.files));assert.equal(v.artifact_digest_kind,'studio-revision-json')
 assert.equal(v.observation,'incomplete');assert.ok(v.missing.includes('native_sandbox_input_digest_not_evidenced'))
 assert.throws(()=>projectStudioTest(studio,studioCtx,7,{projectRow,revisionRow:{...revisionRow,revision:8}}))
 const infra=projectStudioTest({...studio,status:'FAIL',data:JSON.stringify({ok:false,error:'SANDBOX_UNAVAILABLE'})},studioCtx,7,{projectRow})
 assert.equal(infra.verifier.exit_code,null);assert.equal(infra.verifier.result,'unknown')
})
test('Runtime existing sorted-key blank-field hash is verified as integrity only, tamper and scope rejected',()=>{
 const native={run_id:ctx.operation_id,project_id:ctx.project_id,result:'PASS',receipt_hash:''}
 const sealed={...native,receipt_hash:sha256(canonicalJson(native))}
 const v=projectRuntimeSummary(sealed,ctx)
 assert.equal(v.native_authenticity,'hash-match-only');assert.equal(v.observation,'incomplete');assert.equal(v.native_integrity_hash,sealed.receipt_hash)
 assert.equal(v.delivery_verified,false);assert.equal(v.verifier.identity,null)
 assert.throws(()=>projectRuntimeSummary({...sealed,result:'FAIL'},ctx))
 assert.throws(()=>projectRuntimeSummary(sealed,{...ctx,project_id:'other'}))
})
const keys={receiptSecret:'fixture-receipt-key-32-bytes-not-for-live-use',verifierSecret:'fixture-different-verifier-key-32-bytes-not-for-live-use'}
const generated=runVerification({artifact:'// SPDX-License-Identifier: MIT\n// Copyright (c) Noetfield\nexport function hello(){return "ok"}\n',artifactType:'code',source:'custom',projectId:ctx.project_id},{
 expectedPolicyHash:POLICY_HASH,secret:keys.receiptSecret,costUsdPerVerify:0.0008,issuedAtUnix:1794200000})
const signedCtx={...ctx,operation_id:generated.verdictHash}
function actualFormatAttestation(recomputed=true){
 const attestation={schema:'noetfield.attestation/v1',verifier_id:'independent-verifier-v1',verdict_hash:generated.verdictHash,
   receipt_signature_valid:true,gates_recomputed:recomputed,gates_matched:recomputed,verified:true,
   verified_at:'2026-12-26T00:00:00.000Z',receipt_signature:generated.receiptSignature}
 const attestationJson=canonicalJson(attestation)
 return {receiptJson:generated.receiptJson,receiptSignature:generated.receiptSignature,attestationJson,attestationSignature:hmacSha256(keys.verifierSecret,attestationJson)}
}
test('existing engine real HMAC and native attestation-format fixture verified, no token or signature exported',()=>{
 const m=actualFormatAttestation()
 const v=projectNativeGateReceipt(m,signedCtx,keys)
 assert.equal(v.native_authenticity,'native-hmac-and-attestation-verified')
 assert.equal(v.native_receipt_sha256,sha256(generated.receiptJson))
 assert.equal(v.artifact_sha256,generated.artifactHash.slice(7))
 assert.equal(v.verifier.identity,'independent-verifier-v1');assert.equal(v.verifier.separation,'same-verifier-process')
 assert.equal(v.verifier.exit_code,null);assert.equal(v.verifier.result,'pass')
 assert.equal(v.observation,'incomplete');assert.ok(v.missing.includes('independent_execution_proof_not_supplied'))
 assert.equal(v.measurements.actual_cost_usd,null);assert.equal(v.measurements.reported_cost_usd,0.0008)
 const output=JSON.stringify(v)
 assert.ok(!output.includes(generated.receiptSignature));assert.ok(!output.includes(m.attestationSignature));assert.ok(!output.includes(generated.deployToken!.token))
})
test('signature-only and un-recomputed gate attestation cannot be upgraded',()=>{
 const noAttestation:NativeGateMaterial={receiptJson:generated.receiptJson,receiptSignature:generated.receiptSignature,attestationJson:null,attestationSignature:null}
 const v=projectNativeGateReceipt(noAttestation,signedCtx,keys)
 assert.equal(v.native_authenticity,'native-hmac-verified');assert.equal(v.verifier.result,'unknown')
 const a=projectNativeGateReceipt(actualFormatAttestation(false),signedCtx,keys)
 assert.equal(a.native_authenticity,'native-hmac-and-attestation-verified');assert.equal(a.verifier.result,'unknown')
 assert.ok(a.missing.includes('gates_not_independently_recomputed'))
})
test('native signature tamper, mismatched scope, same/unconfigured keys or signed attestation bound to another receipt fail closed',()=>{
 const m=actualFormatAttestation()
 assert.throws(()=>projectNativeGateReceipt({...m,receiptJson:m.receiptJson+' '},signedCtx,keys))
 assert.throws(()=>projectNativeGateReceipt({...m,receiptSignature:'f'.repeat(64)},signedCtx,keys))
 assert.throws(()=>projectNativeGateReceipt({...m,attestationSignature:'e'.repeat(64)},signedCtx,keys))
 assert.throws(()=>projectNativeGateReceipt(m,{...signedCtx,project_id:'other'},keys))
 assert.throws(()=>projectNativeGateReceipt(m,signedCtx,{receiptSecret:keys.receiptSecret,verifierSecret:keys.receiptSecret}))
 assert.throws(()=>projectNativeGateReceipt(m,signedCtx,{receiptSecret:'',verifierSecret:keys.verifierSecret}))
 const wrong=canonicalJson({...JSON.parse(m.attestationJson),receipt_signature:'d'.repeat(64)})
 assert.throws(()=>projectNativeGateReceipt({...m,attestationJson:wrong,attestationSignature:hmacSha256(keys.verifierSecret,wrong)},signedCtx,keys))
})
