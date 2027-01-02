import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
const state=await mkdtemp(join(tmpdir(),'verifier-native-review-local-'))
const port=8794,origin='http://127.0.0.1:'+port
const cleanEnv={...process.env,WRANGLER_SEND_METRICS:'false',CI:'1'}
delete cleanEnv.CLOUDFLARE_API_TOKEN
delete cleanEnv.CLOUDFLARE_ACCOUNT_ID
delete cleanEnv.CF_API_TOKEN
delete cleanEnv.CLOUDFLARE_API_KEY
delete cleanEnv.CLOUDFLARE_EMAIL
let worker,output=''
async function start(){
  output=''
  worker=spawn('npx',['--yes','wrangler@4.176.0','dev','--local','--ip','127.0.0.1','--port',String(port),
    '--config','tests/fixtures/native-review-d1.wrangler.jsonc','--persist-to',state],{env:cleanEnv,stdio:['ignore','pipe','pipe'],detached:true})
  for(const stream of [worker.stdout,worker.stderr])stream.on('data',b=>{output=(output+b.toString()).slice(-12000)})
  const end=Date.now()+90000
  while(Date.now()<end){
    if(worker.exitCode!==null)throw Error('local worker exited: '+output)
    try{const h=await call('/health');if(h.status===200)return}catch{}
    await new Promise(r=>setTimeout(r,250))
  }
  throw Error('local Workerd startup timeout: '+output)
}
async function stop(){
  if(!worker)return
  if(worker.exitCode===null&&worker.signalCode===null){
    const e=once(worker,'exit');try{process.kill(-worker.pid,'SIGTERM')}catch{}
    await Promise.race([e,new Promise(r=>setTimeout(r,3000))])
    if(worker.exitCode===null&&worker.signalCode===null)try{process.kill(-worker.pid,'SIGKILL')}catch{}
  }
  worker=null
}
async function call(path,method='GET'){
  const r=await fetch(origin+path,{method,headers:{Authorization:'Bearer workerd-local-fixture-only'},signal:AbortSignal.timeout(5000)})
  return {status:r.status,body:await r.json()}
}
try{
  await start()
  const blank=await call('/review','POST')
  assert.equal(blank.status,409);assert.equal(blank.body.error,'VERIFIER_D1_PHYSICAL_LINEAGE_MISMATCH')
  assert.equal((await call('/seed','POST')).status,200) // isolated migration fixture only
  const wrong=await call('/foreign','POST')
  assert.equal(wrong.status,409);assert.equal(wrong.body.error,'NATIVE_REVIEW_OWNER_SCOPE_DENIED')
  const [a,b]=await Promise.all([call('/review','POST'),call('/review','POST')])
  assert.equal(a.status,200,JSON.stringify(a.body));assert.equal(b.status,200,JSON.stringify(b.body))
  assert.equal(a.body.receipt.verified,true);assert.equal(a.body.receipt.deployAuthorized,false);assert.equal(a.body.receipt.modelCalls,0)
  assert.equal(a.body.signature,b.body.signature);assert.equal(a.body.receipt.workPacketId,'coding-independent-verification')
  assert.ok(!JSON.stringify(a.body).includes('deploy_token'))
  const before=await call('/status')
  assert.equal(before.body.rows.length,2)
  assert.equal(before.body.rows.filter(r=>r.id==='migrated-existing-attestation').length,1)
  assert.equal(before.body.rows.filter(r=>r.verifierId==='independent-native-coding-review-v1').length,1)
  await stop()
  await start() // actual new Workerd process using the same local D1 files
  const read=await call('/receipt')
  assert.equal(read.status,200,JSON.stringify(read.body));assert.equal(read.body.signature,a.body.signature)
  assert.deepEqual((await call('/status')).body.rows,before.body.rows)
  console.log('PASS real local Workerd/D1: blank storage rejected, existing migrated anchor retained, foreign tenant denied, exact one review receipt, restart readback unchanged, no deployment or model calls')
}catch(error){
  console.error(output);throw error
}finally{
  await stop()
  await rm(state,{recursive:true,force:true})
}
