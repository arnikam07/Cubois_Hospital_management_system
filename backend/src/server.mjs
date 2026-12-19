import bcrypt from 'bcryptjs';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Engine,check} from './engine.mjs';
import {localDatabase} from './mysql.mjs';
import {HospitalEngine} from './hospital-engine.mjs';
import {clinicalRoles, registrationOptions, registerUser} from './registration.mjs';
const db=localDatabase();
const nativeSchema=await db.one("SELECT 1 AS present FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='visits' AND column_name='current_acuity'");
const engine=nativeSchema?new HospitalEngine(db):new Engine(db);
const clients=new Set(), sessions=new Map();
const staffQuery = "SELECT u.id,u.role,s.zone_id AS zone FROM users u JOIN staff s ON s.user_id=u.id JOIN zones z ON z.id=s.zone_id WHERE u.is_active=1 AND z.is_active=1 AND u.role IN ('TRIAGE_NURSE','CHARGE_NURSE','DOCTOR')";
const lifetime = 8*60*60*1000;
const dummyHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
setInterval(()=>{for(const [id,session] of sessions)if(session.expires<=Date.now())sessions.delete(id)},60000).unref();
async function readBody(req){
  check(req.headers['content-type']?.split(';')[0]==='application/json','Expected JSON',415);
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;check(size<=16384,'Request too large',413);chunks.push(chunk)}
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{check(false,'Invalid JSON')}
  check(data && typeof data==='object' && !Array.isArray(data),'Expected an object');
  return data;
}
let timer;
async function refresh(){
  clearTimeout(timer);await engine.tick();
  for(const client of clients)client.write('data: refresh\n\n');
  const due=await engine.nextDeadline();
  clearTimeout(timer);
  if(due!=null)timer=setTimeout(refreshSafely,Math.max(1,due-Date.now()));
}
function refreshSafely(){
  refresh().catch(error=>{console.error('Scheduler:',error.code);timer=setTimeout(refreshSafely,5000)});
}
await refresh();
const frontend = new URL('../../frontend/dist/', import.meta.url);
const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css'};
http.createServer(async(req,res)=>{
  function json(data,status=200){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
  try{
    const path=req.url;
    if(path==='/auth/signup-options' && req.method==='GET')return json(await registrationOptions(db.all,clinicalRoles));
    if(path==='/auth/signup' && req.method==='POST'){
      const data=await readBody(req);
      return json(await db.tx(()=>registerUser(db.all,data,clinicalRoles,password=>bcrypt.hash(password,12))),201);
    }
    if(req.method==='GET' && (path==='/' || /^\/assets\/[\w.-]+\.(js|css)$/.test(path))){
      const asset=path==='/'?'index.html':path.slice(1);
      res.setHeader('Content-Type',types[asset.split('.').pop()]);
      try{return res.end(readFileSync(new URL(asset,frontend)))}catch{check(false,'Frontend asset missing. Run npm run build.',404)}
    }
    const cookie=req.headers.cookie?.match(/(?:^|; *)ed_session=([a-f0-9]{48})(?:;|$)/)?.[1];
    if(path==='/auth/login' && req.method==='POST'){
      const {email,password}=await readBody(req);
      check(typeof email==='string' && email.trim().length<=255 && typeof password==='string' && password.length>0 && Buffer.byteLength(password)<=72,'Invalid email or password',401);
      const user=await db.one(staffQuery.replace('SELECT u.id','SELECT u.password_hash,u.id')+' AND u.email=?',email.trim());
      const valid=await bcrypt.compare(password,user?.password_hash || dummyHash);
      check(user && valid,'Invalid email or password',401);
      sessions.delete(cookie);
      const id=randomBytes(24).toString('hex');
      sessions.set(id,{userId:user.id,expires:Date.now()+lifetime});
      res.setHeader('Set-Cookie','ed_session='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+lifetime/1000);
      return json({ok:true});
    }
    if(path==='/auth/logout' && req.method==='POST'){
      await readBody(req);sessions.delete(cookie);
      res.setHeader('Set-Cookie','ed_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return json({ok:true});
    }
    const session=sessions.get(cookie);
    check(session && session.expires>Date.now(),'Please sign in',401);
    const actor=await db.one(staffQuery+' AND u.id=?',session.userId);
    check(actor,'Please sign in',401);
    if(req.method==='GET'){
      if(path==='/events'){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
        res.write('data: ready\n\n');clients.add(res);res.on('close',()=>clients.delete(res));return;
      }
      if(path==='/queue')return json({actor,queue:await engine.getPriorityQueue(actor.zone),alerts:await engine.inbox(actor)});
      const match=path.match(/^\/Encounter\/(\d+)$/);
      check(match,'Not found',404);return json(await engine.detail(Number(match[1]),actor));
    }
    check(req.method==='POST','Method not allowed',405);
    const data=await readBody(req);
    let result;
    const ack=path.match(/^\/alerts\/(\d+)\/ack$/);
    if(ack)result=await engine.ack(Number(ack[1]),actor,data.reason);
    else{
      check(actor.role==='TRIAGE_NURSE','Triage nurse required',403);
      if(path==='/Encounter')result=await engine.register(data,actor);
      else{
        const m=path.match(/^\/Encounter\/(\d+)\/(Observation|confirm|close)$/);
        check(m,'Not found',404);
        result=await engine.change(Number(m[1]),data,actor,m[2]==='Observation'?'observe':m[2]);
      }
    }
    refreshSafely();json(result);
  }catch(e){if(!e.status)console.error(e);json({error:e.status?e.message:'Internal error'},e.status || 500)}
}).listen(Number(process.env.PORT || 3000),'127.0.0.1',()=>console.log('Triage demo: http://127.0.0.1:'+(process.env.PORT || 3000)));
