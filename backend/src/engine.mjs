import { EventEmitter } from 'node:events';

export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), {status});
}
function integer(x, min, max, name) {
  check(Number.isSafeInteger(x) && x >= min && x <= max, 'Invalid ' + name);
  return x;
}
function label(x, max, name) {
  check(typeof x === 'string' && x.trim() && x.trim().length <= max, 'Invalid ' + name);
  return x.trim();
}
export const limits = {pulse:[0,350], systolic:[0,350], diastolic:[0,250], spo2:[0,100], respiratory:[0,150], temperature:[20,50], pain:[0,10], gcs:[3,15]};
export const checklist = ['Chest pain with cardiac history','Unable to speak'];
export function assess(input, previous) {
  const v = input.vitals;
  check(v && typeof v === 'object' && Object.keys(v).every(k => k in limits), 'Invalid vitals');
  for (const [key,[min,max]] of Object.entries(limits)) {
    check(Number.isFinite(v[key]) && v[key]>=min && v[key]<=max && (key==='temperature' || Number.isInteger(v[key])), 'Invalid '+key);
  }
  check(v.systolic>=v.diastolic,'Systolic BP below diastolic BP');
  check(Array.isArray(input.flags) && new Set(input.flags).size===input.flags.length && input.flags.every(f=>checklist.includes(f)), 'Invalid checklist');
  for (const k of ['lifesaving','highRisk']) check(typeof input[k]==='boolean','Answer '+k);
  integer(input.resources,0,2,'expected resource categories (2 means two or more)');
  const flags=[...input.flags];
  if(v.spo2<90) flags.push('SpO2 below 90%');
  if(v.systolic<90) flags.push('Systolic BP below 90 mmHg');
  if(previous && v.gcs<previous.gcs) flags.push('Falling GCS');
  const suggested=input.lifesaving?1:input.highRisk || flags.length?2:5-input.resources;
  return {suggested, flags, score:flags.length};
}
const minute=60000;
// Simulation reassessment intervals, not ESI treatment targets.
const intervals=[0,2,10,30,60,120];
export class Engine extends EventEmitter {
  constructor(store, now=Date.now) { super(); this.db=store; this.now=now; }
  async log(id,actor,kind,reason,data={}){await this.db.run('INSERT INTO acuity_events(visit_id,actor,at_ms,kind,reason,payload) VALUES(?,?,?,?,?,?)',id,String(actor),this.now(),kind,reason,JSON.stringify(data))}
  async register(input,actor){
    const identifier=label(input.identifier,64,'patient identifier').toUpperCase();
    check(/^[A-Z0-9][A-Z0-9_-]*$/.test(identifier),'Invalid patient identifier');
    integer(input.age,0,125,'age');check(['WALK_IN','AMBULANCE'].includes(input.mode),'Invalid arrival mode');
    const complaint=label(input.complaint,500,'complaint');
    return this.db.tx(async ()=>{
      await this.db.run('INSERT INTO patients(identifier) VALUES(?) ON DUPLICATE KEY UPDATE identifier=VALUES(identifier)',identifier);
      const patient=await this.db.one('SELECT id FROM patients WHERE identifier=?',identifier);
      const open=await this.db.one("SELECT id FROM visits WHERE patient_id=? AND status!='CLOSED'",patient.id);
      check(!open || input.confirmDuplicate===true,'Patient already has an open visit. Confirm duplicate registration to continue.',409);
      const id=(await this.db.run("INSERT INTO visits(patient_id,zone_id,nurse_id,age,complaint,mode,arrived,status) VALUES(?,?,?,?,?,?,?,'UNTRIAGED')",patient.id,actor.zone,actor.id,input.age,complaint,input.mode,this.now())).lastInsertRowid;
      await this.log(id,actor.id,'Arrival',open?'Duplicate warning confirmed':'Arrival registered');return {id};
    })
  }
  async visit(id,actor,lock=false){const v=await this.db.one('SELECT * FROM visits WHERE id=? AND zone_id=?'+(lock?' FOR UPDATE':''),id,actor.zone);check(v,'Visit not found',404);return v}
  async change(id,input,actor,action){
    const result=await this.db.tx(async ()=>{
      const visit=await this.visit(id,actor,true);
      check(visit.status!=='CLOSED' && visit.version===input.version,'Visit changed or closed. Refresh before retrying.',409);
      if(action==='observe'){
        const prior=await this.db.one('SELECT payload FROM vitals WHERE visit_id=? ORDER BY id DESC LIMIT 1',id);
        const a=assess(input,prior && JSON.parse(prior.payload));
        const observation=(await this.db.run('INSERT INTO vitals(visit_id,recorded,payload) VALUES(?,?,?)',id,this.now(),JSON.stringify(input.vitals))).lastInsertRowid;
        await this.db.run('INSERT INTO triage_assessments(visit_id,observation,suggested,evidence) VALUES(?,?,?,?)',id,observation,a.suggested,JSON.stringify({...input,...a}));
        await this.db.run('UPDATE visits SET score=?,version=version+1 WHERE id=?',a.score,id);
        await this.log(id,actor.id,'Proposal','Structured assessment',a);
        if(a.flags.length){
          await this.db.run("INSERT INTO alerts(visit_id,reason,recipient,due) VALUES(?,?,'TRIAGE_NURSE',?)",id,a.flags.join('; '),this.now()+2*minute);
          await this.log(id,actor.id,'AlertRaised',a.flags.join('; '));
        }
        return a;
      }
      if(action==='close'){
        await this.db.run("UPDATE visits SET status='CLOSED',due=NULL,overdue=0,version=version+1 WHERE id=?",id);
        await this.log(id,actor.id,'VisitClosed',label(input.reason,500,'reason'));return {};
      }
      check(action==='confirm','Unknown action');
      const proposal=await this.db.one('SELECT * FROM triage_assessments WHERE visit_id=? ORDER BY id DESC LIMIT 1',id);
      const last=await this.db.one("SELECT payload FROM acuity_events WHERE visit_id=? AND kind='Confirmation' ORDER BY id DESC LIMIT 1",id);
      check(proposal && (!last || JSON.parse(last.payload).assessment!==proposal.id),'New assessment required',409);
      const level=integer(input.level,1,5,'acuity');
      const override=level!==proposal.suggested;
      const reason=override?label(input.reason,500,'override reason'):label(input.reason || 'Nurse confirmed assessment',500,'reason');
      await this.db.run("UPDATE visits SET level=?,due=?,overdue=0,status='WAITING',version=version+1 WHERE id=?",level,this.now()+intervals[level]*minute,id);
      const data={assessment:proposal.id,previous:visit.level,level};
      await this.log(id,actor.id,'Confirmation',reason,data);
      await this.log(id,actor.id,visit.level?'Reassessment':'Triage',reason,data);
      if(override)await this.log(id,actor.id,'Override',reason,data);
      if(visit.level!==level){await this.log(id,actor.id,'AcuityChanged',reason,data);return {event:{visitId:id,zone:visit.zone_id,...data}}}
      return {};
    });
    if(result.event)this.emit('AcuityChanged',result.event);
    return result;
  }
  getPriorityQueue(zone){return this.db.all("SELECT id,level,status,zone_id,arrived,score,overdue FROM visits WHERE zone_id=? AND status!='CLOSED' ORDER BY level IS NULL,level,score DESC,arrived,id",zone)}
  async tick(){return this.db.tx(async ()=>{
    for(const v of await this.db.all('SELECT id FROM visits WHERE overdue=0 AND due<=? FOR UPDATE',this.now())){
      await this.db.run('UPDATE visits SET overdue=1 WHERE id=?',v.id);await this.log(v.id,'scheduler','ReassessmentDue','Wait threshold crossed');
    }
    for(const a of await this.db.all('SELECT * FROM alerts WHERE acknowledged IS NULL AND due<=? FOR UPDATE',this.now())){
      const charge=a.recipient==='TRIAGE_NURSE';
      await this.db.run('UPDATE alerts SET recipient=?,due=? WHERE id=?',charge?'CHARGE_NURSE':'DOCTOR',charge?a.due+2*minute:null,a.id);
      await this.log(a.visit_id,'scheduler','AlertEscalated','Unacknowledged alert',{alert:a.id,to:charge?'CHARGE_NURSE':'DOCTOR'});
    }
  })}
  async nextDeadline(){return (await this.db.one('SELECT MIN(due) AS deadline FROM (SELECT due FROM visits WHERE overdue=0 UNION ALL SELECT due FROM alerts WHERE acknowledged IS NULL) AS deadlines')).deadline}
  inbox(actor,lock=false){return this.db.all("SELECT a.* FROM alerts a JOIN visits v ON v.id=a.visit_id WHERE v.zone_id=? AND a.recipient=? AND (a.recipient!='TRIAGE_NURSE' OR v.nurse_id=?) AND a.acknowledged IS NULL ORDER BY a.id"+(lock?" FOR UPDATE":""),actor.zone,actor.role,actor.id)}
  async ack(id,actor,reason){return this.db.tx(async ()=>{
    const a=(await this.inbox(actor,true)).find(a=>a.id===id);check(a,'No pending alert assigned to you',409);
    await this.db.run('UPDATE alerts SET acknowledged=?,due=NULL WHERE id=?',this.now(),id);
    await this.log(a.visit_id,actor.id,'AlertAcknowledged',label(reason,500,'acknowledgement reason'),{alert:id});return {};
  })}
  async detail(id,actor){const visit=await this.visit(id,actor);return {visit,observations:(await this.db.all('SELECT recorded,payload FROM vitals WHERE visit_id=? ORDER BY id',id)).map(r=>({...JSON.parse(r.payload),recorded:r.recorded})),proposal:await this.db.one('SELECT id,suggested FROM triage_assessments WHERE visit_id=? ORDER BY id DESC LIMIT 1',id),audit:await this.db.all('SELECT * FROM acuity_events WHERE visit_id=? ORDER BY id',id)}}
}

