(() => {
"use strict";
const $=id=>document.getElementById(id);
const fields=['Present','For','Against','Abstain'];
const ballotList=[...document.querySelectorAll('.ballot')].map(b=>({id:b.dataset.canon,title:b.querySelector('.ballot-title').textContent,text:b.querySelector('.ballot-text').textContent,group:b.closest('.agenda-card').querySelector('h3').textContent,electorate:b.dataset.electorate==='asratu'?'asratu':'bishops'}));
const byId=new Map(ballotList.map(b=>[b.id,b]));
const rankList=[...$('roomRank').options].map(o=>o.value).filter(Boolean);
const select=$('roomBallot');
const asratu=b=>b?.electorate==='asratu';
const authority=b=>asratu(b)?'Asratu adherents determine their voting eligibility and adoption procedure. No episcopal vote or papal ratification.':'Catholic council business: voting bishops only; papal ratification for new legislation.';
for(const [electorate,label] of [['bishops','Catholic council ballots'],['asratu','Asratu Confession — separate votes']]){
 const group=document.createElement('optgroup');group.label=label;
 ballotList.filter(b=>b.electorate===electorate).forEach(b=>group.appendChild(new Option(b.id+' · '+b.title,b.id)));
 select.appendChild(group);
}
let libraryPromise,peer=null,conn=null,host=false,session=null,me=null,busy=false,ready=false,links=new Map(),lastView=null,timeout=null;
const blank=()=>({result:'Pending',papal:'Not recorded',tally:['','','',''],note:''});
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const stamp=()=>new Date().toISOString();
const status=s=>$('roomStatus').textContent=s;
const setBusy=x=>{busy=x;$('roomHost').disabled=x;$('roomJoin').disabled=x};
function loadLibrary(){
 if(window.Peer)return Promise.resolve();
 if(libraryPromise)return libraryPromise;
 libraryPromise=new Promise((resolve,reject)=>{
  const tag=document.createElement('script');tag.src='https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js';tag.crossOrigin='anonymous';
  let timer=setTimeout(()=>{tag.remove();reject(new Error('Connection library timed out.'))},15000);
  tag.onload=()=>{clearTimeout(timer);window.Peer?resolve():reject(new Error('Connection library unavailable.'))};
  tag.onerror=()=>{clearTimeout(timer);reject(new Error('Could not load the connection library.'))};document.head.appendChild(tag);
 }).catch(e=>{libraryPromise=null;throw e});
 return libraryPromise;
}
function codeFrom(s){const m=clean(s,240).match(/(?:^|[#/]|\b)(mvndi-rome-[a-f0-9-]{36})(?:$|[/?#\s])/i);return m?m[1].toLowerCase():''}
function makeCode(){return 'mvndi-rome-'+crypto.randomUUID()}
function identity(){
 const value={ign:clean($('roomIgn').value,48),discord:clean($('roomDiscord').value,70),rank:$('roomRank').value};
 if(!value.ign||!value.discord||!rankList.includes(value.rank)){status('Enter the three identity fields first.');return null}
 return value;
}
function validIdentity(p){return p&&clean(p.ign,48)&&clean(p.discord,70)&&rankList.includes(p.rank)}
function showSetup(){ $('roomSetup').hidden=false;$('roomLive').hidden=true;setBusy(false) }
function showLive(){
 $('roomSetup').hidden=true;$('roomLive').hidden=false;$('roomShare').hidden=!host;$('roomMinutes').hidden=!host;
 $('roomLeave').textContent=host?'End room':'Leave room';
 $('roomSend').disabled=!ready;
}
function publicView(){
 return {sessionName:session.name,topic:session.topic,participants:Object.values(session.people).map(({ign,rank,online})=>({ign,rank,online})),messages:session.messages.map(({ign,rank,text,topic,time,highlight})=>({ign,rank,text,topic,time,highlight:!!highlight})),decisions:session.decisions};
}
function safeSend(c,data){try{if(c?.open)c.send(data)}catch{}}
function broadcast(){if(!host||!session)return;lastView=publicView();const state={sessionName:lastView.sessionName,topic:lastView.topic,participants:lastView.participants};for(const c of links.values())if(c.joined)safeSend(c,{type:'state',state});render(lastView)}
function snapshot(c){const view=publicView();safeSend(c,{type:'snapshot',view:{sessionName:view.sessionName,topic:view.topic,participants:view.participants,messages:view.messages.slice(-100)}})}
function addText(parent,tag,text){const n=document.createElement(tag);n.textContent=text;parent.appendChild(n);return n}
function render(view){
 $('roomSessionLabel').textContent=clean(view.sessionName,100)||'Council sitting';const b=byId.get(view.topic);$('roomTopic').textContent=b?b.id+' · '+b.title:'Council discussion';
 $('roomTopicText').textContent=b?b.text:'';$('roomTopicAuthority').textContent=b?authority(b):'';
 const list=$('roomRoster');list.replaceChildren();
 if(host&&session){for(const p of Object.values(session.people))addText(list,'li',p.ign+' · '+p.rank+' · '+p.discord+(p.online?'':' (left)'))}
 else for(const p of view.participants)addText(list,'li',p.ign+' · '+p.rank+(p.online?'':' (left)'));
 const log=$('roomChat'),atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<50;log.replaceChildren();
 if(!view.messages.length)addText(log,'p','No messages yet. Begin the discussion.');
 view.messages.forEach((m,i)=>{
  const p=document.createElement('p');const time=new Date(m.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
  addText(p,'strong',time+' · '+m.ign+' ['+m.topic+']');addText(p,'span',' — '+m.text);
  if(host&&session){let mark=document.createElement('button');mark.type='button';mark.textContent=m.highlight?'★ In summary':'☆ Highlight';mark.style.fontSize='11px';mark.style.marginLeft='5px';mark.onclick=()=>{session.messages[i].highlight=!session.messages[i].highlight;lastView=publicView();render(lastView)};p.appendChild(mark)}
  log.appendChild(p);
 });
 if(atBottom)log.scrollTop=log.scrollHeight;
}
function markDisconnect(personId){
 if(session?.people[personId]){session.people[personId].online=false;broadcast()}
}
function accept(c){
 if(!host||!session||links.size>=80){c.close();return}
 if(c.peer==='host'||links.has(c.peer)){c.close();return}
 links.set(c.peer,c);
 let wait=setTimeout(()=>{if(!c.joined)c.close()},20000);
 let last=0;
 c.on('data',m=>{
  if(!host||!session||!m||typeof m!=='object')return;
  if(!c.joined){
   if(m.type!=='hello'||!validIdentity(m.person)){c.close();return}
   clearTimeout(wait);c.joined=true;session.people[c.peer]={ign:clean(m.person.ign,48),discord:clean(m.person.discord,70),rank:m.person.rank,online:true};snapshot(c);broadcast();return
  }
  if(m.type==='chat'){
   if(Date.now()-last<700)return;last=Date.now();
   append(c.peer,m.text);
  }
 });
 c.on('close',()=>{clearTimeout(wait);links.delete(c.peer);markDisconnect(c.peer)});
 c.on('error',()=>{c.close()});
}
function append(personId,value){
 let p=session?.people[personId],t=clean(value,1000);if(!p||!t)return;
 if(session.messages.length>=1500){status('Room transcript limit reached. Export the record and open a new room.');if(personId!=='host')safeSend(links.get(personId),{type:'notice',text:'Transcript limit reached. Tell the host.'});return}
 session.messages.push({ign:p.ign,rank:p.rank,text:t,topic:session.topic,time:stamp(),highlight:false});const message=session.messages[session.messages.length-1];for(const c of links.values())if(c.joined)safeSend(c,{type:"message",message});lastView=publicView();render(lastView);
}
function handleGuest(m){
 if(!m||typeof m!=='object')return;
 if(m.type==='notice'){status(clean(m.text,200));return}
 if(m.type==='end'){ready=false;$('roomSend').disabled=true;status('The host ended the room.');return}
 if(m.type==='state'&&lastView&&m.state&&byId.has(m.state.topic)&&Array.isArray(m.state.participants)&&m.state.participants.length<=81){lastView.topic=m.state.topic;lastView.participants=m.state.participants;render(lastView);return}
 if(m.type==='message'&&lastView&&m.message&&typeof m.message.text==='string'&&byId.has(m.message.topic)){lastView.messages.push(m.message);if(lastView.messages.length>500)lastView.messages.shift();render(lastView);return}
 if(m.type==='snapshot'&&m.view&&byId.has(m.view.topic)&&Array.isArray(m.view.participants)&&m.view.participants.length<=81&&Array.isArray(m.view.messages)&&m.view.messages.length<=1500){
  clearTimeout(timeout);ready=true;setBusy(false);lastView=m.view;showLive();render(lastView);status('Connected to the host. The host may include selected remarks in the minutes.');
 }
}
function reset(){
 clearTimeout(timeout);ready=false;host=false;
 const p=peer;peer=null;conn=null;session=null;lastView=null;links.clear();if(p&&!p.destroyed)p.destroy();
 showSetup();$('roomSummaryWrap').hidden=true;
}
function fail(error){let reason=clean(error?.message||String(error),200);reset();status('Could not connect: '+reason+' Try again, or use Discord for the discussion and the agenda for voting.')}
async function start(asHost){
 if(busy||ready)return;const person=identity();if(!person)return;
 const code=asHost?makeCode():codeFrom($('roomCode').value);
 if(!code){status('Paste the full invite link or room code.');return}
 setBusy(true);status(asHost?'Opening the room…':'Connecting to the host…');
 try{
  await loadLibrary();host=asHost;me=person;
  const p=asHost?new Peer(code,{debug:0}):new Peer({debug:0});peer=p;
  timeout=setTimeout(()=>{if(!ready)fail(new Error('Could not establish a direct connection within 45 seconds.'));},45000)
  p.on('error',e=>{if(p!==peer)return;if(!ready)fail(e);else status('Connection warning: '+clean(e.message,160)+'. Export your record before leaving.')});
  p.on('disconnected',()=>{if(p===peer&&ready)status('Signaling disconnected. Existing connections may continue; new joins may fail. Export your record.')});
  if(asHost){
   session={id:code,name:clean($('roomSessionName').value,100)||'Council sitting',started:stamp(),topic:'R.0',people:Object.assign(Object.create(null),{host:{...person,online:true}}),messages:[],decisions:{}};
   p.on('connection',accept);
   p.on('open',()=>{
    if(p!==peer)return;clearTimeout(timeout);ready=true;setBusy(false);$('roomInvite').value=location.origin+location.pathname+'#room/'+code;
    history.replaceState(null,'',location.pathname+location.search+'#room/'+code);
    select.value=session.topic;loadNotes();showLive();broadcast();status('Room open. Share the invitation. Keep this tab open and export before closing.');
   });
  }else{
   p.on('open',()=>{
    if(p!==peer)return;let c=p.connect(code,{reliable:true});conn=c;
    c.on('open',()=>safeSend(c,{type:'hello',person:me}));
    c.on('data',handleGuest);
    c.on('error',e=>{if(!ready)fail(e);else{ready=false;$('roomSend').disabled=true;status('Connection to host failed. Leave and rejoin.')}});
    c.on('close',()=>{if(!ready&&peer===p)fail(new Error('Host unavailable.'));else if(peer===p){ready=false;$('roomSend').disabled=true;status('The connection closed. Leave and rejoin if the host is still available.')}});
   });
  }
 }catch(e){fail(e)}
}
function loadNotes(){
 const b=byId.get(select.value),a=asratu(b),d=session.decisions[select.value]||blank();
 const results=['Pending',a?'Approved by Asratu voters':'Passed by bishops',a?'Rejected by Asratu voters':'Rejected by bishops','Deferred','Withdrawn','Amended — further vote needed'];
 $('roomResult').replaceChildren(...results.map(x=>new Option(x,x)));
 $('roomResultLabel').textContent=a?'Asratu vote result':'Episcopal result';
 $('roomVoteAuthority').textContent=authority(b);
 $('roomPapalField').hidden=a;$('roomPapal').disabled=a;
 $('roomResult').value=d.result;$('roomPapal').value=a?'Not recorded':d.papal;$('roomNote').value=d.note;
 fields.forEach((f,i)=>$('roomT'+f).value=d.tally[i]);
}
function currentNotes(){
 return {result:$('roomResult').value,papal:$('roomPapal').value,tally:fields.map(f=>$('roomT'+f).value),note:clean($('roomNote').value,5000)}
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function unsaved(){return host&&session&&!same(currentNotes(),session.decisions[session.topic]||blank())}
function saveNotes(){
 if(!host||!session)return false;
 const d=currentNotes(),v=d.tally.map(x=>Number(x));
 if(d.tally.some(x=>x!=='')&&(d.tally.some(x=>x==='')||v.some(x=>!Number.isInteger(x)||x<0||x>1000)||v[0]!==v[1]+v[2]+v[3])){
  status('Fill all four tally fields and make sure for + against + abstain = present, or leave all blank.');return false
 }
 if(!same(d,blank()))session.decisions[session.topic]=d;else delete session.decisions[session.topic];
 broadcast();status('Minutes saved for '+session.topic+'.');return true
}
function summary(){
 const s=session,lines=['# Council of Rome — draft proceedings summary','','Session: '+s.name,'Session opened '+s.started+' (UTC). Exported '+stamp()+'.','This report records discussion and host-entered outcomes. It does not itself promulgate law. Review it before publication.','','## Participants'];
 Object.values(s.people).forEach(p=>lines.push('- '+p.ign+' — '+p.rank));
 lines.push('','## Findings by agenda item');
 let touched=0;
 for(const b of ballotList){
  const d=s.decisions[b.id],messages=s.messages.filter(m=>m.topic===b.id);
  if(!d&&!messages.length)continue;touched++;
  lines.push('','### '+b.id+' — '+b.title,'Agenda: '+b.group);
  if(asratu(b))lines.push('Electorate: Asratu adherents; separate from Catholic canon law.');
  if(d){
   if(asratu(b))lines.push('- Asratu vote result: '+d.result);else lines.push('- Episcopal result: '+d.result,'- Papal action: '+d.papal);
   if(d.tally.every(x=>x!==''))lines.push('- Tally: '+fields.map((f,i)=>f.toLowerCase()+' '+d.tally[i]).join(', '));
   if(d.note)lines.push('- Host notes or amendment: '+d.note.replace(/\n/g,'\n  '));
  }else lines.push('- No decision recorded.');
  if(messages.length){
   lines.push('- Discussion: '+messages.length+' message(s).');
   let highlighted=messages.filter(m=>m.highlight),chosen=highlighted.length?highlighted:messages.slice(-2);
   lines.push(highlighted.length?'  Selected remarks:':'  Recent remarks for review:');
   for(const m of chosen)lines.push('  - '+m.ign+': '+m.text.replace(/\n/g,' '));
  }
 }
 if(!touched)lines.push('No decisions or discussions recorded.');
 let remaining=ballotList.filter(b=>!s.decisions[b.id]||['Pending','Deferred','Amended — further vote needed'].includes(s.decisions[b.id].result));
 lines.push('','## Business carried forward',remaining.length+' of '+ballotList.length+' ballot items were unresolved or unrecorded at this sitting. They remain on the standing agenda.',remaining.map(b=>b.id).join(', '),'','## Publication','Review the wording, amendments, tallies and papal decisions before adding confirmed Catholic articles to the Decretum. Asratu propositions are separately adopted, if at all, by their own adherents. Roster Discord handles and the full transcript are omitted. Review discussion excerpts for any personal details.');
 return lines.join('\n')+'\n'
}
function download(name,content,type){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function copy(value){try{await navigator.clipboard.writeText(value);status('Copied.')}catch{status('Copy was unavailable. Select the text and copy it manually.')}}
$('roomForm').onsubmit=e=>{e.preventDefault();start(false)};
$('roomHost').onclick=()=>start(true);
$('roomCopyInvite').onclick=()=>copy($('roomInvite').value);
$('roomMessageForm').onsubmit=e=>{
 e.preventDefault();if(!ready){status('You are not connected.');return}
 const t=clean($('roomMessage').value,1000);if(!t)return;
 if(host)append('host',t);else safeSend(conn,{type:'chat',text:t});
 $('roomMessage').value='';
};
select.onchange=()=>{
 if(!host||!session)return;
 if(unsaved()&&!saveNotes()){select.value=session.topic;return}
 session.topic=select.value;loadNotes();broadcast();
};
$('roomSave').onclick=saveNotes;
$('roomExport').onclick=()=>{if(host&&session&&(!unsaved()||saveNotes())){$('roomSummary').value=summary();$('roomSummaryWrap').hidden=false;status('Summary ready to review. Nothing was published.')}};
$('roomTranscript').onclick=()=>{if(host&&session&&(!unsaved()||saveNotes()))download('Council-of-Rome-private-transcript.json',JSON.stringify({...session,ballots:ballotList},null,2),'application/json')};
$('roomCopySummary').onclick=()=>copy($('roomSummary').value);
$('roomDownloadSummary').onclick=()=>download('Council-of-Rome-summary.md',$('roomSummary').value,'text/markdown;charset=utf-8');
$('roomLeave').onclick=()=>{
 if(host&&session){
  if(!confirm('End the room for everyone? Export the minutes first if you need them.'))return;
  for(const c of links.values())safeSend(c,{type:'end'});
 }
 reset();history.replaceState(null,'',location.pathname+location.search+'#room');status('Room closed.');
};
window.addEventListener('beforeunload',e=>{if(host&&ready&&session){e.preventDefault();e.returnValue=''}});
window.prepareRoom=id=>{
 if(!peer&&!busy){const code=id.startsWith('room/')?codeFrom(id):'';if(code)$('roomCode').value=code}
};
window.prepareRoom(location.hash.slice(1));
})();