const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dstr=d=>d.toLocaleDateString('en-CA'),today=()=>dstr(new Date()),ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return dstr(d)};
const isOff=d=>d.getDay()==cfg.off;const money=n=>'Rs '+Math.round(n||0).toLocaleString();const nextOpen=()=>{const d=new Date();if(isOff(d))d.setDate(d.getDate()+1);return dstr(d)};
let db=null,role=null,tab='',P=[],cfg={name:'Clinic',doctor:'',hours:'',phone:'',services:[{n:'Consultation',p:1500}]},per='today',msg='',loginRole='reception',loginErr='';
const TABS={reception:[['book','Book'],['queue','Queue'],['schedule','Month'],['pharma','Pharma']],doctor:[['queue','Live'],['schedule','Month'],['pharma','Pharma'],['stats','Stats']],owner:[['stats','Dashboard'],['book','Book'],['queue','Queue'],['schedule','Month'],['pharma','Pharma'],['patients','Patients'],['audit','Audit'],['settings','Settings']]};
const first=()=>TABS[role][0][0];
let cid=null,unsubs=[],auth='login',aerr='',av='',rc=null,prm=false,pinMsg='',B=[],det=null,seen=new Set(),alertInit=false;
const D={doc:p=>db.doc('clinics/'+cid+'/'+p),collection:p=>db.collection('clinics/'+cid+'/'+p)};
const defCfg=(name,o={})=>({name,doctor:'',hours:'',phone:'',open:'15:00',close:'21:00',off:0,services:[{n:'Consultation',p:1500}],...o});
const aer=m=>{aerr=m;const e=$('#aer');if(e)e.textContent=m};
function setAuth(m){const e=$('#an');av=e?e.value:av;auth=m;aerr='';render()}
function authScreen(){
  const lg=auth=='login',sg=auth=='signup',fg=auth=='forgot',pin=(id,d)=>`<input id="${id}" type="password" inputmode="numeric" maxlength="8" placeholder="4–8 digits" autocomplete="off">`;
  $('#app').innerHTML=`<header><b>Clinic Manager</b></header><main><div class="card">${fg?'<h3>Reset clinic password</h3><p class="mu">Enter the recovery code you saved when you registered the clinic.</p>':`<div class="tabs"><button class="s ${lg?'on':''}" onclick="setAuth('login')">Log in</button><button class="s ${sg?'on':''}" onclick="setAuth('signup')">Register new clinic</button></div>`}
  <label>Clinic name</label><input id="an" value="${esc(av)}" autocomplete="organization">
  ${sg?'<label>Doctor name (optional)</label><input id="ad2">':''}
  ${fg?'<label>Recovery code</label><input id="rcd" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters">':''}
  <label>${fg?'New clinic password':'Clinic password'}</label><input id="ap" type="password" autocomplete="${lg?'current-password':'new-password'}" ${lg?`onkeydown="if(event.key=='Enter')clinicLogin()"`:''}>
  ${lg?`<label style="display:flex;gap:8px;align-items:center;color:var(--tx);font-size:15px"><input type="checkbox" id="ak" checked style="width:auto"> Keep this clinic signed in on this device</label>`:'<label>Confirm password</label><input id="ap2" type="password" autocomplete="new-password">'}
  ${sg?`<p class="mu">Password: 10+ characters, at least 3 of lowercase / UPPERCASE / digits / symbols. PINs: 4–8 digits, all different, no 1234 / 1111 patterns. PINs are hashed on the server and can never be read back.</p><label>Owner PIN</label>${pin('s1')}<label>Doctor PIN</label>${pin('s2')}<label>Receptionist PIN</label>${pin('s3')}`:''}
  <button class="p" onclick="${lg?'clinicLogin()':sg?'clinicSignup()':'clinicForgot()'}">${lg?'Log in':sg?'Create clinic':'Reset password'}</button><div id="aer" class="err">${esc(aerr)}</div>
  ${lg?`<button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="setAuth('forgot')">Forgot password?</button>`:''}${fg?`<button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="setAuth('login')">← Back to log in</button>`:''}</div></main>`;
}
function codeScreen(){
  $('#app').innerHTML=`<header><b>Clinic Manager</b></header><main><div class="card"><h3>Save your recovery code</h3><p class="mu">If you ever forget the clinic password, this code is the only way to reset it. It is shown once and each code works one time. Keep it somewhere safe, away from the clinic computer.</p>
  <div style="font-size:26px;font-weight:800;letter-spacing:2px;text-align:center;padding:14px;border:2px dashed var(--on);border-radius:10px;user-select:all">${esc(rc.code)}</div>
  <div style="margin-top:8px"><button class="s" onclick="copyCode()">Copy</button><button class="s" onclick="saveCode()">Save as file</button></div>
  <label style="display:flex;gap:8px;align-items:center;color:var(--tx);font-size:15px;margin-top:12px"><input type="checkbox" id="rck" style="width:auto"> I have saved my recovery code</label>
  <button class="p" onclick="codeDone()">Continue</button><div id="rce" class="err"></div></div></main>`;
}
function copyCode(){try{navigator.clipboard.writeText(rc.code).then(()=>toast('Copied',1),()=>toast('Could not copy — select the code and copy it manually',1))}catch(_){toast('Could not copy — select the code and copy it manually',1)}}
function pinResetScreen(){
  $('#app').innerHTML=`<header><b>${esc(cfg.name)}</b></header><main><div class="card"><h3>Reset PINs</h3><p class="mu">Enter the clinic password, then set new PINs. Leave a PIN blank to keep it.</p><label>Clinic password</label><input id="rpw" type="password"><label>New owner PIN</label><input id="n1" inputmode="numeric"><label>New doctor PIN</label><input id="n2" inputmode="numeric"><label>New receptionist PIN</label><input id="n3" inputmode="numeric">
  <button class="p" onclick="resetPins()">Save new PINs</button><button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="prm=false;render()">← Back</button><div id="pre" class="err"></div></div></main>`;
}
function liveRender(){
  const a=document.activeElement,o={};
  document.querySelectorAll('#app input[id],#app textarea[id],#app select[id]').forEach(e=>{o[e.id]=e.type=='checkbox'?e.checked:e.value});
  const f=a&&a.id&&$('#app')&&$('#app').contains(a)?a.id:null,sel=a&&f&&a.selectionStart!=null?[a.selectionStart,a.selectionEnd]:null;
  render();
  for(const id in o){const e=document.getElementById(id);if(!e)continue;if(e.type=='checkbox')e.checked=o[id];else e.value=o[id]}
  if(f){const e=document.getElementById(f);if(e){e.focus();try{if(sel)e.setSelectionRange(sel[0],sel[1])}catch(_){}}}
  checkAlerts();
}
function render(){
  if(!db)return;
  if(rc){codeScreen();return}
  if(!cid){authScreen();return}
  if(!role){
    if(prm){pinResetScreen();return}
    $('#app').innerHTML=`<header><b>${esc(cfg.name)}</b></header><main><div class="card"><h3>Sign in</h3>
    <div class="tabs">${['reception','doctor','owner'].map(r=>`<button class="s ${loginRole==r?'on':''}" onclick="loginRole='${r}';render()">${r=='reception'?'Reception':r[0].toUpperCase()+r.slice(1)}</button>`).join('')}</div>
    <label>PIN</label><input id="pin" type="password" inputmode="numeric" placeholder="Enter PIN" onkeydown="if(event.key=='Enter')pinLogin()">
    <button class="p" onclick="pinLogin()">Enter</button><div class="err">${esc(loginErr)}</div><div class="mu">${esc(pinMsg)}</div><button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="prm=true;render()">Forgot PIN?</button><button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="leave()">Sign out of this clinic</button>
    <p class="mu">Choose your role and enter your PIN. The owner can change PINs in Settings.</p></div></main>`;return}
  if(!tab||!TABS[role].some(t=>t[0]==tab))tab=first();
  const v=det?detail():{book,queue,stats,patients,settings,schedule,pharma,audit:auditTab}[tab]();
  $('#app').innerHTML=`<header><div><b>${esc(cfg.name)}</b><div style="font-size:12px;opacity:.85">${esc([cfg.doctor,cfg.hours].filter(Boolean).join(' · '))}</div></div><button onclick="logout()">Log out (${role})</button></header><main>${role=='doctor'||role=='owner'?alertBanner():''}${v}</main>
  <nav>${TABS[role].map(t=>`<button class="${tab==t[0]?'on':''}" onclick="tab='${t[0]}';msg='';ed=null;det=null;render()">${t[1]}</button>`).join('')}</nav>`;
}
const todays=()=>P.filter(p=>p.date==today()).sort((a,b)=>a.token-b.token);
let btype='walkin',cx=null;
const bl=p=>p.svcs&&p.svcs.length?p.svcs:[{n:p.service,p:p.fee}];
const mism=p=>!!p.dsvcs&&p.status!='skipped'&&p.dsvcs.map(x=>x.n).sort().join('|')!==bl(p).map(x=>x.n).sort().join('|');
const akey=p=>p.id+'/'+bl(p).map(x=>x.n).sort().join()+'/'+p.dsvcs.map(x=>x.n).sort().join();
function beep(){try{const c=new (window.AudioContext||window.webkitAudioContext)(),o=c.createOscillator();o.connect(c.destination);o.frequency.value=880;o.start();setTimeout(()=>{o.stop();c.close()},250)}catch(_){}try{navigator.vibrate&&navigator.vibrate(200)}catch(_){}}
function toast(m,q){const e=$('#toast');if(!e)return;e.textContent=m;e.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(()=>e.style.display='none',6000);if(!q)beep()}
function checkAlerts(){
  if(!role||(role!='doctor'&&role!='owner'))return;
  const m=P.filter(p=>mism(p)&&!p.ack),fresh=m.filter(p=>!seen.has(akey(p)));
  m.forEach(p=>seen.add(akey(p)));
  if(alertInit&&fresh.length)toast('⚠ Billing mismatch: '+fresh.map(p=>p.name).join(', '));
  alertInit=true;
}
function alertBanner(){
  const m=P.filter(p=>mism(p)&&!p.ack);if(!m.length)return '';
  return `<div class="alert"><b>⚠ ${m.length} billing mismatch${m.length>1?'es':''}</b>${m.slice(0,5).map(p=>`<div style="margin-top:6px"><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b> <span class="mu">${p.date}</span><div class="mu">Billed: ${esc(bl(p).map(x=>x.n).join(', '))} (${money(p.fee)}) · Doctor: ${esc(p.dsvcs.map(x=>x.n).join(', '))}</div><button class="s" onclick="ackP('${p.id}')">Acknowledge</button></div>`).join('')}</div>`;
}
const pf=(k,id)=>k+'_'+id+'_';
function svcBox(pre,names){return cfg.services.map((x,i)=>`<label style="display:flex;gap:8px;align-items:center;color:var(--tx);font-size:15px;margin:4px 0"><input type="checkbox" id="${pre}${i}" ${names.includes(x.n)?'checked':''} style="width:auto"> ${esc(x.n)} <span class="mu">${money(x.p)}</span></label>`).join('')}
function picked(pre,p){return cfg.services.filter((x,i)=>$('#'+pre+i)&&$('#'+pre+i).checked).map(x=>{const o=(p.svcs||[]).concat(p.dsvcs||[]).find(y=>y.n==x.n);return{n:x.n,p:o?o.p:x.p}})}
const logE=(p,m)=>[...(p.log||[]),{t:Date.now(),by:role,m}].slice(-20);
function saveBill(id){audit('billing_update',id);const p=P.find(x=>x.id==id),it=picked(pf('bs',id),p);if(!it.length){toast('Select at least one service',1);return}const fee=p.waived?0:it.reduce((a,x)=>a+x.p,0);return D.doc('patients/'+id).update({svcs:it,service:it.map(x=>x.n).join(', '),fee,log:logE(p,'Billing set: '+it.map(x=>x.n).join(', ')+' = '+money(fee))})}
function saveDoc(id,k){audit('services_recorded',id);const p=P.find(x=>x.id==id),it=picked(pf(k,id),p);if(!it.length){toast('Select at least one service',1);return}return D.doc('patients/'+id).update({dsvcs:it,ack:false,log:logE(p,'Doctor recorded: '+it.map(x=>x.n).join(', '))})}
const ackP=id=>{audit('ack_mismatch',id);const p=P.find(x=>x.id==id);return D.doc('patients/'+id).update({ack:true,log:logE(p,'Mismatch acknowledged')})};
const openP=id=>{audit('view_patient',id);det=id;render()};
const brk=()=>B.filter(b=>b.date==today()&&!b.end).sort((x,y)=>y.start-x.start)[0];
async function startBreak(kind){
  if(brk())return;if(todays().find(p=>p.status=='serving')){toast('Complete the current consultation first',1);return}
  const r=$('#brs'),id='b'+Date.now().toString(36);
  await D.doc('breaks/'+id).set({date:today(),start:Date.now(),kind,reason:kind=='stop'?'Consultations stopped':(r?r.value:'Break')});
}
function endBreak(){const b=brk();if(b)return D.doc('breaks/'+b.id).update({end:Date.now()})}
const hm=t=>T12(new Date(t).toTimeString().slice(0,5));
function bnr(){const b=brk();return b?`<div class="alert" style="border-color:var(--on);background:rgba(245,158,11,.15)"><b>${b.kind=='stop'?'⛔ Doctor has stopped consultations':'☕ Doctor on break'}</b> · ${esc(b.reason)} · since ${hm(b.start)} · <b data-s="${b.start}">${mmss(Date.now()-b.start)}</b></div>`:''}
function ctl(){
  const b=brk(),tb=B.filter(x=>x.date==today()&&x.kind!='stop'),tot=tb.reduce((a,x)=>a+((x.end||Date.now())-x.start),0);
  return `<div class="card"><h3>Doctor controls</h3>${b?`<button class="p" style="margin-top:0" onclick="endBreak()">Resume consultations</button>`:`<select id="brs"><option>Break</option><option>Prayer</option><option>Lunch</option><option>Emergency</option><option>Other</option></select><div style="display:flex;gap:8px"><button class="s" onclick="startBreak('break')">Start break</button><button class="s" onclick="startBreak('stop')">Stop consultations for today</button></div>`}<div class="mu" style="margin-top:6px">Breaks today: ${tb.length} · total ${Math.round(tot/60000)} min</div></div>`;
}
function detail(){
  const p=P.find(x=>x.id==det);if(!p){det=null;return '<div class="card mu">Patient not found.</div>'}
  const due=(p.fee||0)-(p.paid||0),b=bl(p),mm=mism(p),tm=x=>x?hm(x):'—';
  return `<button class="s" onclick="det=null;render()">← Back</button>
  <div class="card"><div class="row"><h3 style="margin:0">${esc(p.name)}</h3><span class="tag ${p.status}">${p.status=='serving'?'ONGOING':p.status}</span></div>
  <div class="mu">${lab(p)} · ${p.date}${p.time?' '+T12(p.time):''} · ${p.protocol?'Protocol · ':''}${p.type=='advance'?'Advance':'Walk-in'}</div>
  <div class="mu">${p.age?esc(p.age)+'y ':''}${esc(p.gender||'')} · ${esc(p.phone)} · ${esc(p.city||'')} ${esc(p.address||'')}${p.cnic?' · CNIC '+esc(mc(p.cnic)):''}</div>${p.reason?`<div class="mu">Reason: ${esc(p.reason)}</div>`:''}</div>
  ${mm?`<div class="alert"><b>⚠ Billing mismatch</b><div>Billed: ${esc(b.map(x=>x.n).join(', '))}</div><div>Doctor recorded: ${esc(p.dsvcs.map(x=>x.n).join(', '))}</div></div>`:''}
  <div class="card"><h3>Services &amp; payment</h3>${b.map(x=>`<div class="row"><span>${esc(x.n)}</span><b>${money(x.p)}</b></div>`).join('')}
  <div class="row" style="border-top:1px solid var(--bd);margin-top:6px;padding-top:6px"><span>Fee${p.waived?' (waived)':''}</span><b>${money(p.fee)}</b></div><div class="row"><span>Paid</span><b>${money(p.paid)}</b></div><div class="row"><span>Due</span><b style="color:${due>0?'var(--er)':'var(--ok)'}">${money(Math.max(0,due))}</b></div>
  ${role!='doctor'&&due>0?`<button class="s" onclick="collect('${p.id}')">Collect ${money(due)}</button>`:''}</div>
  ${role!='doctor'?`<div class="card"><h3>Edit billed services</h3>${svcBox(pf('bs',p.id),b.map(x=>x.n))}<button class="p" onclick="saveBill('${p.id}')">Save billing</button></div>`:''}
  ${role!='reception'?`<div class="card"><h3>Services given (doctor)</h3>${svcBox(pf('dd',p.id),(p.dsvcs||b).map(x=>x.n))}<button class="p" onclick="saveDoc('${p.id}','dd')">Save services given</button>${p.dsvcs?`<div class="mu" style="margin-top:6px">Recorded: ${esc(p.dsvcs.map(x=>x.n).join(', '))}</div>`:''}${mm?`<button class="s" onclick="ackP('${p.id}')">Acknowledge mismatch</button>`:''}</div>`:''}
  <div class="card"><h3>Visit timeline</h3><div class="mu">Registered ${tm(p.at)}</div>${p.start?`<div class="mu">Last consultation started ${tm(p.start)}${p.end?' · ended '+tm(p.end):''}</div>`:''}${dur(p)?`<div>⏱ Consultation time <b>${mmss(dur(p))}</b></div>`:''}${(p.tests||[]).map(x=>`<div class="mu">Test: ${esc(x.n)}${x.e?' · '+mmss(x.e-x.s):' · in progress'}</div>`).join('')}</div>
  <div class="card"><h3>Change log</h3>${(p.log||[]).length?p.log.slice().reverse().map(l=>`<div class="mu">${tm(l.t)} · ${esc(l.by)} · ${esc(l.m)}</div>`).join(''):'<p class="mu">No changes yet.</p>'}</div>`;
}

function cfm(k,fn){if(cx==k){cx=null;fn();return}cx=k;liveRender();setTimeout(()=>{if(cx==k){cx=null;liveRender()}},4000)}
const TESTS=['ECG','Echocardiography','ETT','Angiography','Blood test','X-ray','Other'],dur=p=>p.ct!=null?p.ct:(p.start&&p.end?p.end-p.start:0);
const mmss=ms=>{const d=Math.max(0,Math.floor(ms/1000));return String(Math.floor(d/60)).padStart(2,'0')+':'+String(d%60).padStart(2,'0')};
const T12=t=>{if(!t)return'';const[h,m]=t.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h>=12?' PM':' AM')};
const grp=p=>p.protocol?'P':p.type=='advance'?'A':'W',lab=p=>grp(p)+p.token;
const slots=()=>{const a=[],[oh,om]=(cfg.open||'15:00').split(':').map(Number),[ch,cm]=(cfg.close||'21:00').split(':').map(Number);for(let m=oh*60+om;m<ch*60+cm;m+=15)a.push(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'));return a};
const advDef=()=>{const d=new Date();d.setDate(d.getDate()+1);if(isOff(d))d.setDate(d.getDate()+1);return dstr(d)};
function slotOpts(dt){const n=new Date(),nm=n.getHours()*60+n.getMinutes();return slots().map(t=>{const tk=P.some(p=>p.date==dt&&p.time==t&&p.status!='skipped'),pa=dt==today()&&(+t.slice(0,2)*60+ +t.slice(3))<nm;return `<option value="${t}" ${tk||pa?'disabled':''}>${T12(t)}${tk?' (booked)':''}</option>`}).join('')}
function book(){
  const a=btype=='advance';
  return `<div class="tabs"><button class="s ${!a?'on':''}" onclick="btype='walkin';msg='';render()">Walk-in (today)</button><button class="s ${a?'on':''}" onclick="btype='advance';msg='';render()">Advance booking</button></div>
  <div class="card"><h3>${a?'Advance booking':'Walk-in patient'}</h3>
  ${a?`<label>Visit date</label><input id="dt" type="date" min="${today()}" max="${ago(-60)}" value="${advDef()}" onchange="$('#tm').innerHTML=slotOpts(this.value)"><label>Time slot</label><select id="tm">${slotOpts(advDef())}</select>`:`<div class="mu">Token will be issued for today (${today()}).</div>`}
  <label>Full name *</label><input id="n"><div class="g"><div><label>Age (optional)</label><input id="ag" type="number" inputmode="numeric"></div><div><label>Gender (optional)</label><select id="ge"><option value="">—</option><option>Female</option><option>Male</option><option>Other</option></select></div></div><label>Phone / WhatsApp number *</label><input id="ph" type="tel" inputmode="tel">
  <label>City *</label><input id="ci"><label>Address (optional)</label><input id="ad"><label>CNIC (optional)</label><input id="cn" inputmode="numeric" placeholder="35202-1234567-1">
  <label style="display:flex;gap:8px;align-items:center;color:var(--tx);font-size:15px"><input type="checkbox" id="pr" style="width:auto"> Protocol patient (close relative / reference)</label><label>Protocol note (optional)</label><input id="prn" placeholder="e.g. relative of Dr. sahib"><label style="display:flex;gap:8px;align-items:center;color:var(--tx);font-size:15px"><input type="checkbox" id="fw" style="width:auto"> Fee waived (protocol only)</label><label>Patient type</label><select id="pt"><option>New patient</option><option>Returning patient</option></select><label>Reason for visit (optional)</label><select id="rs"><option value="">—</option><option>Routine checkup</option><option>Follow-up</option><option>Chest pain</option><option>BP concern</option><option>Referred by another doctor</option><option>Other</option></select>
  <label>Service</label><select id="sv">${cfg.services.map((s,i)=>`<option value="${i}">${esc(s.n)} — ${money(s.p)}</option>`).join('')}</select>
  <label>Amount paid now (Rs)</label><input id="pd" type="number" inputmode="numeric" value="0">
  <button class="p" onclick="addP()">${a?'Confirm advance booking':'Add walk-in &amp; give token'}</button><div id="bm" class="${msg.startsWith('Booked')?'mu':'err'}">${esc(msg)}</div></div>`;
}
async function addP(){
  const n=$('#n').value.trim(),ph=$('#ph').value.trim(),a=btype=='advance',bm=$('#bm');
  const ci=$('#ci').value.trim();if(!n||!ph||!ci){bm.textContent='Full name, phone number and city are required.';return}
  const dt=a?($('#dt').value||advDef()):today(),tm=a?$('#tm').value:'';
  if(dt<today()){bm.textContent='Date cannot be in the past.';return}
  if(isOff(new Date(dt+'T12:00'))){bm.textContent='Clinic is closed on that day. Please pick another date.';return}
  if(a&&!tm){bm.textContent='Please choose a time slot.';return}
  if(a&&P.some(p=>p.date==dt&&p.time==tm&&p.status!='skipped')){bm.textContent='That slot is already booked.';return}
  const pr=$('#pr').checked,g=pr?'P':a?'A':'W',s=cfg.services[+$('#sv').value]||{n:'Visit',p:0},fee=pr&&$('#fw').checked?0:s.p,token=P.filter(p=>p.date==dt&&grp(p)==g).reduce((m,p)=>Math.max(m,p.token||0),0)+1;
  const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  try{audit('create_patient',id);await D.doc('patients/'+id).set({type:a?'advance':'walkin',time:tm,name:n,age:$('#ag').value,gender:$('#ge').value,ptype:$('#pt').value,reason:$('#rs').value,phone:ph,city:$('#ci').value.trim(),address:$('#ad').value.trim(),cnic:$('#cn').value.trim(),service:s.n,svcs:[{n:s.n,p:s.p}],waived:pr&&$('#fw').checked,fee,paid:Math.min(+$('#pd').value||0,fee),protocol:pr,pnote:pr?$('#prn').value.trim():'',date:dt,token,status:'waiting',at:Date.now()});msg='Booked. Token '+g+token+(a?' · '+dt+' '+T12(tm):'')+' for '+n}catch(e){msg='Could not save: '+(e.message||e.code)}
  render();
}
function prow(p,doc,pay){
  const due=(p.fee||0)-(p.paid||0);
  return `<div class="${p.status=='serving'?'og':''}" style="padding:8px 0;border-top:1px solid var(--bd)"><div class="row"><div><span class="tok">${lab(p)}</span><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b></div><span class="tag ${p.status}">${p.status=='serving'?'ONGOING':p.status}</span></div>
  <div class="mu">${p.returned?'↩ Back from test · ':''}${p.time?T12(p.time)+' · ':(p.at?'Arrived '+T12(new Date(p.at).toTimeString().slice(0,5))+' · ':'')}${esc(p.service)}${p.reason?' · '+esc(p.reason):''} · ${esc(p.phone)} · ${due>0?'Due '+money(due):'Paid'}${dur(p)?' · ⏱ '+mmss(dur(p)):''}${p.protocol&&p.pnote?' · '+esc(p.pnote):''}</div>
  ${mism(p)?`<div class="err">⚠ Services differ — billed: ${esc(bl(p).map(x=>x.n).join(', '))} · doctor: ${esc(p.dsvcs.map(x=>x.n).join(', '))}</div>`:''}
  ${pay&&due>0&&p.status!='skipped'?`<button class="s" onclick="collect('${p.id}')">Collect ${money(due)}</button>`:''}
  ${doc&&p.status=='waiting'?`<button class="s" onclick="setS('${p.id}','serving')">Send in</button>`:''}
  ${role!='doctor'&&p.status=='waiting'?`<button class="s" onclick="cfm('c${p.id}',()=>setS('${p.id}','skipped'))">${cx=='c'+p.id?'Tap again to confirm':'Cancel'}</button>`:''}</div>`;
}
function queue(){
  const t=todays(),cur=t.find(p=>p.status=='serving'),w=t.filter(p=>p.status=='waiting'),doc=role!='doctor',pay=role!='doctor',nx=pickNext();
  const pro=t.filter(p=>p.protocol),wk=t.filter(p=>!p.protocol&&p.type!='advance'),adv=t.filter(p=>!p.protocol&&p.type=='advance').sort((x,y)=>(x.time||'')<(y.time||'')?-1:1),up=P.filter(p=>p.date>today()&&p.type=='advance'&&p.status!='skipped').sort((x,y)=>(x.date+x.time)<(y.date+y.time)?-1:1);
  const tst=t.filter(p=>p.status=='test'),seen=t.filter(p=>p.status=='done'&&dur(p)>0).sort((x,y)=>(x.start||0)-(y.start||0)),av=seen.length?seen.reduce((a,p)=>a+dur(p),0)/seen.length:0;
  const wkW=wk.filter(p=>p.status=='waiting').length,adW=adv.filter(p=>p.status=='waiting').length;
  return `${bnr()}${role!='reception'?ctl():''}<div class="card now"><div class="lb">NOW SERVING</div><div class="n">${cur?lab(cur):'—'}</div><div class="nm">${cur?`<span class="lnk" onclick="openP('${cur.id}')">${esc(cur.name)}</span>`:'No patient inside'}</div>${cur?`<div class="mu">Billed: ${esc(bl(cur).map(x=>x.n).join(', '))} · ${money(cur.fee)}</div>${cur.dsvcs?`<div class="mu">Doctor recorded: ${esc(cur.dsvcs.map(x=>x.n).join(', '))}</div>`:''}`:''}${cur&&role!='reception'?`<div style="text-align:left;margin-top:10px"><b>Services given</b>${svcBox(pf('ds',cur.id),(cur.dsvcs||bl(cur)).map(x=>x.n))}<button class="s" onclick="saveDoc('${cur.id}','ds')">Save services given</button></div>`:''}
  ${cur&&cur.start?`<div id="tmr" data-s="${cur.start}" style="font-size:30px;font-weight:700">${mmss(Date.now()-cur.start)}</div>`:''}${nx?`<div class="mu">Next: <b>${lab(nx)}</b> ${esc(nx.name)}${nx.time?' · '+T12(nx.time):''}</div>`:'<div class="mu">No one waiting</div>'}${doc?`<div>${cur?`<button class="p" onclick="setS('${cur.id}','done')">Complete consultation</button><div style="display:flex;gap:6px;margin-top:8px"><select id="tsel" style="width:auto;flex:1">${TESTS.map(x=>`<option>${x}</option>`).join('')}</select><button class="s" style="margin:0;white-space:nowrap" onclick="sendTest('${cur.id}')">Send for test</button></div><button class="s" onclick="setS('${cur.id}','skipped')">Skip</button>`:`<button class="p" onclick="nextP()" ${w.length&&!brk()?'':'disabled'}>Send next patient in</button>`}</div>`:'<div class="mu">Live view · queue is managed by reception</div>'}</div>
  <div class="g"><div class="card"><div class="mu">Waiting now</div><div class="big">${w.length}</div></div><div class="card"><div class="mu">Completed today</div><div class="big">${t.filter(p=>p.status=='done').length}</div></div><div class="card"><div class="mu">Walk-ins today</div><div class="big">${wk.length}</div><div class="mu">${wkW} waiting</div></div><div class="card"><div class="mu">Advance today</div><div class="big">${adv.length}</div><div class="mu">${adW} waiting</div></div></div>
  <div class="card"><h3>Out for tests (${tst.length})</h3>${tst.length?tst.map(p=>`<div style="padding:8px 0;border-top:1px solid var(--bd)"><div class="row"><div><span class="tok">${lab(p)}</span><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b></div><span class="tag test">${esc(((p.tests||[]).slice(-1)[0]||{}).n||'test')}</span></div><div class="row"><span class="mu">Out for</span><b data-s="${p.ts}">${mmss(Date.now()-p.ts)}</b></div>${doc?`<button class="s" onclick="backTest('${p.id}')">Back from test</button>`:''}</div>`).join(''):'<p class="mu">No one out for tests.</p>'}</div>
  <div class="card"><h3>Walk-in patients (today)</h3>${wk.length?wk.map(p=>prow(p,doc,pay)).join(''):'<p class="mu">No walk-ins yet today.</p>'}</div>
  <div class="card"><h3>Protocol patients (${pro.length})</h3>${pro.length?pro.map(p=>prow(p,doc,pay)).join(''):'<p class="mu">No protocol patients today.</p>'}</div>
  <div class="card"><h3>Advance bookings (today)</h3>${adv.length?adv.map(p=>prow(p,doc,pay)).join(''):'<p class="mu">No advance bookings for today.</p>'}</div>
  <div class="card"><h3>Upcoming advance bookings (${up.length})</h3>${up.length?up.map(p=>`<div style="padding:8px 0;border-top:1px solid var(--bd)"><div class="row"><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b><span class="mu">${p.date} · ${T12(p.time)}</span></div><div class="mu">${esc(p.service)} · ${esc(p.phone)}</div>${role!='doctor'?`<button class="s" onclick="cfm('c${p.id}',()=>setS('${p.id}','skipped'))">${cx=='c'+p.id?'Tap again to confirm':'Cancel'}</button>`:''}</div>`).join(''):'<p class="mu">No upcoming bookings.</p>'}</div>
  <div class="card"><h3>Consultation times today${seen.length?' · avg '+mmss(av):''}</h3>${seen.length?seen.map(p=>`<div class="row" style="padding:6px 0;border-top:1px solid var(--bd)"><span><span class="tok">${lab(p)}</span><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b> <span class="mu">${T12(new Date(p.start||p.at).toTimeString().slice(0,5))}${p.tests&&p.tests.length?' · tests: '+p.tests.map(x=>esc(x.n)).join(', '):''}</span></span><b>${mmss(dur(p))}</b></div>`).join(''):'<p class="mu">No completed consultations yet.</p>'}</div>`;
}
function setS(id,st){audit('status_'+st,id);if(st=='serving'&&brk()){toast('Doctor is on break — cannot send a patient in',1);return Promise.resolve()}const p=P.find(x=>x.id==id)||{},n=Date.now(),ct=(p.ct||0)+(p.start&&p.status=='serving'?n-p.start:0);return D.doc('patients/'+id).update(st=='serving'?{status:st,start:n,returned:false}:st=='done'||st=='skipped'?{status:st,end:n,ct}:{status:st})}
function sendTest(id){const p=P.find(x=>x.id==id),n=Date.now(),ct=(p.ct||0)+(p.start?n-p.start:0);return D.doc('patients/'+id).update({status:'test',ct,ts:n,tests:[...(p.tests||[]),{n:$('#tsel').value,s:n}]})}
function backTest(id){const p=P.find(x=>x.id==id),n=Date.now(),tt=(p.tests||[]).map((x,i,a)=>i==a.length-1?{...x,e:n}:x);return D.doc('patients/'+id).update({status:'waiting',returned:true,rt:n,tests:tt})}
const collect=id=>{audit('payment_collected',id);const p=P.find(x=>x.id==id);D.doc('patients/'+id).update({paid:p.fee})};
function pickNext(){const w=todays().filter(p=>p.status=='waiting'),n=new Date(),nm=n.getHours()*60+n.getMinutes(),tm=t=>{const[h,m]=(t||'0:0').split(':');return +h*60+ +m},by=(x,y)=>(x.time||'')<(y.time||'')?-1:1,A=w.filter(p=>p.type=='advance');return w.filter(p=>p.returned).sort((x,y)=>(x.rt||0)-(y.rt||0))[0]||A.filter(p=>tm(p.time)<=nm+30).sort(by)[0]||w.find(p=>p.type!='advance')||A.sort(by)[0]}
function nextP(){const x=pickNext();if(x)setS(x.id,'serving')}
async function doneNext(id){await setS(id,'done');const x=pickNext();if(x)await setS(x.id,'serving')}
let cmo=0,sdt=today();
function mnav(k){cmo=k==0?0:cmo+k;const b=new Date();b.setDate(1);b.setMonth(b.getMonth()+cmo);sdt=cmo==0?today():dstr(b)}
function schedule(){
  const b=new Date();b.setDate(1);b.setMonth(b.getMonth()+cmo);
  const y=b.getFullYear(),m=b.getMonth(),fd=b.getDay(),dim=new Date(y,m+1,0).getDate(),pad=n=>String(n).padStart(2,'0'),A=P.filter(p=>p.type=='advance'&&p.status!='skipped'),cnt={};
  A.forEach(p=>cnt[p.date]=(cnt[p.date]||0)+1);
  let cells='';for(let i=0;i<fd;i++)cells+='<div></div>';
  for(let d=1;d<=dim;d++){const ds=y+'-'+pad(m+1)+'-'+pad(d),c=cnt[ds]||0;cells+=`<button class="day ${ds==sdt?'sel':''} ${ds==today()?'tdy':''}" onclick="sdt='${ds}';render()">${d}<b>${c||''}</b></button>`}
  const pre=y+'-'+pad(m+1),tot=Object.keys(cnt).filter(k=>k.startsWith(pre)).reduce((a,k)=>a+cnt[k],0),
  l=A.filter(p=>p.date==sdt).sort((x,z)=>(x.time||'')<(z.time||'')?-1:1),nm=d=>new Date(d+'T12:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'});
  return `<div class="card"><div class="row"><button class="s" onclick="mnav(-1);render()">‹</button><b>${b.toLocaleDateString('en-GB',{month:'long',year:'numeric'})}</b><button class="s" onclick="mnav(1);render()">›</button></div><div class="mu" style="text-align:center">${tot} advance booking${tot==1?'':'s'} this month</div>
  <div class="cal" style="margin-top:8px">${['S','M','T','W','T','F','S'].map(x=>`<span>${x}</span>`).join('')}${cells}</div></div>
  <div class="card"><div class="mu">${nm(sdt)}</div><div class="big">${l.length} appointment${l.length==1?'':'s'}</div><div class="mu">${l.filter(p=>p.status=='done').length} seen · ${l.filter(p=>p.status=='waiting'||p.status=='serving').length} still to come</div></div>
  ${l.map(p=>`<div class="card"><div class="row"><span class="tok" style="min-width:76px">${T12(p.time)}</span><span class="tag ${p.status}">${p.status}</span></div><div style="margin-top:6px"><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b> ${p.protocol?'<span class="tag" style="color:var(--wa)">Protocol</span> ':''}<span class="mu">${p.age?esc(p.age)+'y ':''}${esc(p.gender||'')}</span></div><div class="mu">${esc(p.phone)} · ${esc(p.city)} · ${esc(p.service)}${p.reason?' · '+esc(p.reason):''}</div>${role!='doctor'&&p.status=='waiting'?`<button class="s" onclick="cfm('c${p.id}',()=>setS('${p.id}','skipped'))">${cx=='c'+p.id?'Tap again to confirm':'Cancel'}</button>`:''}</div>`).join('')||'<div class="card mu">No advance bookings for this day.</div>'}`;
}
let R=[],rt='sched',rmsg='';
async function addRep(){
  const c=$('#rc').value.trim(),n=$('#rn').value.trim(),sc=rt=='sched',rm=$('#rm');
  if(!c||!n){rm.textContent='Company and rep name are required.';return}
  const dt=sc?$('#rd').value:today(),tm=sc?$('#rtm').value:new Date().toTimeString().slice(0,5);
  if(!dt||!tm){rm.textContent='Date and time are required.';return}
  if(dt<today()){rm.textContent='Date cannot be in the past.';return}
  if(isOff(new Date(dt+'T12:00'))){rm.textContent='Clinic is closed on that day.';return}
  const id='r'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  try{await D.doc('reps/'+id).set({company:c,rep:n,phone:$('#rp').value.trim(),notes:$('#rno').value.trim(),type:sc?'sched':'walkin',date:dt,time:tm,status:'waiting',at:Date.now()});rmsg='Saved.'}catch(e){rmsg='Could not save: '+(e.message||e.code)}
  render();
}
function setR(id,st){const r=R.find(x=>x.id==id)||{},n=Date.now();return D.doc('reps/'+id).update(st=='meeting'?{status:st,start:n}:{status:st,end:n,dur:st=='met'&&r.start?n-r.start:0})}
function pharma(){
  const rc=role!='doctor',td=today(),by=(x,z)=>(x.date+(x.time||''))<(z.date+(z.time||''))?-1:1,sc=rt=='sched';
  const T=R.filter(r=>r.date==td).sort(by),mt=T.filter(r=>r.status=='meeting'),ex=T.filter(r=>r.status=='waiting'),dn=T.filter(r=>['met','missed','cancelled'].includes(r.status)),up=R.filter(r=>r.date>td&&r.status!='cancelled').sort(by),h=R.filter(r=>r.date<td).sort((x,z)=>by(z,x));
  const tagc=r=>r.status=='met'?'done':(r.status=='missed'||r.status=='cancelled')?'skipped':r.status=='meeting'?'serving':'waiting',lbl=r=>({waiting:'expected',meeting:'in meeting',met:'met',missed:'missed',cancelled:'cancelled'})[r.status]||r.status;
  const row=r=>`<div style="padding:8px 0;border-top:1px solid var(--bd)"><div class="row"><b>${esc(r.company)}</b><span class="tag ${tagc(r)}">${lbl(r)}</span></div><div class="mu">${esc(r.rep)}${r.phone?' · '+esc(r.phone):''} · ${r.date} ${T12(r.time)} · ${r.type=='walkin'?'Walk-in':'Scheduled'}${r.notes?' · '+esc(r.notes):''}${r.dur?' · ⏱ '+mmss(r.dur):''}</div>
  ${r.status=='meeting'?`<div class="row"><span class="mu">In meeting for</span><b data-s="${r.start}">${mmss(Date.now()-r.start)}</b></div><button class="p" style="margin-top:6px" onclick="setR('${r.id}','met')">End meeting</button>`:''}
  ${r.status=='waiting'?`<button class="s" onclick="setR('${r.id}','meeting')">Start meeting</button><button class="s" onclick="setR('${r.id}','missed')">Missed</button><button class="s" onclick="cfm('x${r.id}',()=>setR('${r.id}','cancelled'))">${cx=='x'+r.id?'Tap again to confirm':'Cancel'}</button>`:''}</div>`;
  const sec=(t,l,e)=>`<div class="card"><h3>${t} (${l.length})</h3>${l.length?l.map(row).join(''):'<p class="mu">'+e+'</p>'}</div>`;
  return (rc?`<div class="card"><h3>Add pharma rep visit</h3><div class="tabs"><button class="s ${sc?'on':''}" onclick="rt='sched';render()">Scheduled</button><button class="s ${!sc?'on':''}" onclick="rt='walk';render()">Walk-in (now)</button></div>
  <label>Company *</label><input id="rc"><label>Rep name *</label><input id="rn"><label>Phone (optional)</label><input id="rp" type="tel">
  ${sc?`<label>Date *</label><input id="rd" type="date" min="${td}" max="${ago(-90)}" value="${td}"><label>Time *</label><input id="rtm" type="time" value="16:00">`:'<div class="mu">Recorded for today at the current time.</div>'}
  <label>Notes / products (optional)</label><input id="rno"><button class="p" onclick="addRep()">Save visit</button><div id="rm" class="mu">${esc(rmsg)}</div></div>`:'')+
  `<div class="g"><div class="card"><div class="mu">Expected today</div><div class="big">${ex.length}</div></div><div class="card"><div class="mu">In meeting now</div><div class="big">${mt.length}</div></div></div>`+
  sec('In meeting now',mt,'No rep is with the doctor right now.')+sec('Expected today',ex,'No reps are waiting.')+sec('Done today',dn,'Nothing finished yet.')+sec('Upcoming',up,'No upcoming visits.')+sec('History',h.slice(0,40),'No past visits yet.');
}
function range(k){const from=k=='today'?today():k=='week'?ago(6):today().slice(0,8)+'01';return P.filter(p=>p.date>=from&&p.date<=today()&&p.status!='skipped')}
function stats(){
  const r=range(per),ds2=r.filter(p=>p.status=='done'&&dur(p)>0),avg=ds2.length?ds2.reduce((a,p)=>a+dur(p),0)/ds2.length:0,tc=r.filter(p=>p.tests&&p.tests.length).length,te=r.flatMap(p=>(p.tests||[]).filter(x=>x.e)),avT=te.length?te.reduce((a,x)=>a+x.e-x.s,0)/te.length:0,rf=per=='today'?today():per=='week'?ago(6):today().slice(0,8)+'01',rr=R.filter(x=>x.date>=rf&&x.date<=today()&&x.status!='cancelled'),bk=B.filter(b=>b.kind!='stop'&&b.date>=rf&&b.date<=today()),bt=bk.reduce((a,b)=>a+((b.end||Date.now())-b.start),0),col=r.reduce((a,p)=>a+(p.paid||0),0),due=r.reduce((a,p)=>a+Math.max(0,(p.fee||0)-(p.paid||0)),0),sv={};
  r.forEach(p=>bl(p).forEach(x=>{const o=sv[x.n]||(sv[x.n]={c:0,v:0});o.c++;o.v+=p.waived?0:x.p}));
  const days=[...Array(7)].map((_,i)=>{const d=ago(6-i);return[d,P.filter(p=>p.date==d&&p.status!='skipped').reduce((a,p)=>a+(p.paid||0),0)]}),mx=Math.max(1,...days.map(d=>d[1]));
  const ps=role=='owner'?'':'';
  return `<div class="tabs">${[['today','Daily'],['week','Weekly'],['month','Monthly']].map(([k,l])=>`<button class="s ${per==k?'on':''}" onclick="per='${k}';render()">${l}</button>`).join('')}</div>
  <div class="g"><div class="card"><div class="mu">Patients</div><div class="big">${r.length}</div></div><div class="card"><div class="mu">Fee collected</div><div class="big">${money(col)}</div></div>
  <div class="card"><div class="mu">Pending fee</div><div class="big">${money(due)}</div></div><div class="card"><div class="mu">Completed</div><div class="big">${r.filter(p=>p.status=='done').length}</div></div><div class="card"><div class="mu">Walk-in patients</div><div class="big">${r.filter(p=>p.type!='advance'&&!p.protocol).length}</div></div><div class="card"><div class="mu">Advance bookings</div><div class="big">${r.filter(p=>p.type=='advance'&&!p.protocol).length}</div></div><div class="card"><div class="mu">Protocol patients</div><div class="big">${r.filter(p=>p.protocol).length}</div></div><div class="card"><div class="mu">Avg consultation</div><div class="big">${ds2.length?mmss(avg):'—'}</div></div><div class="card"><div class="mu">Pharma visits</div><div class="big">${rr.length}</div></div><div class="card"><div class="mu">Pharma walk-ins</div><div class="big">${rr.filter(x=>x.type=='walkin').length}</div></div><div class="card"><div class="mu">Sent for tests</div><div class="big">${tc}</div></div><div class="card"><div class="mu">Avg test time</div><div class="big">${te.length?mmss(avT):'—'}</div></div><div class="card"><div class="mu">Breaks taken</div><div class="big">${bk.length}</div></div><div class="card"><div class="mu">Break time</div><div class="big">${Math.round(bt/60000)} min</div></div><div class="card"><div class="mu">Billing mismatches</div><div class="big">${r.filter(mism).length}</div></div></div>
  <div class="card"><h3>Services taken (count · billed)</h3>${Object.entries(sv).sort((a,b)=>b[1].c-a[1].c).map(([k,v])=>`<div class="row"><span>${esc(k)}</span><b>${v.c} · ${money(v.v)}</b></div>`).join('')||'<p class="mu">No data yet.</p>'}</div>
  ${role=='owner'?`<div class="card"><h3>Revenue, last 7 days</h3><div class="bars">${days.map(([d,v])=>`<div><i style="height:${v/mx*80}px"></i>${d.slice(8)}</div>`).join('')}</div></div>`:''}`;
}
function patients(){
  const q=(window.q||'').toLowerCase(),l=P.filter(p=>!q||(p.name+p.phone).toLowerCase().includes(q)).sort((a,b)=>b.at-a.at).slice(0,80);
  return `<input placeholder="Search name or phone" value="${esc(window.q||'')}" oninput="window.q=this.value;render();this.focus()" style="margin-bottom:10px">`+l.map(p=>`<div class="card"><div class="row"><b class="lnk" onclick="openP('${p.id}')">${esc(p.name)}</b><span class="mu">${p.date}${p.time?' '+T12(p.time):''} · ${p.protocol?'Protocol · ':''}${p.type=='advance'?'Advance':'Walk-in'}${dur(p)?' · ⏱ '+mmss(dur(p)):''}</span></div><div class="mu">${p.age?esc(p.age)+'y '+esc(p.gender)+' · ':''}${esc(p.ptype||'')} · ${esc(p.phone)} · ${esc(p.city)} ${esc(p.address)} ${p.cnic?'· '+esc(mc(p.cnic)):''}</div><div>${esc(p.service)} · ${money(p.paid)} / ${money(p.fee)}${p.tests&&p.tests.length?' · Tests: '+p.tests.map(x=>esc(x.n)).join(', '):''}</div></div>`).join('')||'<p class="mu">No patients found.</p>';
}
let ed=null;
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function readEd(){
  if(!ed)return;const g=i=>{const e=$(i);return e?e.value:null};
  [['name','#cn2'],['doctor','#dn'],['hours','#hr'],['open','#ot'],['close','#ct2']].forEach(([k,i])=>{const v=g(i);if(v!==null)ed[k]=v});
  const wo=g('#wo');if(wo!==null)ed.off=+wo;
  ed.svc=ed.svc.map((x,i)=>$('#sn'+i)?{n:$('#sn'+i).value,p:+$('#sp'+i).value||0}:x);
}
function addSv(){readEd();ed.svc.push({n:'',p:1500});render()}
function rmSv(i){readEd();ed.svc.splice(i,1);render()}
function settings(){
  if(!ed)ed={name:cfg.name,doctor:cfg.doctor||'',hours:cfg.hours||'',open:cfg.open||'15:00',close:cfg.close||'21:00',off:cfg.off==null?0:cfg.off,svc:cfg.services.map(x=>({...x}))};
  return `<div class="card"><h3>Clinic settings</h3><label>Clinic name</label><input id="cn2" value="${esc(ed.name)}"><label>Doctor name</label><input id="dn" value="${esc(ed.doctor)}"><label>Timings (shown in header)</label><input id="hr" value="${esc(ed.hours)}" placeholder="e.g. Mon–Sat, 3:00 PM – 9:00 PM">
  <div class="g"><div><label>Opens</label><input id="ot" type="time" value="${esc(ed.open)}"></div><div><label>Closes</label><input id="ct2" type="time" value="${esc(ed.close)}"></div></div>
  <label>Weekly off day</label><select id="wo"><option value="-1" ${ed.off==-1?'selected':''}>None</option>${DAYS.map((d,i)=>`<option value="${i}" ${ed.off==i?'selected':''}>${d}</option>`).join('')}</select></div>
  <div class="card"><h3>Services &amp; prices (Rs)</h3>${ed.svc.map((x,i)=>`<div style="display:flex;gap:6px;margin-bottom:6px"><input id="sn${i}" value="${esc(x.n)}" placeholder="Service name" style="flex:2"><input id="sp${i}" type="number" inputmode="numeric" value="${x.p}" style="flex:1"><button class="s" style="margin:0" onclick="rmSv(${i})">✕</button></div>`).join('')}<button class="s" onclick="addSv()">+ Add service</button></div>
  <button class="p" onclick="saveC()">Save settings</button><div class="mu" style="margin:8px 0 14px">${esc(msg)}</div>
  <div class="card"><h3>Change PINs</h3><p class="mu">PINs are stored only as salted server-side hashes and cannot be displayed. Leave a field empty to keep that PIN.</p><label>Owner PIN</label><input id="p1" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><label>Doctor PIN</label><input id="p2" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><label>Receptionist PIN</label><input id="p3" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><button class="p" onclick="savePins()">Update PINs</button><div id="pnm" class="mu" style="margin-top:6px">${esc(pnMsg)}</div></div>
  <div class="card"><h3>Clinic password &amp; recovery</h3><p class="mu">The recovery code resets the clinic password if you forget it. Creating a new one cancels the old code.</p><label>Current clinic password</label><input id="cpo" type="password"><label>New password</label><input id="cpn" type="password"><label>Confirm new password</label><input id="cpc" type="password"><button class="p" onclick="changePw()">Change password</button><button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="newRecovery()">Create new recovery code</button><div id="cpm" class="mu" style="margin-top:6px">${esc(cpMsg)}</div></div>
  ${ENV.mode==='emulator'?`<div class="card"><h3>Demo data</h3><p class="mu">Adds a month of sample walk-in, advance, protocol and test patients, plus pharma rep visits. Remove it before real use.</p><button class="p" onclick="loadDemo()">Load demo data</button><button class="s" style="width:100%;margin-top:10px;padding:12px" onclick="clearDemo()">Remove demo data</button></div>`:''}`;
}
async function saveC(){
  readEd();
  const svc=ed.svc.filter(x=>x.n.trim()).map(x=>({n:x.n.trim(),p:+x.p||0})),nc={name:ed.name.trim()||cfg.name,doctor:ed.doctor.trim(),hours:ed.hours.trim(),open:ed.open||'15:00',close:ed.close||'21:00',off:ed.off,services:svc.length?svc:cfg.services};
  try{audit('settings_update','config');await D.doc('config/clinic').set(nc);cfg={...cfg,...nc};ed=null;msg='Saved.'}catch(e){msg='Could not save: '+(e.message||e.code)}
  render();
}
const MN=['Ahmed Raza','Muhammad Aslam','Imran Hussain','Bilal Ahmad','Tariq Mehmood','Usman Ghani','Abdul Rehman','Faisal Iqbal','Ghulam Abbas','Kashif Ali','Rashid Minhas','Shahid Mahmood'],FN=['Fatima Bibi','Ayesha Khan','Zainab Noor','Saima Parveen','Nasreen Akhtar','Khadija Rauf','Shazia Kausar','Rukhsana Bibi','Hina Tariq','Mariam Siddiq','Samina Yousaf','Amna Javed'],CT=['Multan','Multan','Multan','Lodhran','Khanewal','Bahawalpur','Vehari','Muzaffargarh','Dera Ghazi Khan'],RS=['Routine checkup','Follow-up','Follow-up','Chest pain','BP concern','Referred by another doctor','Other'],rnd=n=>Math.floor(Math.random()*n);
const CO=['Getz Pharma','Searle Pakistan','Abbott','Pfizer','GSK','Sami Pharmaceuticals','Hilton Pharma','Novartis','Bosch Pharmaceuticals','Highnoon Labs'],RN=['Adnan Sheikh','Omer Farooq','Sana Iqbal','Hassan Raza','Naveed Akram','Rabia Saleem','Kamran Butt','Waqas Ahmed'];
async function loadDemo(){
  msg='Loading demo data…';render();
  const sv=cfg.services,w=[0,0,0,0,0,0,1,2,2,3,3,4],docs=[],reps=[],ph=()=>'03'+(10+rnd(40))+(1000000+rnd(8999999)),pick=a=>a[rnd(a.length)],day=i=>{const d=new Date();d.setDate(d.getDate()+i);return d},
  mk=(f,s,o)=>({name:(f?FN:MN)[rnd(12)],age:String(25+rnd(50)),gender:f?'Female':'Male',ptype:rnd(3)?'Returning patient':'New patient',reason:pick(RS),phone:ph(),city:pick(CT),address:'House '+(1+rnd(200))+', Street '+(1+rnd(20)),cnic:rnd(3)==0?'36302-'+(1000000+rnd(8999999))+'-'+(1+rnd(9)):'',service:s.n,svcs:[{n:s.n,p:s.p}],...o}),nowT=Date.now();
  for(let i=29;i>=0;i--){const d=day(-i);if(isOff(d))continue;const ds=dstr(d),n=i==0?7:4+rnd(6);
    for(let t=1;t<=n;t++){
      const s=sv[w[rnd(w.length)]%sv.length],f=rnd(2)==0,pr=rnd(10)==0,ad=!pr&&rnd(3)==0,st=i>0?(rnd(20)==0?'skipped':'done'):(t<=2?'done':t==3?'serving':t==4?'test':'waiting'),
      fee=pr&&rnd(2)?0:s.p,paid=st=='skipped'?0:st=='done'?(rnd(10)==0?Math.round(fee/2):fee):(rnd(2)?fee:0),hr=String(15+Math.min(5,Math.floor((t-1)*6/n))).padStart(2,'0'),at=new Date(ds+'T'+hr+':00').getTime()+t,ct=(4+rnd(12))*60000+rnd(60)*1000,o={};
      if(st=='done'){o.start=at;o.end=at+ct;o.ct=ct;if(i==0||rnd(4)==0)o.dsvcs=[{n:s.n,p:s.p}];if(i==0&&t==2){const ex=sv.find(x=>x.n!=s.n);if(ex)o.dsvcs=[{n:s.n,p:s.p},{n:ex.n,p:ex.p}]}if(rnd(6)==0)o.tests=[{n:pick(TESTS.slice(0,5)),s:at+ct,e:at+ct+(8+rnd(20))*60000}]}
      if(st=='serving'){o.start=nowT-3*60000;o.ct=0}
      if(st=='test'){o.ct=5*60000;o.ts=nowT-6*60000;o.tests=[{n:'ECG',s:nowT-6*60000}]}
      docs.push({id:'demo'+ds+'t'+t,data:mk(f,s,{type:ad?'advance':'walkin',time:ad?hr+':'+pick(['00','15','30','45']):'',protocol:pr,waived:pr&&fee==0,pnote:pr?pick(['Relative of Dr. sahib','Friend of family','Staff relative']):'',fee,paid,date:ds,token:t,status:st,at,...o})});
    }}
  for(let i=1;i<=7;i++){const d=day(i);if(isOff(d))continue;const ds=dstr(d);
    for(let k=0;k<3;k++){const s=sv[w[rnd(w.length)]%sv.length],f=rnd(2)==0,pr=i==2&&k==2,hr=String(15+k*2+rnd(2)).padStart(2,'0');
      docs.push({id:'demo'+ds+'f'+k,data:mk(f,s,{type:'advance',time:hr+':'+pick(['00','15','30','45']),protocol:pr,pnote:pr?'Close relative':'',fee:pr?0:s.p,paid:0,date:ds,token:k+1,status:'waiting',at:nowT+k})});}}
  for(let i=29;i>=-7;i--){const d=day(-i);if(isOff(d))continue;const ds=dstr(d),c=i==0?3:i<0?1+rnd(2):rnd(3);
    for(let k=0;k<c;k++){const wk=i==0?k==2:i<0?false:rnd(4)==0,tm=String(15+rnd(5)).padStart(2,'0')+':'+pick(['00','15','30','45']),stt=i>0?(rnd(10)==0?'missed':'met'):i==0?(k==0?'met':'waiting'):'waiting';
      reps.push({id:'demorep'+ds+'k'+k,data:{company:pick(CO),rep:pick(RN),phone:ph(),notes:pick(['New cardiac range','Sample drop','Product detail','Follow-up visit','']),type:wk?'walkin':'sched',date:ds,time:tm,status:stt,at:new Date(ds+'T'+tm+':00').getTime()}})}}
  try{
    for(let j=0;j<docs.length;j+=10)await Promise.all(docs.slice(j,j+10).map(x=>D.doc('patients/'+x.id).set(x.data)));
    for(let j=0;j<reps.length;j+=10)await Promise.all(reps.slice(j,j+10).map(x=>D.doc('reps/'+x.id).set(x.data)));
    const brs=[];for(let i=29;i>=0;i--){const d=day(-i);if(isOff(d))continue;const ds=dstr(d);for(let k=0;k<1+rnd(2);k++){const t0=i==0?nowT-(60+k*40)*60000:new Date(ds+'T'+(17+k*2)+':'+pick(['00','15','30'])+':00').getTime();brs.push({id:'demobr'+ds+'k'+k,data:{date:ds,start:t0,end:t0+(8+rnd(18))*60000,kind:'break',reason:pick(['Prayer','Lunch','Break','Break'])}})}}
    for(let j=0;j<brs.length;j+=10)await Promise.all(brs.slice(j,j+10).map(x=>D.doc('breaks/'+x.id).set(x.data)));
    msg='Loaded '+docs.length+' demo patients and '+reps.length+' pharma visits.'
  }catch(e){msg='Could not load: '+(e.message||e.code)}
  render();
}
async function clearDemo(){
  const ids=P.filter(p=>String(p.id).startsWith('demo')).map(p=>p.id),rids=R.filter(r=>String(r.id).startsWith('demo')).map(r=>r.id),bids=B.filter(b=>String(b.id).startsWith('demo')).map(b=>b.id);msg='Removing…';render();
  try{
    for(let j=0;j<ids.length;j+=10)await Promise.all(ids.slice(j,j+10).map(id=>D.doc('patients/'+id).delete()));
    for(let j=0;j<rids.length;j+=10)await Promise.all(rids.slice(j,j+10).map(id=>D.doc('reps/'+id).delete()));
    for(let j=0;j<bids.length;j+=10)await Promise.all(bids.slice(j,j+10).map(id=>D.doc('breaks/'+id).delete()));
    msg='Removed '+ids.length+' demo patients and '+rids.length+' pharma visits.'
  }catch(e){msg='Could not remove: '+(e.message||e.code)}
  render();
}
/* =====================================================================================
   Session & auth layer (Clinic Manager Secure)
   The prototype verified passwords/PINs in the browser and kept PINs in Firestore.
   Here every credential check happens in Cloud Functions; the browser only ever holds a
   Firebase Auth session whose custom claims {clinicId, role} are enforced by firestore.rules.
   ===================================================================================== */
const normC=c=>String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const mc=c=>{if(!c)return '';if(role=='owner'||role=='doctor')return c;return '•••••-•••••••-'+String(c).slice(-1)};
const fn=(name,data)=>ffn.httpsCallable(name)(data||{}).then(r=>r.data);
const errMsg=e=>{const c=String((e&&e.code)||'');if(!e||!e.message||/internal|unavailable|deadline|unknown/.test(c))return 'Could not reach the server. Check your connection and try again.';return e.message};
let AL=[],pnMsg='',idleT=null,dataUnsubs=[],cfgUnsub=null;
const IDLE_MS=(ENV.idleMinutes||10)*60000;

function audit(action,target){
  try{const u=fauth.currentUser;if(!u||!cid||!role)return;
    D.collection('auditLogs').add({at:firebase.firestore.FieldValue.serverTimestamp(),uid:u.uid,role,action,target:String(target||'').slice(0,40)}).catch(()=>{})}catch(_){}
}

function stopData(){
  dataUnsubs.forEach(u=>{try{u()}catch(_){}});dataUnsubs=[];
  P=[];R=[];B=[];AL=[];det=null;seen=new Set();alertInit=false; // PHI is dropped from memory when the role session ends
}
function startData(){
  stopData();const from=ago(35),bad=e=>{if(e&&e.code==='permission-denied')toast('Access denied by security rules.',1)};
  dataUnsubs=[
    D.collection('patients').where('date','>=',from).onSnapshot(sn=>{P=sn.docs.map(d=>({id:d.id,...d.data()}));liveRender()},bad),
    D.collection('reps').where('date','>=',from).onSnapshot(sn=>{R=sn.docs.map(d=>({id:d.id,...d.data()}));liveRender()},bad),
    D.collection('breaks').where('date','>=',from).onSnapshot(sn=>{B=sn.docs.map(d=>({id:d.id,...d.data()}));liveRender()},bad)];
  if(role==='owner')dataUnsubs.push(D.collection('auditLogs').orderBy('at','desc').limit(100).onSnapshot(sn=>{AL=sn.docs.map(d=>({id:d.id,...d.data()}));if(tab=='audit')liveRender()},bad));
}
/* "Device" state = clinic password accepted, but NO patient data is readable until a role PIN is verified. */
function enterDevice(id,name){
  if(cfgUnsub){cfgUnsub();cfgUnsub=null}stopData();clearTimeout(idleT);
  cid=id;role=null;tab='';ed=null;cfg=defCfg(name||'Clinic');
  cfgUnsub=D.doc('config/clinic').onSnapshot(sn=>{if(sn.exists)cfg={...cfg,...sn.data()};liveRender()},e=>{if(e&&e.code==='permission-denied')leave()});
  render();
}
async function leave(){
  stopData();if(cfgUnsub){cfgUnsub();cfgUnsub=null}clearTimeout(idleT);
  cid=null;role=null;tab='';prm=false;pinMsg='';rc=null;auth='login';aerr='';
  try{await fauth.signOut()}catch(_){}
  render();
}
async function init(){
  db=fdb;
  const u=await new Promise(res=>{const un=fauth.onAuthStateChanged(x=>{un();res(x)})});
  if(u){
    try{
      const t=await u.getIdTokenResult();
      if(t.claims.clinicId){
        // Always come back locked: a persisted elevated role must never survive an app restart.
        if(t.claims.role!=='device'){const r=await fn('lockSession');await fauth.signInWithCustomToken(r.token)}
        let name='';try{name=(await fdb.doc('clinics/'+t.claims.clinicId).get()).data().name}catch(_){}
        enterDevice(t.claims.clinicId,name);return;
      }
    }catch(_){try{await fauth.signOut()}catch(__){}}
  }
  render();
}
function armIdle(){clearTimeout(idleT);if(role)idleT=setTimeout(()=>logout(true),IDLE_MS)}
['pointerdown','keydown','touchstart'].forEach(ev=>document.addEventListener(ev,()=>{if(role)armIdle()},{passive:true}));

async function clinicLogin(){
  const n=$('#an').value.trim(),pw=$('#ap').value,keep=$('#ak')&&$('#ak').checked;
  if(!n||!pw){aer('Enter clinic name and password.');return}
  aer('Signing in…');
  try{
    await fauth.setPersistence(keep?firebase.auth.Auth.Persistence.LOCAL:firebase.auth.Auth.Persistence.SESSION);
    const r=await fn('clinicLogin',{clinic:n,password:pw});
    await fauth.signInWithCustomToken(r.token);
    enterDevice(r.clinicId,r.name);
  }catch(e){aer(errMsg(e))}
}
async function clinicSignup(){
  const n=$('#an').value.trim(),pw=$('#ap').value,pw2=$('#ap2').value,dn=$('#ad2').value.trim(),
    pins={owner:$('#s1').value.trim(),doctor:$('#s2').value.trim(),reception:$('#s3').value.trim()};
  if(n.length<3){aer('Enter a clinic name (at least 3 characters).');return}
  if(pw!==pw2){aer('Passwords do not match.');return}
  if(!pins.owner||!pins.doctor||!pins.reception){aer('Set all three PINs (owner, doctor, receptionist).');return}
  aer('Creating clinic…');
  try{
    const r=await fn('registerClinic',{name:n,doctor:dn,password:pw,pins});
    await fauth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    await fauth.signInWithCustomToken(r.token);
    rc={code:r.recoveryCode,id:r.clinicId,name:r.name};render();
  }catch(e){aer(errMsg(e))}
}
async function clinicForgot(){
  const n=$('#an').value.trim(),code=$('#rcd').value,pw=$('#ap').value,pw2=$('#ap2').value;
  if(!n||normC(code).length<12){aer('Enter the clinic name and the 12-character recovery code.');return}
  if(pw!==pw2){aer('Passwords do not match.');return}
  aer('Resetting…');
  try{
    const r=await fn('resetPasswordWithRecovery',{clinic:n,recoveryCode:code,newPassword:pw});
    rc={code:r.recoveryCode,id:r.clinicId,name:r.name,noLogin:true};auth='login';render();
  }catch(e){aer(errMsg(e))}
}
function saveCode(){
  try{const b=new Blob(['Clinic: '+rc.name+'\nRecovery code: '+rc.code+'\nKeep this safe. It resets the clinic password once.\n'],{type:'text/plain'});
    const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='clinic-recovery-code.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
  catch(e){toast('File not saved — copy the code instead',1)}
}
function codeDone(){
  if(!$('#rck').checked){$('#rce').textContent='Please confirm that you have saved the code.';return}
  const r=rc;rc=null;
  if(r.noLogin){aerr='Password reset. Log in with your new password.';render();return}
  if(r.stay){render();return}
  enterDevice(r.id,r.name);
}
async function resetPins(){
  const pw=$('#rpw').value,pe=$('#pre'),pins={};
  [['owner','#n1'],['doctor','#n2'],['reception','#n3']].forEach(([k,i])=>{const v=$(i).value.trim();if(v)pins[k]=v});
  if(!pw){pe.textContent='Enter the clinic password.';return}
  if(!Object.keys(pins).length){pe.textContent='Enter at least one new PIN.';return}
  try{await fn('resetPinsWithPassword',{password:pw,pins});prm=false;loginErr='';pinMsg='PINs updated. You can sign in now.';render()}
  catch(e){pe.textContent=errMsg(e)}
}
let cpMsg='';const cpm=t=>{cpMsg=t;const e=$('#cpm');if(e)e.textContent=t};
async function changePw(){
  const o=$('#cpo').value,n=$('#cpn').value,c=$('#cpc').value;
  if(!o){cpm('Enter the current clinic password.');return}
  if(n!==c){cpm('New passwords do not match.');return}
  try{await fn('changePassword',{oldPassword:o,newPassword:n});$('#cpo').value='';$('#cpn').value='';$('#cpc').value='';cpm('Password changed.')}
  catch(e){cpm(errMsg(e))}
}
async function newRecovery(){
  const o=$('#cpo').value;
  if(!o){cpm('Enter the current clinic password to create a new recovery code.');return}
  try{const r=await fn('newRecoveryCode',{password:o});rc={code:r.recoveryCode,id:cid,name:cfg.name,stay:true};render()}
  catch(e){cpm(errMsg(e))}
}
async function savePins(){
  const pins={};[['owner','#p1'],['doctor','#p2'],['reception','#p3']].forEach(([k,i])=>{const v=$(i).value.trim();if(v)pins[k]=v});
  const m=t=>{pnMsg=t;const e=$('#pnm');if(e)e.textContent=t};
  if(!Object.keys(pins).length){m('Enter at least one new PIN.');return}
  try{await fn('updatePins',{pins});['#p1','#p2','#p3'].forEach(i=>$(i).value='');m('PINs updated.')}catch(e){m(errMsg(e))}
}
async function pinLogin(){
  const v=($('#pin')||{}).value||'';
  if(!v){loginErr='Enter your PIN.';render();return}
  try{
    const r=await fn('roleLogin',{role:loginRole,pin:v});
    await fauth.signInWithCustomToken(r.token);
    role=loginRole;tab='';loginErr='';pinMsg='';startData();armIdle();
  }catch(e){loginErr=errMsg(e)}
  render();
}
/* Logging out drops back to the data-less "device" role; PHI leaves memory immediately. */
async function logout(auto){
  stopData();clearTimeout(idleT);role=null;tab='';
  loginErr=auto===true?'Locked after inactivity. Enter your PIN to continue.':'';render();
  try{const r=await fn('lockSession');await fauth.signInWithCustomToken(r.token)}catch(_){}
}
function auditTab(){
  const f=t=>{if(!t)return 'now';try{const d=t.toDate?t.toDate():new Date(t);return d.toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'})}catch(_){return '—'}};
  return `<div class="card"><h3>Audit trail (latest ${AL.length})</h3><p class="mu">Append-only: no clinic user can edit or delete an entry. Targets are record IDs, never patient names.</p>${AL.length?AL.map(a=>`<div class="row" style="padding:6px 0;border-top:1px solid var(--bd)"><span><b>${esc(a.action)}</b> <span class="mu">${esc(a.role)}${a.target?' · '+esc(a.target):''}</span></span><span class="mu">${f(a.at)}</span></div>`).join(''):'<p class="mu">No entries yet.</p>'}</div>`;
}
if(ENV.mode==='emulator'){const b=document.getElementById('envbar');if(b){b.style.display='block';b.textContent='LOCAL EMULATOR MODE · synthetic data only · nothing leaves this machine'}}
if('serviceWorker' in navigator&&ENV.mode==='production'&&!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform())){navigator.serviceWorker.register('sw.js').catch(()=>{})}

setInterval(()=>{if(role&&tab=='queue')liveRender()},30000);
setInterval(()=>{document.querySelectorAll('[data-s]').forEach(e=>e.textContent=mmss(Date.now()-+e.dataset.s))},1000);
init();
