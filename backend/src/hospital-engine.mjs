import {EventEmitter} from 'node:events';
import {assess,check} from './engine.mjs';

const waiting="v.closed_at IS NULL AND v.status IN ('ARRIVED','TRIAGED','WAITING')";
const intervals=[0,2,10,30,60,120];
const roles=['TRIAGE_NURSE','CHARGE_NURSE','DOCTOR'];
const fields='pulse,systolic_bp AS systolic,diastolic_bp AS diastolic,spo2,respiratory_rate AS respiratory,temperature_c+0e0 AS temperature,pain_score AS pain,gcs';
const epoch=column=>'UNIX_TIMESTAMP('+column+')*1000';
function reason(value,max=500){
  check(typeof value==='string' && value.trim().length>0 && value.trim().length<=max,'Enter a valid reason or description');
  return value.trim();
}
// Read the live hospital model directly; UI field names are aliases, not database columns.
export class HospitalEngine extends EventEmitter {
  constructor(db){super();this.db=db}
  activity(id,actor,kind,text,data={}){
    return this.db.run('INSERT INTO triage_activity(visit_id,actor,at_ms,kind,reason,payload) VALUES(?,?,?,?,?,?)',id,String(actor),Date.now(),kind,text,JSON.stringify(data));
  }
  latest(id,kind){
    return this.db.one('SELECT id,actor,payload FROM triage_activity WHERE visit_id=? AND kind=? ORDER BY id DESC LIMIT 1',id,kind);
  }
  async register(input,actor){
    const id=Number(input.identifier);
    check(Number.isSafeInteger(id)&&id>0,'Use an existing numeric patient ID');
    check(Number.isInteger(input.age)&&input.age>=0&&input.age<=125,'Invalid age');
    check(['WALK_IN','AMBULANCE'].includes(input.mode),'Invalid arrival mode');
    const complaint=reason(input.complaint,255);
    return this.db.tx(async()=>{
      const patient=await this.db.one('SELECT TIMESTAMPDIFF(YEAR,date_of_birth,CURDATE()) AS age FROM patients WHERE id=? FOR UPDATE',id);
      check(patient,'Patient ID not found in the patient registry',404);
      check(patient.age===input.age,'Age does not match the registered date of birth');
      const open=await this.db.one("SELECT id FROM visits WHERE patient_id=? AND closed_at IS NULL AND status NOT IN ('DISCHARGED','TRANSFERRED','LEFT_WITHOUT_BEING_SEEN') LIMIT 1",id);
      check(!open||input.confirmDuplicate===true,'Patient already has an open visit. Confirm duplicate registration to continue.',409);
      const visit=await this.db.run("INSERT INTO visits(patient_id,zone_id,arrival_mode,chief_complaint,arrived_at,status) VALUES(?,?,?,?,NOW(),'ARRIVED')",id,actor.zone,input.mode,complaint);
      await this.activity(visit.lastInsertRowid,actor.id,'Arrival',open?'Duplicate warning confirmed':'Arrival registered');
      return {id:visit.lastInsertRowid};
    });
  }
  async visit(id,actor,lock=false){
    const visit=await this.db.one('SELECT v.id,v.zone_id,v.status,v.closed_at,v.current_acuity AS level,v.chief_complaint AS complaint,TIMESTAMPDIFF(YEAR,p.date_of_birth,v.arrived_at) AS age FROM visits v JOIN patients p ON p.id=v.patient_id WHERE v.id=? AND v.zone_id=?'+(lock?' FOR UPDATE':''),id,actor.zone);
    check(visit,'Visit not found',404);
    visit.version=(await this.db.one("SELECT COALESCE(MAX(id),0) AS version FROM triage_activity WHERE visit_id=? AND kind IN ('Arrival','Proposal','Confirmation','VisitClosed')",id)).version;
    return visit;
  }
  async change(id,input,actor,action){
    const result=await this.db.tx(async()=>{
      const v=await this.visit(id,actor,true);
      check(!v.closed_at && ['ARRIVED','TRIAGED','WAITING'].includes(v.status)&&v.version===input.version,'Visit changed or closed. Refresh before retrying.',409);
      if(action==='observe'){
        const previous=await this.db.one('SELECT gcs FROM vitals WHERE visit_id=? ORDER BY recorded_at DESC,id DESC LIMIT 1',id);
        const a=assess(input,previous),r=input.vitals;
        await this.db.run('INSERT INTO vitals(visit_id,recorded_at,source,pulse,systolic_bp,diastolic_bp,spo2,respiratory_rate,temperature_c,pain_score,gcs) VALUES(?,NOW(),?,?,?,?,?,?,?,?,?)',id,v.level?'REASSESSMENT':'TRIAGE',r.pulse,r.systolic,r.diastolic,r.spo2,r.respiratory,r.temperature,r.pain,r.gcs);
        await this.db.run("INSERT INTO acuity_events(visit_id,from_acuity,to_acuity,proposed_by,reason,status,created_at) VALUES(?,?,?,'SYSTEM',?,'PROPOSED',NOW())",id,v.level??a.suggested,a.suggested,a.flags.join('; ')||'Structured assessment');
        await this.activity(id,actor.id,'Proposal','Structured assessment',{...a,checklist:input.flags,previous:v.level});
        for(const flag of a.flags){
          const alert=await this.db.run("INSERT INTO alerts(visit_id,rule_code,severity,escalation_level,created_at) VALUES(?,?,'CRITICAL',0,NOW())",id,flag);
          await this.activity(id,actor.id,'AlertRaised',flag,{alert:alert.lastInsertRowid});
        }
        return a;
      }
      if(action==='close'){
        await this.activity(id,actor.id,'VisitClosed',reason(input.reason));
        await this.db.run('UPDATE visits SET closed_at=NOW() WHERE id=?',id);
        return {};
      }
      check(action==='confirm','Unknown action');
      const proposal=await this.latest(id,'Proposal');
      check(proposal&&proposal.id===v.version,'New assessment required',409);
      const a=JSON.parse(proposal.payload),level=input.level;
      check(Number.isInteger(level)&&level>=1&&level<=5,'Invalid acuity');
      const override=level!==a.suggested;
      const text=reason(override?input.reason:input.reason||'Nurse confirmed assessment');
      await this.db.run('INSERT INTO triage_assessments(visit_id,triaged_by_user_id,suggested_acuity,assigned_acuity,discriminators,override_reason,assessed_at) VALUES(?,?,?,?,?,?,NOW())',id,actor.id,a.suggested,level,JSON.stringify(a.checklist),override?text:null);
      await this.db.run("INSERT INTO acuity_events(visit_id,from_acuity,to_acuity,proposed_by,reason,status,decided_by_user_id,created_at,decided_at) VALUES(?,?,?,'NURSE',?,'CONFIRMED',?,NOW(),NOW())",id,v.level??a.suggested,level,text,actor.id);
      await this.db.run("UPDATE visits SET current_acuity=?,status='WAITING' WHERE id=?",level,id);
      await this.db.run("UPDATE reassessment_tasks SET status='DONE',completed_at=NOW(),completed_by_user_id=? WHERE visit_id=? AND status IN ('PENDING','OVERDUE')",actor.id,id);
      await this.db.run("INSERT INTO reassessment_tasks(visit_id,due_at,status) VALUES(?,TIMESTAMPADD(MINUTE,?,NOW()),'PENDING')",id,intervals[level]);
      const event={visitId:id,zone:v.zone_id,previous:v.level,level,assessment:proposal.id};
      await this.activity(id,actor.id,'Confirmation',text,event);
      await this.activity(id,actor.id,v.level?'Reassessment':'Triage',text,event);
      if(override)await this.activity(id,actor.id,'Override',text,event);
      if(v.level!==level){await this.activity(id,actor.id,'AcuityChanged',text,event);return {event}}
      return {};
    });
    if(result.event)this.emit('AcuityChanged',result.event);
    return result;
  }
  async getPriorityQueue(zone){
    const rows=await this.db.all("SELECT v.id,v.current_acuity AS level,v.status,v.zone_id,"+epoch('v.arrived_at')+" AS arrived,EXISTS(SELECT 1 FROM reassessment_tasks t WHERE t.visit_id=v.id AND t.status='OVERDUE') AS overdue,(SELECT payload FROM triage_activity a WHERE a.visit_id=v.id AND a.kind='Proposal' ORDER BY id DESC LIMIT 1) AS proposal FROM visits v WHERE v.zone_id=? AND "+waiting,zone);
    return rows.map(({proposal,...v})=>({...v,score:proposal?JSON.parse(proposal).score:0})).sort((a,b)=>(a.level??6)-(b.level??6)||b.score-a.score||a.arrived-b.arrived||a.id-b.id);
  }
  async tick(){
    await this.db.tx(async()=>{
      const tasks=await this.db.all("SELECT t.id,t.visit_id FROM reassessment_tasks t JOIN visits v ON t.visit_id=v.id WHERE t.status='PENDING' AND t.due_at<=NOW() AND "+waiting+" FOR UPDATE");
      for(const t of tasks){
        await this.db.run("UPDATE reassessment_tasks SET status='OVERDUE' WHERE id=?",t.id);
        await this.activity(t.visit_id,'scheduler','ReassessmentDue','Wait threshold crossed');
      }
      const alerts=await this.db.all('SELECT id,visit_id,escalation_level FROM alerts WHERE acknowledged_at IS NULL AND escalation_level IN (0,1) AND TIMESTAMPDIFF(SECOND,created_at,NOW())>=120*(escalation_level+1) FOR UPDATE');
      for(const a of alerts){
        await this.db.run('UPDATE alerts SET escalation_level=escalation_level+1 WHERE id=?',a.id);
        await this.activity(a.visit_id,'scheduler','AlertEscalated','Unacknowledged alert',{alert:a.id,to:roles[a.escalation_level+1]});
      }
    });
  }
  async nextDeadline(){
    const row=await this.db.one("SELECT MIN(deadline) AS deadline FROM (SELECT "+epoch('t.due_at')+" AS deadline FROM reassessment_tasks t JOIN visits v ON t.visit_id=v.id WHERE t.status='PENDING' AND "+waiting+" UNION ALL SELECT "+epoch('created_at')+"+120000*(escalation_level+1) FROM alerts WHERE acknowledged_at IS NULL AND escalation_level IN (0,1)) deadlines");
    return row.deadline;
  }
  inbox(actor){
    return this.db.all("SELECT a.id,a.visit_id,a.rule_code AS reason FROM alerts a JOIN visits v ON v.id=a.visit_id WHERE v.zone_id=? AND a.escalation_level=? AND a.acknowledged_at IS NULL AND (a.escalation_level<>0 OR COALESCE((SELECT actor FROM triage_activity WHERE visit_id=v.id AND kind='Arrival' ORDER BY id LIMIT 1),(SELECT triaged_by_user_id FROM triage_assessments WHERE visit_id=v.id ORDER BY id DESC LIMIT 1),(SELECT actor FROM triage_activity WHERE visit_id=v.id AND kind='Proposal' ORDER BY id DESC LIMIT 1))=?) ORDER BY a.id",actor.zone,roles.indexOf(actor.role),actor.id);
  }
  async ack(id,actor,text){
    return this.db.tx(async()=>{
      await this.db.one('SELECT id FROM alerts WHERE id=? FOR UPDATE',id);
      const a=(await this.inbox(actor)).find(a=>a.id===id);
      check(a,'No pending alert assigned to you',409);
      await this.activity(a.visit_id,actor.id,'AlertAcknowledged',reason(text),{alert:id});
      await this.db.run('UPDATE alerts SET acknowledged_at=NOW(),acknowledged_by_user_id=? WHERE id=?',actor.id,id);
      return {};
    });
  }
  async detail(id,actor){
    const visit=await this.visit(id,actor),p=await this.latest(id,'Proposal');
    const observations=await this.db.all('SELECT '+epoch('recorded_at')+' AS recorded,'+fields+' FROM vitals WHERE visit_id=? ORDER BY recorded_at,id',id);
    return {visit,observations,proposal:p&&{id:p.id,suggested:JSON.parse(p.payload).suggested},audit:await this.db.all('SELECT * FROM triage_activity WHERE visit_id=? ORDER BY id',id)};
  }
}
