import {test} from "node:test"
import {randomUUID} from "node:crypto"
import assert from "node:assert/strict"
import {setup,product} from "./fixture.mjs"

async function scenario(t,price=10){
  const env=await setup(t,{live:false})
  const admin=await env.register("operator",true)
  const user=await env.register("visitor")
  await product(admin,{price})
  const {key,id}=await user.post("/api/me/keys",{label:"one",currency:"TST"},201)
  const api=env.client()
  const call=(idempotency,value,status)=>api.call("places",key,idempotency,{value},status)
  return {...env,admin,user,key,id,call}
}

test("20 equal requests reach the upstream once, 32 different requests cannot spend beyond the balance",async t=>{
  const {admin,user,call,first,observed}=await scenario(t)
  await call(randomUUID(),"a",402)
  assert.equal(observed.length,0)
  const grants=await Promise.all(Array.from({length:8},()=>user.request("/api/me/trial","POST",{})))
  assert.equal(grants.filter(r=>r.status===201).length,1)
  assert.equal(grants.filter(r=>r.status===409).length,7)
  const same=randomUUID()
  const replies=await Promise.all(Array.from({length:20},()=>call(same,"slow")))
  const success=replies.find(r=>r.status===200)
  assert.ok(success)
  for(const r of replies){
    assert.ok(r.status===200 || r.body.error==="in_progress")
    assert.equal(r.body.requestId,success.body.requestId)
  }
  assert.equal(observed.length,1)
  const replay=await call(same,"slow",200)
  assert.deepEqual(replay.body,success.body)
  assert.equal(replay.headers.get("idempotency-replayed"),"true")
  await call(same,"different",409)
  const burst=await Promise.all(Array.from({length:32},(_,i)=>call(randomUUID(),"job"+i)))
  assert.equal(burst.filter(r=>r.status===200).length,9)
  assert.equal(burst.filter(r=>r.status===402).length,23)
  assert.equal(observed.length,10)
  assert.deepEqual(await first("SELECT available,held FROM wallets"),{available:0,held:0})
  const ledger=await first(`SELECT sum(available_delta) balance,sum(held_delta) held, count(*) postings,
    sum(kind='capture') charged, sum(kind='credit') credits FROM ledger`)
  assert.deepEqual(ledger,{balance:0,held:0,postings:21,charged:10,credits:1})
  assert.equal((await first("SELECT count(*) n FROM calls WHERE state='succeeded'")).n,10)
  const audit=await admin.get("/api/ops/reconcile")
  assert.equal(audit.ok,true)
  assert.deepEqual(audit.totals[0],{currency:"TST",funded:100,charged:100,pending:0,available:0,held:0,requests:10,released:0,successes:10,difference:0})
  console.log("Concurrent attempts",JSON.stringify({duplicate:replies.length,unique:burst.length,upstream:observed.length,ledger}))
})

test("Invalid, redirected, oversized and slow upstream responses release all holds exactly once",async t=>{
  const {admin,user,call,first,observed}=await scenario(t)
  await user.post("/api/me/trial",{},201)
  const cases=["fail","junk","huge","empty","redirect","error","timeout"]
  const calls=cases.map(()=>randomUUID())
  const failed=await Promise.all(cases.map((value,i)=>call(calls[i],value,502)))
  for(const [i,reply] of failed.entries()){
    assert.equal(reply.body.charged,0)
    assert.equal(reply.body.error,cases[i]==="timeout"?"upstream_timeout":"upstream_failed")
    assert.deepEqual((await call(calls[i],cases[i],502)).body,reply.body)
  }
  assert.equal(observed.length,cases.length)
  assert.deepEqual(await first("SELECT available,held FROM wallets"),{available:100,held:0})
  assert.deepEqual(await first("SELECT count(*) n FROM ledger WHERE kind='release'"),{n:cases.length})
  assert.equal((await admin.get("/api/ops/reconcile")).ok,true)
})

test("Interrupted request is released by one of two sweepers, late settlement fails, cached results expire without rebilling",async t=>{
  const {admin,user,id,first,exec,mf}=await scenario(t)
  await user.post("/api/me/trial",{},201)
  const insert=(name,age)=>exec(`INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,created_at)
     VALUES(?,?,?,'TST','places',10,?,'interrupted',unixepoch()-?)`,name,user.id,id,randomUUID(),age)
  await insert("crash",121)
  await insert("fresh",1)
  await insert("old",86000)
  await exec("UPDATE calls SET state='succeeded',result='encrypted',finished_at=unixepoch()-86401 WHERE id='old'")
  const before=await admin.get("/api/ops/reconcile")
  assert.equal(before.ok,false)
  assert.equal(before.issues[0].reason,"expired_hold")
  assert.deepEqual(await first("SELECT available,held FROM wallets"),{available:70,held:20})
  const worker=await mf.getWorker()
  await Promise.all([worker.scheduled({cron:"*/2 * * * *"}),admin.post("/api/ops/recover",{})])
  const again=await admin.post("/api/ops/recover",{})
  assert.equal(again.released+again.pruned,0)
  assert.deepEqual(await first("SELECT available,held FROM wallets"),{available:80,held:10})
  assert.deepEqual(await first("SELECT state,failure FROM calls WHERE id='crash'"),{state:"released",failure:"expired_hold"})
  assert.equal((await first("SELECT result FROM calls WHERE id='old'")).result,null)
  assert.equal((await first("SELECT count(*) n FROM ledger WHERE kind='release'")).n,1)
  const late=await exec("UPDATE calls SET state='succeeded',finished_at=unixepoch(),result='late' WHERE id='crash' AND state='reserved'")
  assert.equal(late.meta.changes,0)
  assert.equal((await admin.get("/api/ops/reconcile")).ok,true)
})

test("Live lock and independent keys, published product state and origin policy",async t=>{
  const {admin,user,call,client,key,observed}=await scenario(t)
  await admin.post("/api/ops/settings",{currency:"USD",active:true,instructions:"test only"},409)
  await user.post("/api/me/payments",{amount:20,nonce:randomUUID(),currency:"USD"},409)
  for(const amount of [-1,1.1,0,"100",10000001]){
    await user.post("/api/me/payments",{amount,nonce:randomUUID(),currency:"TST"},400)
  }
  await user.request("/api/me/trial","POST",{},403,{origin:"https://example.org"})
  await user.post("/api/me/trial",{},201)
  const other=await user.post("/api/me/keys",{label:"other",currency:"TST"},201)
  const requestId=randomUUID()
  await call(requestId,"abc",200)
  await client().call("places",other.key,requestId,{value:"abc"},409)
  await admin.post("/api/ops/products/places",{published:false})
  await call(randomUUID(),"abc",404)
  await call(requestId,"abc",200)
  assert.equal(observed.length,1)
  assert.equal(observed[0].auth,null)
  assert.ok(!JSON.stringify(await user.get("/api/me")).includes(key))
  assert.equal((await client().get("/api/catalog")).products.length,0)
  await admin.post("/api/ops/products/places",{published:true},400)
  await admin.post("/api/ops/sources",{name:"Manual",url:"https://outside.example.org/",field:"data",currency:"TST",attribution:"Example"},400)
})
