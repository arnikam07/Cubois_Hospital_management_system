import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine,assess} from '../src/engine.mjs';
import {TestStore} from './test-store.mjs';
const nurse={id:1,zone:1,role:'TRIAGE_NURSE'};
const arrival={identifier:'SIM-01',age:34,mode:'WALK_IN',complaint:'Synthetic complaint'};
const normal={pulse:80,systolic:120,diastolic:80,spo2:98,respiratory:18,temperature:37,pain:2,gcs:15};
const form={vitals:normal,flags:[],lifesaving:false,highRisk:false,resources:1};
function setup(){
  let time=1000;const e=new Engine(new TestStore(),()=>time);
  const add=async(identifier='SIM-01')=>(await e.register({...arrival,identifier},nurse)).id;
  const change=async(id,action,body)=>e.change(id,{version:(await e.visit(id,nurse)).version,...body},nurse,action);
  return {e,add,change,advance:ms=>{time+=ms;return e.tick()}};
}
test('arrival validation, duplicate warning and closed visit reuse',async()=>{
  const {e,add,change}=setup();
  for(const bad of [{age:-1},{age:1.5},{mode:'car'},{complaint:' '},{identifier:'bad/id'}])await assert.rejects(()=>e.register({...arrival,...bad},nurse));
  const id=await add();await assert.rejects(()=>add('sim-01'),/open visit/);
  await assert.rejects(()=>e.visit(id,{...nurse,zone:2}),/not found/);
  await change(id,'close',{reason:'Simulation completed'});assert.ok(await add()>id);
});
test('all five suggestions and red flag boundaries',async()=>{
  for(const [fields,level] of [[{lifesaving:true},1],[{highRisk:true},2],[{resources:2},3],[{},4],[{resources:0},5]])assert.equal(assess({...form,...fields}).suggested,level);
  const at=assess({...form,vitals:{...normal,spo2:90,systolic:90}});assert.equal(at.score,0);
  assert.equal(assess({...form,flags:['Unable to speak'],vitals:{...normal,spo2:89,systolic:89,gcs:14}},normal).score,4);
});
test('invalid observations rejected before persistence',async()=>{
  const {e,add,change}=setup(),id=await add();
  for(const k of Object.keys(normal))for(const value of [null,-1,Infinity,'80'])await assert.rejects(()=>change(id,'observe',{...form,vitals:{...normal,[k]:value}}));
  for(const bad of [{flags:['unknown']},{resources:3},{highRisk:null},{vitals:{...normal,diastolic:140}}])await assert.rejects(()=>change(id,'observe',{...form,...bad}));
  assert.equal((await e.detail(id,nurse)).observations.length,0);
});
test('nurse confirmation, mandatory override reason, version checks and immutable audit',async()=>{
  const {e,add,change}=setup(),id=await add(),events=[];e.on('AcuityChanged',v=>events.push(v));
  await change(id,'observe',form);assert.equal((await e.visit(id,nurse)).level,null);
  await assert.rejects(()=>change(id,'confirm',{level:3,reason:' '}),/reason/);
  await assert.rejects(()=>change(id,'confirm',{level:4,version:0}),/Refresh/);
  await change(id,'confirm',{level:3,reason:'Simulation review'});assert.equal(events.length,1);
  await assert.rejects(()=>change(id,'confirm',{level:4}),/New assessment/);
  assert.ok((await e.detail(id,nurse)).audit.some(a=>a.kind==='Override'));
  for(const sql of ["UPDATE acuity_events SET actor='x'",'DELETE FROM acuity_events'])await assert.rejects(async()=>e.db.run(sql),/Append only/);
});
test('queue orders by confirmed level, score, arrival, stable ID and zone',async()=>{
  const {e,add,change,advance}=setup();
  const ids=[];for(const k of ['A','B','C','D','E']){await advance(1);ids.push(await add(k))}
  for(const [i,id] of ids.slice(0,4).entries()){await change(id,'observe',i===2?{...form,highRisk:true,flags:['Unable to speak']}:form);await change(id,'confirm',{level:i===3?1:2,reason:'Fixture'})}
  assert.deepEqual((await e.getPriorityQueue(1)).map(v=>v.id),[ids[3],ids[2],ids[0],ids[1],ids[4]]);
  assert.deepEqual(await e.getPriorityQueue(2),[]);
});
test('reassessment deadline prompts once without promotion; confirmation resets deadline',async()=>{
  const {e,add,change,advance}=setup(),id=await add();await change(id,'observe',form);await change(id,'confirm',{level:4});
  await advance(3599999);assert.equal((await e.visit(id,nurse)).overdue,0);await advance(1);await advance(1);
  assert.equal((await e.visit(id,nurse)).level,4);assert.equal((await e.visit(id,nurse)).overdue,1);
  assert.equal((await e.detail(id,nurse)).audit.filter(v=>v.kind==='ReassessmentDue').length,1);
  await change(id,'observe',form);await change(id,'confirm',{level:4});assert.equal((await e.visit(id,nurse)).overdue,0);
});
test('alert routing, two-stage escalation, acknowledgement rollback and trend history',async()=>{
  const {e,add,change,advance}=setup(),id=await add();
  await change(id,'observe',form);await change(id,'observe',{...form,vitals:{...normal,gcs:13}});
  assert.deepEqual((await e.detail(id,nurse)).observations.map(r=>r.gcs),[15,13]);
  const alert=(await e.inbox(nurse))[0],charge={...nurse,id:2,role:'CHARGE_NURSE'},doctor={...nurse,id:3,role:'DOCTOR'};
  assert.equal((await e.inbox({...nurse,id:9})).length,0);await advance(119999);assert.equal((await e.inbox(nurse)).length,1);
  await advance(1);assert.equal((await e.inbox(charge)).length,1);await advance(120000);assert.equal((await e.inbox(doctor)).length,1);
  await assert.rejects(()=>e.ack(alert.id,charge,'Reviewed'));await assert.rejects(()=>e.ack(alert.id,doctor,' '));
  await e.ack(alert.id,doctor,'Reviewed');assert.equal((await e.inbox(doctor)).length,0);
  assert.ok((await e.detail(id,nurse)).audit.some(a=>a.kind==='AlertAcknowledged'));
});

