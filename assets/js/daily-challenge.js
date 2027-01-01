/* B28 Daily Challenge: separate personal history, no server-side accounts. */
(()=>{
'use strict';
const root=document.getElementById('daily-panel');if(!root)return;
const KEY='xff.daily.v1',DAY=86400000,iso=d=>new Date(d).toISOString().slice(0,10),today=()=>iso(Date.now());
const topics={'animals':'Animals','science-nature':'Science & Nature','space':'Space','places':'Places','people-history':'People & History','culture-life':'Culture & Life'};
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const add=(parent,...children)=>children.forEach(n=>parent.append(n));
const btn=(label,fn,primary=false)=>{const n=node('button',label,'ff-btn '+(primary?'ff-btn--primary':'ff-btn--tint'));n.type='button';n.onclick=fn;return n};
const link=(label,href)=>{const n=node('a',label);n.href=href;return n};
const safeDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&iso(Date.parse(d+'T00:00:00Z'))===d;
const validRecord=r=>r&&Number.isInteger(r.correct)&&r.correct>=0&&r.correct<=10&&Number.isInteger(r.seconds)&&r.seconds>=0&&r.seconds<=86400;
let volatile={},storageFailed=false,schedule,manifest,game=null,friend=null;const cache=new Map();
function read(){try{const r=JSON.parse(localStorage.getItem(KEY)||'{}');return {...volatile,...Object.fromEntries(Object.entries(r).filter(([d,v])=>safeDay(d)&&validRecord(v)))}}catch{return {...volatile}}}
function record(d,r){const latest=read();if(!latest[d]){latest[d]={...r,played:today()};volatile=latest;try{localStorage.setItem(KEY,JSON.stringify(latest))}catch{storageFailed=true}}return latest[d]}
function stats(records,now=today()){
 const dates=Object.keys(records).filter(d=>d<=now).sort(),streakDates=dates.filter(d=>records[d].played===d);let max=0,run=0,last=null;
 for(const d of streakDates){run=last&&Date.parse(d)-Date.parse(last)===DAY?run+1:1;max=Math.max(max,run);last=d}
 let current=0,cursor=records[now]?.played===now?now:iso(Date.parse(now)-DAY);while(records[cursor]?.played===cursor){current++;cursor=iso(Date.parse(cursor)-DAY)}
 const correct=dates.reduce((n,d)=>n+records[d].correct,0);return {days:dates.length,correct,current,max,average:dates.length?Math.round(correct*10/dates.length):0};
}
function clear(){root.replaceChildren();root.setAttribute('aria-live','polite')}
function title(text){root.append(node('h2',text))}
function actions(...items){const a=node('div',undefined,'daily-actions');add(a,...items);root.append(a);return a}
function status(text){root.append(node('p',text,'daily-note'))}
const url=(d,target)=>{const u=new URL('/daily-challenge/',location.origin);u.searchParams.set('date',d);if(Number.isInteger(target))u.searchParams.set('target',String(target));return u.href};
const ranks=[{min:10,icon:'🏆',name:'Fun Facts Master'},{min:8,icon:'🌟',name:'Excellent'},{min:6,icon:'👏',name:'Great Job'},{min:4,icon:'👍',name:'Good Effort'},{min:0,icon:'💪',name:'Keep Learning'}];
const rank=right=>ranks.find(r=>right>=r.min);
const timeLabel=s=>s>=60?Math.floor(s/60)+'m '+s%60+'s':s+'s';
const dateLabel=d=>new Intl.DateTimeFormat('en',{dateStyle:'long',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
function card(title,value){const n=node('div',undefined,'daily-stat');add(n,node('strong',String(value)),node('span',title));return n}
function summary(){const s=stats(read()),wrap=node('section',undefined,'daily-stats');add(wrap,card('Days played',s.days),card('Correct answers',s.correct),card('Average score',s.average+'%'),card('Current streak',s.current+' days'),card('Best streak',s.max+' days'));root.append(wrap);const badges=node('div',undefined,'daily-badges');for(const n of [3,7,30,100]){const b=node('span',(s.max>=n?'✓ ':'')+n+' days',s.max>=n?'earned':'');b.setAttribute('aria-label',n+' day badge '+(s.max>=n?'earned':'not earned'));badges.append(b)}root.append(badges)}
// History is an in-page view, not a new round. Keep an explicit return
// callback and integrate with the browser/phone Back button.
let historyView=null,historySequence=0;
const historySession=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
function restoreHistoryView(){
 const view=historyView;if(!view?.active)return;
 view.active=false;view.back();
}
function backFromHistory(){
 const view=historyView;if(!view?.active)return;
 if(view.pushed&&window.history.state?.xffDailyHistory===view.id){window.history.back();return}
 restoreHistoryView();
}
function openHistory(back,label){
 const view={back,label,active:true,pushed:false,id:historySession+'-'+(++historySequence)};
 historyView=view;
 try{window.history.pushState({xffDailyHistory:view.id},'',location.href);view.pushed=true}catch{}
 renderHistory();
}
function renderHistory(){
 const view=historyView;if(!view)return;
 clear();title('Challenge history');
 actions(btn(view.label,backFromHistory,true));summary();
 const dates=Object.keys(schedule.days).filter(d=>safeDay(d)&&d<=today()).sort().reverse(),r=read();
 if(!dates.length)status('No published challenges yet.');
 const list=node('ul',undefined,'daily-history');
 for(const d of dates){const li=node('li');add(li,link(dateLabel(d),url(d)),node('span',r[d]?r[d].correct+'/10 · '+r[d].correct*10+' pts':'Not played'));list.append(li)}
 root.append(list);root.scrollIntoView({block:'start',behavior:'instant'});
}
window.addEventListener('popstate',event=>{
 const view=historyView;if(!view)return;
 if(event.state?.xffDailyHistory===view.id){if(!view.active){view.active=true;renderHistory()}}
 else if(view.active)restoreHistoryView();
});
async function json(path){const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('Unavailable');return r.json()}
function validRef(r){return Array.isArray(r)&&r.length===4&&/^[a-f0-9]{24}$/.test(r[0])&&Number.isSafeInteger(r[1])&&/^[a-z0-9]+(?:-+[a-z0-9]+)*$/.test(r[2])&&Object.hasOwn(topics,r[3])}
function refs(d){const rows=schedule.days[d];return Array.isArray(rows)&&rows.length===10&&rows.every(validRef)&&new Set(rows.map(r=>r[0])).size===10&&new Set(rows.map(r=>r[1])).size===10&&new Set(rows.map(r=>r[3])).size===6?rows:null}
function home(d,fromHistory=false){if(!fromHistory)historyView=null;game=null;clear();title(d===today()?'Today’s challenge':dateLabel(d));status(dateLabel(d)+' · New set every day at 00:00 UTC');const r=read()[d];summary();if(!schedule.enabled){status('Daily Challenge is temporarily paused.');return}if(!safeDay(d)||d>today()||!refs(d)){status('This challenge is not available.');actions(btn('Today',()=>home(today()),true),btn('History',()=>openHistory(()=>home(d,true),d===today()?'Today’s challenge':'Back to challenge')));return}if(friend?.day===d){const c=node('div',undefined,'daily-friend');add(c,node('strong','Challenge from a friend'),node('p','Beat '+friend.target+' points in the same daily quiz.'));root.append(c)}if(r)status('First result: '+r.correct+'/10 · '+r.correct*10+' points. Practice rounds do not overwrite it.');else status('10 questions · 6 topics · 100 possible points');actions(btn(friend?.day===d?'Accept challenge':r?'Practice again':'Start challenge',()=>begin(d),true),btn('History',()=>openHistory(()=>home(d,true),d===today()?'Today’s challenge':'Back to challenge')));if(d!==today())actions(btn('Today',()=>home(today())))}
async function part(bucket){
 const hash=manifest.parts[bucket],key=bucket+':'+hash;if(!cache.has(key)){if(cache.size>=8)cache.delete(cache.keys().next().value);cache.set(key,(async()=>{const r=await fetch('/quiz/parts/'+bucket.toString(16).padStart(2,'0')+'.json?v='+hash,{cache:'force-cache'});if(!r.ok)throw Error();const bytes=await r.arrayBuffer();if(globalThis.crypto?.subtle){const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(h!==hash)throw Error()}return new Map(JSON.parse(new TextDecoder().decode(bytes)).map(q=>[q.id,q]))})().catch(e=>{cache.delete(key);throw e}))}return cache.get(key)
}
function validQuestion(q,r){return q&&q.id===r[0]&&String(q.post_id)===String(r[1])&&typeof q.question==='string'&&typeof q.explanation==='string'&&Array.isArray(q.answers)&&q.answers.length===4&&q.answers.every(a=>typeof a==='string')&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4}
async function questions(d){let rows=refs(d);if(!rows)throw Error();manifest=await json('/quiz/manifest.json');if(manifest.version!==1||!Array.isArray(manifest.parts)||manifest.parts.length!==32||!manifest.parts.every(h=>/^[0-9a-f]{64}$/.test(h))||!Array.isArray(manifest.rows))throw Error();const ids=new Map(manifest.rows.map(r=>[r[0],String(r[1])]));if(rows.some(r=>ids.get(r[0])!==String(r[1])))throw Error();let bank;try{bank=await Promise.all(rows.map(async r=>(await part(parseInt(r[0].slice(0,2),16)%32)).get(r[0])));if(bank.some((q,i)=>!validQuestion(q,rows[i])))throw Error()}catch{const full=new Map((await json('/quiz/questions.json')).map(q=>[q.id,q]));bank=rows.map(r=>full.get(r[0]));if(bank.some((q,i)=>!validQuestion(q,rows[i])))throw Error()}return bank.map((q,i)=>({...q,slug:rows[i][2],topic:rows[i][3]}))}
async function begin(d){historyView=null;clear();title('Loading challenge…');try{const qs=await questions(d);game={day:d,qs,i:0,answers:[],started:Date.now(),locked:false,target:friend?.day===d?friend.target:null};showQuestion()}catch{clear();title('Challenge unavailable');status('Some questions may have changed or the network is unavailable. Please try again.');actions(btn('Try again',()=>begin(d),true),btn('Back',()=>home(d)))}}
function showQuestion(){const g=game,q=g.qs[g.i];clear();g.locked=false;title('Question '+(g.i+1)+' of 10');const p=node('progress');p.max=10;p.value=g.i;p.setAttribute('aria-label','Challenge progress');root.append(p);status(topics[q.topic]);root.append(node('h3',q.question,'daily-question'));const choice=node('div',undefined,'daily-choices');q.answers.forEach((a,i)=>choice.append(btn(String.fromCharCode(65+i)+'. '+a,()=>answer(i))));root.append(choice);root.scrollIntoView({block:'start',behavior:'instant'});choice.querySelector('button')?.focus({preventScroll:true})}
function answer(selected){const g=game;if(g.locked)return;g.locked=true;const q=g.qs[g.i],right=selected===q.correct;g.answers.push({selected,right});root.querySelectorAll('.daily-choices button').forEach((b,i)=>{b.disabled=true;if(i===q.correct)b.classList.add('daily-correct');else if(i===selected)b.classList.add('daily-wrong')});root.querySelector('progress').value=g.i+1;const feedback=node('div',undefined,'daily-feedback');add(feedback,node('strong',right?'Correct!':'Correct answer: '+q.answers[q.correct]),node('p',q.explanation),link('Read this fact','/'+encodeURIComponent(q.slug)+'/'));root.append(feedback);const next=btn(g.i===9?'See result':'Next question',()=>{if(g.i===9)finish();else{g.i++;showQuestion()}},true);actions(next);next.focus({preventScroll:true});next.scrollIntoView({block:'center',behavior:'instant'})}
function finish(){
 const g=game;if(!g||g.answers.length!==10)return;
 if(!g.completed){
  const correct=g.answers.filter(a=>a.right).length,seconds=Math.max(0,Math.min(86400,Math.round((Date.now()-g.started)/1000))),already=!!read()[g.day],first=record(g.day,{correct,seconds});
  g.completed={correct,seconds,savedText:already?'Practice round · First score: '+first.correct*10+' pts':storageFailed?'Result saved for this visit only. Browser storage is unavailable.':'First result saved.'};
  try{window.FunFactsLearning?.activity()}catch{}
 }
 renderResult(g,g.completed);
}
function renderResult(g,details){
 game=g;
 const {correct,seconds,savedText}=details,score=correct*10,badge=rank(correct);
 clear();
 const result=node('section',undefined,'quiz-result daily-result-card');
 const rankRow=node('div',undefined,'quiz-result-rank'),medal=node('div',badge.icon,'quiz-medal'),heading=node('div');
 medal.setAttribute('aria-hidden','true');
 add(heading,node('p','Challenge complete!','quiz-note'),node('h2',badge.name));add(rankRow,medal,heading);
 const scoreRow=node('div',undefined,'quiz-score-row'),scoreBox=node('div',undefined,'quiz-score');
 add(scoreBox,node('strong',String(score)),node('span','/ 100 pts'));
 add(scoreRow,scoreBox,node('p',dateLabel(g.day),'quiz-score-meta'));
 add(result,rankRow,scoreRow,node('p',correct+'/10 correct · '+score+' points','daily-score-line'));
 if(Number.isInteger(g.target)){const c=node('p',undefined,'quiz-comparison');add(c,node('strong',score>g.target?'You beat the challenge!':score===g.target?'You tied the challenge!':'Your friend scored higher.'),document.createTextNode(' · Friend: '+g.target+' pts'));result.append(c)}
 root.append(result);
 const round=node('section',undefined,'quiz-stats quiz-round-stats daily-round-stats');
 for(const [label,value] of [['Correct',correct],['Incorrect',10-correct],['Accuracy',score+'%'],['Time',timeLabel(seconds)]]){const el=node('div',undefined,'quiz-stat');add(el,node('strong',String(value)),node('span',label));round.append(el)}
 root.append(round);
 const saved=node('p',savedText,'daily-save-note');root.append(saved);
 const controls=node('div',undefined,'quiz-actions quiz-result-actions daily-result-actions');
 const again=btn('Play Again',()=>begin(g.day),true),reviewButton=btn('Review Mistakes',()=>review(g)),scoreButton=btn('Share Score',()=>share(g,correct,false,scoreButton)),challengeButton=btn('Challenge Friends',()=>share(g,correct,true,challengeButton)),historyButton=btn('History',()=>openHistory(()=>renderResult(g,details),'Back to result')),browse=link('Explore more quizzes','/quiz/');
 browse.className='ff-btn ff-btn--tint';
 add(controls,again,reviewButton,scoreButton,challengeButton,historyButton,browse);root.append(controls);
 const extra=node('div',undefined,'daily-extra');extra.id='daily-extra';extra.setAttribute('aria-live','polite');root.append(extra);
 root.append(node('h3','Daily Challenge progress','daily-progress-heading'));summary();
 root.scrollIntoView({block:'start',behavior:'instant'});
}
function review(g){const r=node('section',undefined,'daily-review');r.id='daily-review';let count=0;g.qs.forEach((q,i)=>{if(g.answers[i].right)return;count++;const a=node('article');add(a,node('h3',q.question),node('p','Your answer: '+q.answers[g.answers[i].selected]),node('p','Correct: '+q.answers[q.correct]),node('p',q.explanation),link('Read this fact','/'+encodeURIComponent(q.slug)+'/'));r.append(a)});if(!count)r.append(node('p','Perfect round!'));const extra=root.querySelector('#daily-extra');if(!extra)return;extra.replaceChildren(r);r.scrollIntoView({block:'start'})}
async function share(g,correct,isChallenge,button){
 const extra=root.querySelector('#daily-extra');if(!extra)return;
 const loading=node('p','Loading sharing…');extra.replaceChildren(loading);extra.scrollIntoView({block:'start'});
 const score=correct*10,badge=rank(correct),label=badge.icon+' '+badge.name,href=url(g.day,isChallenge?score:undefined);
 const text=(isChallenge?'Can you beat my xFunFacts Daily Quiz Challenge score? ':'I played the xFunFacts Daily Quiz Challenge! ')+dateLabel(g.day)+' · '+score+' points · '+correct+'/10 correct.';
 try{
  const {renderQuizShare}=await import('/assets/js/quiz-sharing.js?v=20261231-ui1');
  if(game!==g||!loading.isConnected)return;
  renderQuizShare(extra,{isChallenge,right:correct,count:10,score,label,badge,url:href,text,title:'xFunFacts Daily Quiz Challenge',path:'/daily-challenge/',onClose:()=>{button.focus({preventScroll:true});root.scrollIntoView({block:'start'})}});
  extra.scrollIntoView({block:'start'});
 }catch{if(loading.isConnected)extra.textContent='Sharing could not load. Please try again.'}
}
json('/quiz/daily-schedule.json').then(s=>{if(s.version!==1||s.timezone!=='UTC'||typeof s.enabled!=='boolean'||!s.days||typeof s.days!=='object')throw Error();schedule=s;const params=new URL(location.href).searchParams,chosen=params.get('date'),target=params.get('target');if(safeDay(chosen)&&chosen<=today()&&target!==null&&/^(?:[0-9]0|100|0)$/.test(target))friend={day:chosen,target:Number(target)};home(safeDay(chosen)&&chosen<=today()?chosen:today())}).catch(()=>{clear();title('Daily Challenge unavailable');actions(btn('Try again',()=>location.reload(),true));root.append(link('Play regular Quiz','/quiz/'))});
})();
