import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import '../css/styles.css';

const metrics={pulse:'Pulse (bpm)',systolic:'Systolic BP (mmHg)',diastolic:'Diastolic BP (mmHg)',spo2:'SpO₂ (%)',respiratory:'Respirations/min',temperature:'Temperature (°C)',pain:'Pain (0–10)',gcs:'GCS (3–15)'};
async function request(path,data){
  const response=await fetch(path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if(!response.ok)throw Object.assign(Error(result.error),{status:response.status});
  return result;
}
function submit(action,onError){
  return async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    try{await action(Object.fromEntries(new FormData(form)),form)}catch(error){onError(error.message)}
  };
}
function Trend({readings}){
  const [metric,select]=useState('pulse');
  const rows=readings.slice(-20),values=rows.map(r=>r[metric]),min=Math.min(...values),max=Math.max(...values);
  const first=rows[0]?.recorded,last=rows.at(-1)?.recorded;
  const points=rows.map(r=>[15+560*(r.recorded-first)/(last-first || 1),95-75*(r[metric]-min)/(max-min || 1)]);
  return <section><h3>Vitals trend</h3><select aria-label="Measurement" value={metric} onChange={e=>select(e.target.value)}>{Object.entries(metrics).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
    {rows.length?<><svg viewBox="0 0 600 110" role="img" aria-label={metrics[metric]+' trend'}><polyline points={points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#125d54"/>{points.map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r="3"/><text x={x} y={y-7} fontSize="10">{values[i]}</text></g>)}</svg>{new Date(first).toLocaleTimeString()} – {new Date(last).toLocaleTimeString()}</>:<p>No readings yet.</p>}</section>;
}
function Assessment({detail,post,reload,message}){
  // Keep the version the nurse actually started editing, including across live updates.
  const [version,setVersion]=useState(detail.visit.version);
  async function save(action,body){
    await post('/Encounter/'+detail.visit.id+'/'+action,{...body,version});
    const latest=await reload(detail.visit.id);setVersion(latest.visit.version);
  }
  return <><form onSubmit={submit(async(d,f)=>{
    const vitals=Object.fromEntries(Object.keys(metrics).map(k=>[k,Number(d[k])]));
    const flags=['Chest pain with cardiac history','Unable to speak'].filter(k=>d[k]);
    await save('Observation',{vitals,flags,resources:Number(d.resources),highRisk:!!d.highRisk,lifesaving:!!d.lifesaving});
    f.reset();message('Observation saved; nurse confirmation required.');
  },message)}><h3>Structured assessment</h3>{Object.entries(metrics).map(([name,label])=><label key={name}>{label}<input type="number" name={name} step={name==='temperature'?0.1:1} required/></label>)}
  {Object.entries({'Chest pain with cardiac history':'Chest pain with cardiac history','Unable to speak':'Unable to speak',highRisk:'High-risk presentation',lifesaving:'Immediate lifesaving intervention needed'}).map(([name,label])=><label key={name}><input type="checkbox" name={name}/>{label}</label>)}
  <label>Expected resource categories<select required name="resources" defaultValue=""><option value="">Select</option><option>0</option><option>1</option><option value="2">2 or more</option></select></label><button>Record and suggest level</button></form>
  {detail.proposal&&<form onSubmit={submit(async(d,f)=>{await save('confirm',{level:Number(d.level),reason:d.reason});f.reset();message('Assessment confirmed.')},message)}><strong>Suggested level: {detail.proposal.suggested}</strong><label>Confirmed level<input name="level" type="number" min="1" max="5" required/></label><label>Override reason<input name="reason" maxLength="500"/></label><button>Confirm assessment</button></form>}
  {version!==detail.visit.version&&<button onClick={()=>setVersion(detail.visit.version)}>Use latest visit after reviewing changes</button>}</>;
}
function App(){
  const [desk,setDesk]=useState(null),[detail,setDetail]=useState(null),[notice,message]=useState('');
  const selected=useRef(null);
  const api=request;
  const userId=desk?.actor.id;
  function signedOut(){selected.current=null;setDetail(null);setDesk(null)}
  useEffect(()=>{request('/queue').then(setDesk).catch(e=>{if(e.status!==401)message(e.message)})},[]);
  async function open(id){selected.current=id;const d=await api('/Encounter/'+id);if(selected.current===id)setDetail(d);return d}
  useEffect(()=>{
    if(!userId)return;
    const controller=new AbortController();
    let timer;
    async function listen(){
      try{
        const response=await fetch('/events',{signal:controller.signal});
        if(response.status===401){signedOut();return}
        if(!response.ok)throw Error('Connection failed');
        const reader=response.body.getReader();
        while(!(await reader.read()).done){
          const next=await request('/queue');if(controller.signal.aborted)return;setDesk(next);
          if(selected.current)await open(selected.current);
        }
      }catch(error){if(controller.signal.aborted)return;if(error.status===401){signedOut();return}}
      message('Disconnected. Unsaved form input is retained.');timer=setTimeout(listen,3000);
    }
    listen();return ()=>{controller.abort();clearTimeout(timer)};
  },[userId]);
  const nurse=desk?.actor.role==='TRIAGE_NURSE';
  function queue(rows){return rows.length?rows.map(v=><button key={v.id} onClick={()=>open(v.id).catch(e=>message(e.message))}>Visit {v.id} · {v.level?'Level '+v.level:'Awaiting triage'}</button>):'None'}
  return <><h1>ED triage desk</h1><p>Simulation only · Use synthetic patients. A clinician makes the medical decision.</p><p role="status" id="message">{notice}</p>
  {!desk?<form onSubmit={submit(async credentials=>{await request('/auth/login',credentials);setDesk(await request('/queue'));message('')},message)}>
    <h2>Staff sign in</h2>
    <label>Email<input type="email" name="email" autoComplete="username" required/></label>
    <label>Password<input type="password" name="password" autoComplete="current-password" required/></label>
    <button>Sign in</button></form>:
  <main><h2>{{TRIAGE_NURSE:'Triage nurse desk',CHARGE_NURSE:'Charge nurse desk',DOCTOR:'Duty doctor desk'}[desk.actor.role]}</h2>
  <p>Zone {desk.actor.zone} <button onClick={async()=>{try{await request('/auth/logout',{});signedOut();message('')}catch(e){message(e.message)}}}>Sign out</button></p><section><h2>Priority queue</h2>{queue(desk.queue)}<h2>Reassessment due</h2>{queue(desk.queue.filter(v=>v.overdue))}<h2>{{TRIAGE_NURSE:'Assigned alerts',CHARGE_NURSE:'Escalated nurse alerts',DOCTOR:'Doctor escalation inbox'}[desk.actor.role]}</h2>{desk.alerts.length?desk.alerts.map(a=><button key={a.id} onClick={async()=>{const reason=prompt('Acknowledgement reason');if(reason)try{await api('/alerts/'+a.id+'/ack',{reason});setDesk(await api('/queue'))}catch(e){message(e.message)}}}>Acknowledge · Visit {a.visit_id} · {a.reason}</button>):'None'}</section>
  {nurse&&<form onSubmit={submit(async(d,f)=>{d.age=Number(d.age);let result;try{result=await api('/Encounter',d)}catch(e){if(e.status!==409||!confirm(e.message))throw e;result=await api('/Encounter',{...d,confirmDuplicate:true})}f.reset();setDesk(await api('/queue'));await open(result.id)},message)}>
  <h2>Register arrival</h2><label>Patient ID<input name="identifier" maxLength="64" required/></label><label>Age<input type="number" min="0" max="125" name="age" required/></label><label>Chief complaint<input name="complaint" maxLength="500" required/></label><label>Arrival mode<select name="mode"><option>WALK_IN</option><option>AMBULANCE</option></select></label><button>Register</button></form>}
  {detail&&<section><h2>Visit {detail.visit.id} · {detail.visit.complaint} · Age {detail.visit.age}</h2>{nurse&&<Assessment key={detail.visit.id} detail={detail} reload={open} post={api} message={message}/>}<Trend readings={detail.observations}/><h3>Audit trail</h3><ol>{detail.audit.map(a=><li key={a.id}>{new Date(a.at_ms).toLocaleString()} · {a.actor} · {a.kind} · {a.reason} · {a.payload}</li>)}</ol></section>}</main>}</>;
}
createRoot(document.getElementById('root')).render(<App/>);
