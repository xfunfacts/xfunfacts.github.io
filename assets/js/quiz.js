/* B18 Quiz: four choices only, native and link sharing; no server score verification. */
(() => {
'use strict';
const $=id=>document.getElementById(id), panel=$('quiz-panel'), overview=$('quiz-overview'), note=$('quiz-note');
const KEY='xff.quiz.v1', RKEY='xff.quiz.completed.v3', topics={'all':'Random Quiz','science-nature':'Science & Nature','space':'Space','places':'Places','people-history':'People & History','culture-life':'Culture & Life','animals':'Animals','fun-facts-for-kids':'Fun Facts For Kids'};
const KIDS='fun-facts-for-kids';
const ordinary=Object.keys(topics).filter(t=>t!=='all'&&t!==KIDS);
for(const t of ordinary)topics[KIDS+':'+t]='Kids: '+topics[t];
const isKidsScope=s=>s===KIDS||ordinary.some(t=>s===KIDS+':'+t);
function requestedKidsScope(){try{const s=new URL(location.href).searchParams.get('topic');return isKidsScope(s)?s:''}catch{return ''}}
const collectionScopes=new Map();
const requestedCollection=(()=>{try{const slug=new URL(location.href).searchParams.get('collection');return slug&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&slug.length<=100?'collection:'+slug:''}catch{return ''}})();
const entryScope=requestedCollection||requestedKidsScope();
const isCollectionScope=s=>collectionScopes.has(s);
function registerCollections(data){
 if(data?.version!==1||!data.collections||typeof data.collections!=='object')return;
 for(const [slug,row] of Object.entries(data.collections)){
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>100||typeof row.title!=='string'||!Array.isArray(row.members)||!Number.isInteger(row.count)||row.count<5)continue;
  const key='collection:'+slug;
  collectionScopes.set(key,new Set(row.members.map(String)));topics[key]=row.title;
 }
}
function visibleTopics(){
 return Object.entries(topics).filter(([t])=>requestedCollection?t===requestedCollection:entryScope?isKidsScope(t):!t.includes(':'));
}
function inScope(q,scope){
 if(scope==='all')return true;
 if(isCollectionScope(scope))return collectionScopes.get(scope).has(String(q.post_id));
 if(isKidsScope(scope)){
  const actual=q.kidsTopics||q.topics;
  return actual.includes(KIDS)&&(scope===KIDS||actual.includes(scope.split(':')[1]));
 }
 return q.topics.includes(scope);
}
const RANKS=[{min:100,icon:'🏆',name:'Fun Facts Master',range:'100%'},{min:80,icon:'🌟',name:'Excellent',range:'80–99%'},{min:60,icon:'👏',name:'Great Job',range:'60–79%'},{min:40,icon:'👍',name:'Good Effort',range:'40–59%'},{min:0,icon:'💪',name:'Keep Learning',range:'0–39%'}];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{}}catch{return {}}};
let state=read();if(!state||typeof state!=='object'||Array.isArray(state))state={};
state.cycles=state.cycles||{};state.last=state.last||{};state.records=Array.isArray(state.records)?state.records:[];state.best=state.best||{};state.total=Number(state.total)||0;state.correct=Number(state.correct)||0;state.answered=Number(state.answered)||0;state.streak=Number(state.streak)||0;state.maxStreak=Number(state.maxStreak)||0;
function persist(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch{note.textContent='Your browser could not save quiz history.'}}
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const rankInfo=p=>RANKS.find(r=>p>=r.min)||RANKS[RANKS.length-1];
const rank=p=>{const r=rankInfo(p);return r.icon+' '+r.name};
const pct=(right,count)=>count?Math.floor(right/count*100):0;
let bank=[], game=null, challenge=null, currentScope=entryScope||'all', currentCount=5;
const btn=(title,id,primary=false)=>'<button type="button" id="'+id+'" class="ff-btn '+(primary?'ff-btn--primary':'ff-btn--tint')+'">'+title+'</button>';
const factURL=q=>{
 const url='https://xfunfacts.github.io/'+encodeURIComponent(q.slug)+'/';
 return isKidsScope(game?.scope)&&inScope(q,game.scope)?url+'?kids='+encodeURIComponent(game.scope):url;
};
// Seed the same-origin child tab before navigation. This also works while a
// previously cached article script does not yet recognize the kids query parameter.
function openScopedFact(event){
 if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 const a=event.target?.closest?.('a[href]');if(!a||a.target!=='_blank')return;
 let url;try{url=new URL(a.href,location.href)}catch{return}
 const scope=url.searchParams.get('kids');
 if(url.origin!==location.origin||!isKidsScope(scope)||!/^\/[a-z0-9-]+\/$/.test(url.pathname))return;
 let child;
 try{
  child=window.open('about:blank','_blank');
  if(!child)return;
  child.sessionStorage.setItem('ff_scope',scope);
  child.opener=null;
  child.location.replace(url.href);
  event.preventDefault();
 }catch{try{child?.close()}catch{}}
}
panel?.addEventListener?.('click',openScopedFact);
const quizURL=()=>{let u=new URL(location.href);u.search='';u.hash='';const scope=game?.scope||currentScope;if(isCollectionScope(scope))u.searchParams.set('collection',scope.slice(11));else if(isKidsScope(scope))u.searchParams.set('topic',scope);return u};
const scrollToQuiz=el=>{if(el?.scrollIntoView)el.scrollIntoView({block:'start',behavior:'auto'})};
function scoreStats(){
 const acc=pct(state.correct,state.answered);
 return '<div class="quiz-stats">'+[['Total points',state.total],['Accuracy',acc+'%'],['Best streak',state.maxStreak],['Games played',state.games||0]].map(([k,v])=>'<div class="quiz-stat"><strong>'+esc(v)+'</strong><span>'+k+'</span></div>').join('')+'</div>';
}
function history(){
 if(!state.records.length)return '<p class="quiz-note">No completed games yet.</p>';
 return '<ul class="quiz-history">'+state.records.slice(0,10).map(r=>'<li><strong>'+esc(topics[r.scope]||'Challenge')+'</strong>'+(r.mode==='unlimited'?' · Unlimited':'')+' · '+esc(r.correct)+'/'+esc(r.count)+' · '+esc(r.score)+' pts · '+esc(rank(pct(r.correct,r.count)))+'</li>').join('')+'</ul>';
}
function rankGuide(){return '<details class="quiz-ranks" open><summary>Achievement ranks</summary><div class="quiz-rank-list">'+RANKS.map(r=>'<div><span aria-hidden="true">'+r.icon+'</span><strong>'+r.name+'</strong><small>'+r.range+'</small></div>').join('')+'</div></details>'}
function achievementPanel(){overview.innerHTML='<h2>Your achievements</h2>'+scoreStats()+rankGuide()+'<h3>Recent games</h3>'+history()}
const pools=new Map(), questionIds=new Map();
function installBank(rows){
 bank=rows;pools.clear();scopeIds.clear();questionIds.clear();
 // Preserve the original find() semantics even if an invalid bank repeats an ID.
 for(const q of bank)if(!questionIds.has(q.id))questionIds.set(q.id,q);
}
function pool(scope){
 if(!pools.has(scope))pools.set(scope,scope==='all'?bank:bank.filter(q=>inScope(q,scope)));
 return pools.get(scope);
}
function refreshCounts(){
 const scope=$('quiz-topic').value;syncCycles();const n=pool(scope).length;let select=$('quiz-count');for(const opt of select.options)opt.disabled=opt.value==='unlimited'?n===0:Number(opt.value)>n;
 if(select.selectedOptions[0]?.disabled)select.value=n?([5,10,20].find(x=>x<=n)||'unlimited'):'';
 $('quiz-start').disabled=!n||!select.value;
 const unseen=n-usedIn(scope).size;
 const message=select.value==='unlimited'?'No question limit. A new cycle begins when all questions have been explored.':n<20?'Some round sizes are unavailable.':'';
 $('quiz-available').innerHTML='<span class="quiz-availability-counts"><span><strong>'+n.toLocaleString('en-US')+'</strong> questions available</span><span><strong>'+unseen.toLocaleString('en-US')+'</strong> unseen in this cycle</span></span>'+(message?'<span class="quiz-availability-message">'+esc(message)+'</span>':'');
 const b=state.best[$('quiz-topic').value+':'+select.value];$('quiz-best').textContent=b===undefined?'No personal best for this round yet.':'Personal best: '+b+' points';
}
function bankCounts(){
 const items=visibleTopics().map(([k,v])=>[k==='all'?'Total questions':v,pool(k).length]);
 return '<div class="quiz-stats" aria-label="Quiz question bank">'+items.map(([k,v])=>'<div class="quiz-stat"><strong>'+v.toLocaleString('en-US')+'</strong><span>'+esc(k)+'</span></div>').join('')+'</div>';
}
function setup(clear=true){
 if(clear)clearResult();game=null;overview.hidden=false;
 panel.innerHTML='<h2>Choose your quiz</h2>'+bankCounts()+'<div class="quiz-fields"><label>Topic<select id="quiz-topic">'+visibleTopics().map(([k,v])=>'<option value="'+k+'">'+esc(v)+' ('+pool(k).length.toLocaleString('en-US')+')</option>').join('')+'</select></label><label>Questions<select id="quiz-count"><option>5</option><option>10</option><option>20</option><option value="unlimited">∞ Unlimited</option></select></label></div><p id="quiz-available" class="quiz-note"></p><p id="quiz-best" class="quiz-note"></p><div class="quiz-actions">'+btn('Start Quiz','quiz-start',true)+'</div>';
 $('quiz-topic').value=visibleTopics().some(([k])=>k===currentScope)?currentScope:(entryScope||'all');$('quiz-count').value=String(currentCount);
 $('quiz-topic').onchange=refreshCounts;$('quiz-count').onchange=refreshCounts;
 $('quiz-start').onclick=()=>{const v=$('quiz-count').value;start($('quiz-topic').value,v==='unlimited'?v:Number(v))};
 achievementPanel();refreshCounts();
 if(clear)scrollToQuiz(panel);
}
// Persist questions seen in every applicable scope. Only the next displayed question is drawn.
const scopeIds=new Map();
function idsIn(scope){
 if(!scopeIds.has(scope))scopeIds.set(scope,new Set(pool(scope).map(q=>q.id)));
 return scopeIds.get(scope);
}
function usedIn(scope){
 const ids=idsIn(scope);
 return new Set(Array.isArray(state.cycles[scope])?state.cycles[scope].filter(id=>ids.has(id)):[]);
}
function questionScopes(q){
 const scopes=['all',...q.topics.filter(t=>ordinary.includes(t))];
 for(const s of [KIDS,...ordinary.map(t=>KIDS+':'+t)])if(inScope(q,s))scopes.push(s);
 for(const s of collectionScopes.keys())if(inScope(q,s))scopes.push(s);
 return scopes;
}
function markSeen(q){
 for(const scope of questionScopes(q)){
  const used=usedIn(scope);
  if(used.size===idsIn(scope).size)used.clear();
  used.add(q.id);state.cycles[scope]=[...used];state.last[scope]=q.id;
 }
}
function syncCycles(){
 const latest=read();
 if(latest.cycleVersion===2){state.cycles=latest.cycles||{};state.last=latest.last||{};state.cycleVersion=2}
 if(state.cycleVersion===2)return;
 // Preserve existing progress; old versions reserved whole rounds in advance.
 const known=new Set(Object.values(state.cycles).filter(Array.isArray).flat());
 for(const scope of Object.keys(topics)){
  state.cycles[scope]=[...idsIn(scope)].filter(id=>known.has(id));
 }
 state.cycleVersion=2;
}
function draw(scope,n,exclude=[]){
 syncCycles();
 const available=pool(scope),ids=idsIn(scope),picked=[],blocked=new Set(exclude);
 for(let j=0;j<n;j++){
  let used=usedIn(scope);
  if(used.size===ids.size){used.clear();state.cycles[scope]=[]}
  let remaining=available.filter(q=>!used.has(q.id)&&!blocked.has(q.id));
  if(!remaining.length)break;
  // When a topic restarts, prefer questions still unseen in the Random cycle.
  if(scope!=='all'){
   const allUsed=usedIn('all'),fresh=remaining.filter(q=>!allUsed.has(q.id));
   if(fresh.length)remaining=fresh;
  }
  const notLast=remaining.filter(q=>q.id!==state.last[scope]&&q.id!==state.last.all);
  if(notLast.length)remaining=notLast;
  const q=remaining[Math.floor(Math.random()*remaining.length)];
  markSeen(q);picked.push(q);blocked.add(q.id);
 }
 persist();return picked;
}
function start(scope,n,selected=null){
 const unlimited=n==='unlimited'&&!selected;
 if(!Object.hasOwn(topics,scope)||(!selected&&!unlimited&&(![5,10,20].includes(n)||pool(scope).length<n))||(unlimited&&!pool(scope).length))return;
 if(selected&&(!Array.isArray(selected)||!selected.length))return;
 clearResult();currentScope=scope;currentCount=selected?([5,10,20].includes(n)?n:'unlimited'):n;overview.hidden=true;
 game={scope,n:unlimited?null:n,unlimited,items:selected||draw(scope,1),i:0,score:0,results:[],challenge:selected?challenge:null,done:false,streak:0};
 renderQuestion();
}
function renderQuestion(){
 const model=game,position=game.i,row=game.items[position];
 if(!Array.isArray(row.answers)){
  panel.innerHTML='<p role="status">Loading question…</p>';
  hydrateQuestion(row).then(q=>{
   if(game!==model||game.done||game.i!==position)return;
   game.items[position]=q;renderQuestion();
  }).catch(()=>{
   if(game!==model||game.done||game.i!==position)return;
   panel.innerHTML='<p role="status">Question could not load.</p>'+btn('Try again','quiz-question-retry',true)+btn('Choose another quiz','quiz-question-back');
   $('quiz-question-retry').onclick=renderQuestion;$('quiz-question-back').onclick=setup;
  });
  return;
 }
 const q=row,options=shuffle(q.answers.map((a,i)=>({a,i}))),counter='Question '+(game.i+1)+(game.unlimited?' · Unlimited':' of '+game.n);
 panel.innerHTML='<div class="quiz-bar"><span>'+counter+'</span><span>'+game.score+' pts</span></div>'+(game.unlimited?'<p class="quiz-note quiz-unlimited-state">'+game.results.length+' answered · '+game.streak+' correct in a row</p>':'<progress class="quiz-progress" value="'+game.i+'" max="'+game.n+'"></progress>')+'<h2 id="quiz-question" tabindex="-1">'+esc(q.question)+'</h2><div class="quiz-options">'+options.map((o,j)=>'<button class="quiz-option" data-answer="'+o.i+'"><span class="quiz-letter">'+String.fromCharCode(65+j)+'</span><span>'+esc(o.a)+'</span></button>').join('')+'</div><div id="quiz-feedback" aria-live="polite"></div>'+(game.unlimited?'<div class="quiz-actions quiz-finish-row">'+btn('Finish & View Results','quiz-finish')+'</div>':'');
 $('quiz-question').focus({preventScroll:true});
 scrollToQuiz(panel);
 panel.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>answer(q,Number(b.dataset.answer)));
 if(game.unlimited)$('quiz-finish').onclick=()=>{if(!game.results.length){setup();return}finish()};
}
function answer(q,selected){
 if(game.done||game.results.length>game.i||q!==game.items[game.i]||!Number.isInteger(selected)||selected<0||selected>3)return;
 const right=selected===q.correct;if(right){game.score+=10;game.streak++;state.streak++;state.maxStreak=Math.max(state.maxStreak,state.streak)}else{game.streak=0;state.streak=0}
 game.results.push({q,selected,right});
 panel.querySelectorAll('[data-answer]').forEach(b=>{b.disabled=true;if(Number(b.dataset.answer)===q.correct)b.classList.add('correct');else if(Number(b.dataset.answer)===selected)b.classList.add('wrong')});
 panel.querySelector('.quiz-bar span:last-child').textContent=game.score+' pts';
 const progress=panel.querySelector('progress');if(progress)progress.value=game.i+1;
 const s=panel.querySelector('.quiz-unlimited-state');if(s)s.textContent=game.results.length+' answered · '+game.streak+' correct in a row';
 $('quiz-feedback').innerHTML='<div class="quiz-feedback '+(right?'is-correct':'is-wrong')+'"><strong>'+(right?'Correct! +10 points':'Not quite. Correct answer: '+esc(q.answers[q.correct]))+'</strong><p>'+esc(q.explanation)+'</p><a href="'+factURL(q)+'" target="_blank" rel="noopener">Read this fact</a></div><div class="quiz-actions">'+btn(!game.unlimited&&game.i===game.n-1?'See results':'Next question','quiz-next',true)+'</div>';
 $('quiz-next').onclick=()=>nextQuestion();
}
function nextQuestion(){
 if(game.done||game.results.length!==game.i+1)return;
 game.i++;
 if(!game.unlimited&&game.i===game.n){finish();return}
 if(!game.challenge){const next=draw(game.scope,1,game.unlimited?[]:game.items.map(q=>q.id))[0];if(!next){finish();return}game.items.push(next)}
 renderQuestion();
}
// Keep completed rounds separate from accumulated stats. Restoring never awards points again.
function routeChallenge(){try{return new URL(location.href).searchParams.get('challenge')||(entryScope?'topic='+entryScope:'')}catch{return ''}}
function resultStores(){const stores=[];try{if(typeof sessionStorage!=='undefined')stores.push(sessionStorage)}catch{}try{if(typeof localStorage!=='undefined')stores.push(localStorage)}catch{}return stores}
function clearResult(){for(const store of resultStores()){try{store.removeItem(RKEY)}catch{}}}
function savedResult(){
 for(const store of resultStores()){try{const r=JSON.parse(store.getItem(RKEY));if(r&&r.v===3&&r.route===routeChallenge()&&Array.isArray(r.questions)&&Array.isArray(r.answers)&&r.answers.length&&Object.hasOwn(topics,r.scope))return r}catch{}}
 return null;
}
function saveResult(extra=''){
 if(!game?.done||!game.results.length)return;
 const questions=[],index=new Map(),answers=[];
 for(const r of game.results){
   // Store one question snapshot per distinct ID, not a duplicate for every unlimited answer.
   if(!index.has(r.q.id)){index.set(r.q.id,questions.length);questions.push(r.q)}
   answers.push([index.get(r.q.id),r.selected,r.right?1:0])
 }
 const snapshot={v:3,route:routeChallenge(),scope:game.scope,mode:game.unlimited?'unlimited':game.challenge?'challenge':'fixed',n:game.n,friend:game.challenge?.score??null,questions,answers,extra,at:Date.now()};
 for(const store of resultStores()){try{store.setItem(RKEY,JSON.stringify(snapshot))}catch{}}
}
function restoreResult(){
 const r=savedResult();if(!r)return false;
 try{
   if(!r.answers.every(a=>Array.isArray(a)&&Number.isInteger(a[0])&&r.questions[a[0]]&&Array.isArray(r.questions[a[0]].answers)&&r.questions[a[0]].answers.length===4&&Number.isInteger(a[1])&&a[1]>=0&&a[1]<4&&(a[2]===0||a[2]===1)))return false;
   const results=r.answers.map(a=>({q:r.questions[a[0]],selected:a[1],right:a[2]===1}));
   currentScope=r.scope;currentCount=r.mode==='unlimited'?'unlimited':[5,10,20].includes(r.n)?r.n:'unlimited';
   game={scope:r.scope,n:r.n,unlimited:r.mode==='unlimited',items:results.map(x=>x.q),i:results.length,score:results.filter(x=>x.right).length*10,results,challenge:r.mode==='challenge'?{score:r.friend}:null,done:true,streak:0};
   renderResult(r.extra);return true;
 }catch{clearResult();return false}
}
function finish(){
 if(game.done||!game.results.length)return;
 game.done=true;const count=game.results.length,right=game.results.filter(r=>r.right).length,percent=pct(right,count),label=rank(percent),key=game.scope+':'+(game.unlimited?'unlimited':count);
 state.total+=game.score;state.answered+=count;state.correct+=right;state.games=(state.games||0)+1;state.best[key]=Math.max(state.best[key]||0,game.score);
 state.records.unshift({scope:game.scope,count,mode:game.unlimited?'unlimited':game.challenge?'challenge':'fixed',score:game.score,correct:right,rank:label,at:Date.now()});state.records=state.records.slice(0,100);syncCycles();persist();
 saveResult();renderResult();scrollToQuiz(panel);
}
function renderResult(extra=''){
 const count=game.results.length,right=game.results.filter(r=>r.right).length,percent=pct(right,count);
 const comparison=game.challenge?'<p class="quiz-comparison"><strong>'+(game.score>game.challenge.score?'You beat the challenge!':game.score===game.challenge.score?'You tied the challenge!':'Your friend scored higher.')+'</strong> · Friend: '+game.challenge.score+' pts</p>':'';
 const badge=rankInfo(percent);
 panel.innerHTML='<div class="quiz-result"><div class="quiz-result-rank"><div class="quiz-medal" aria-hidden="true">'+badge.icon+'</div><div><p class="quiz-note">'+(game.unlimited?'Unlimited quiz complete':'Quiz complete')+'</p><h2>'+badge.name+'</h2></div></div><div class="quiz-score-row"><div class="quiz-score"><strong>'+game.score+'</strong><span>/ '+count*10+' pts</span></div><p class="quiz-score-meta">'+count+' questions answered</p></div>'+comparison+'</div><div class="quiz-stats quiz-round-stats">'+[['Correct',right],['Incorrect',count-right],['Accuracy',percent+'%']].map(([k,v])=>'<div class="quiz-stat"><strong>'+v+'</strong><span>'+k+'</span></div>').join('')+'</div><div class="quiz-actions quiz-result-actions">'+btn('Play Again','quiz-again',true)+btn('Choose Topic','quiz-other')+btn('Review Mistakes','quiz-review')+btn('Share Score','quiz-share')+btn(count>100?'Challenge Last 20':'Challenge Friends','quiz-challenge')+'</div>'+(count>100?'<p class="quiz-note">For long rounds, the challenge uses the last 20 answers.</p>':'')+'<div id="quiz-extra" aria-live="polite"></div>';
 $('quiz-again').onclick=()=>{if(bank.length)start(currentScope,currentCount);else note.textContent='The question bank is still loading. Please try again.'};$('quiz-other').onclick=()=>{if(bank.length)setup();else note.textContent='The question bank is still loading. Please try again.'};
 function review(){saveResult('review');$('quiz-extra').innerHTML='<div class="quiz-review"><h3>Incorrect answers</h3>'+ (game.results.filter(r=>!r.right).map(({q,selected})=>'<article><strong>'+esc(q.question)+'</strong><p>Your answer: '+esc(q.answers[selected])+'<br>Correct: '+esc(q.answers[q.correct])+'</p><p>'+esc(q.explanation)+'</p><a href="'+factURL(q)+'" target="_blank" rel="noopener">Read this fact</a></article>').join('')||'<p>Perfect round! No incorrect answers.</p>')+'</div>'}
 $('quiz-review').onclick=()=>{review();scrollToQuiz($('quiz-extra'))};
 $('quiz-share').onclick=()=>{share(false);scrollToQuiz($('quiz-extra'))};$('quiz-challenge').onclick=()=>{share(true);scrollToQuiz($('quiz-extra'))};
 overview.hidden=false;achievementPanel();
 if(extra==='score')share(false);else if(extra==='challenge')share(true);else if(extra==='review')review();
}
function b64url(v){return btoa(v).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function unb64(v){return atob(v.replace(/-/g,'+').replace(/_/g,'/'))}
function challengeResults(){return game.results.length>100?game.results.slice(-20):game.results}
function challengeLink(results=challengeResults()){
 const url=quizURL(),ids=results.map(r=>r.q.id);
 if(!ids.length||ids.length>100||ids.some(id=>!/^[a-f0-9]{24}$/.test(id)))throw Error('Invalid challenge questions');
 const packed=b64url(ids.join('').match(/../g).map(x=>String.fromCharCode(parseInt(x,16))).join(''));
 const data={v:2,ids:packed,n:ids.length,score:results.filter(r=>r.right).length*10,scope:game.scope};
 url.searchParams.set('challenge',b64url(JSON.stringify(data)));return url.href;
}
async function copy(text){
 // Invoke clipboard immediately from the user's click, before opening another tab.
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true}}catch{}
 try{let t=document.createElement('textarea');t.value=text;t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.focus();t.select();let ok=document.execCommand('copy');t.remove();return ok}catch{return false}
}
function shareLinks(text,url){
 const msg=text+' '+url,e=encodeURIComponent;
 return [['X','https://twitter.com/intent/tweet?text='+e(text)+'&url='+e(url)],['Threads','https://www.threads.com/intent/post?text='+e(msg)],['WhatsApp','https://wa.me/?text='+e(msg)],['Telegram','https://t.me/share/url?url='+e(url)+'&text='+e(text)]];
}
function emailLinks(msg){const e=encodeURIComponent,s=e('xFunFacts Quiz'),b=e(msg);return [['Gmail','https://mail.google.com/mail/?view=cm&fs=1&su='+s+'&body='+b],['Outlook','https://outlook.live.com/mail/0/deeplink/compose?subject='+s+'&body='+b],['Email app','mailto:?subject='+s+'&body='+b]]}
function appleMobileDevice(){
 try{return /iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)}catch{return false}
}
function mobileDevice(){
 try{return !/Windows/i.test(navigator.userAgent||'')&&(/Android/i.test(navigator.userAgent||'')||appleMobileDevice()||navigator.userAgentData?.mobile===true)}catch{return false}
}
function mobileShare(){return mobileDevice()&&typeof navigator.share==='function'}
function shareAnchor(name,url,id=''){
 return '<a class="ff-btn ff-btn--tint" '+(id?'id="'+id+'" ':'')+(url.startsWith('mailto:')?'':'target="_blank" rel="noopener noreferrer" ')+'href="'+esc(url)+'">'+esc(name)+'</a>'
}
function achievementImage(c,right,count,score){
 if(!c)return;
 const ink='#14193a',cream='#fff8ec',white='#ffffff',yellow='#ffd23f',blue='#2659ec',badge=rankInfo(pct(right,count));
 function box(x,y,w,h,r,color){c.fillStyle=color;if(typeof c.roundRect==='function'){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}else c.fillRect(x,y,w,h)}
 c.fillStyle=cream;c.fillRect(0,0,1080,630);
 box(40,43,1004,554,30,ink);box(28,31,1004,554,30,ink);box(34,37,992,542,24,white);
 box(61,64,938,83,18,ink);c.fillStyle=white;c.textAlign='left';c.font='bold 43px "DM Sans",sans-serif';c.fillText('xFunFacts Quiz',91,119);
 box(62,175,416,340,18,yellow);
 c.textAlign='center';c.font='106px "Apple Color Emoji","Segoe UI Emoji",sans-serif';c.fillStyle=ink;c.fillText(badge.icon,270,305);
 c.font='bold 46px "DM Sans",sans-serif';c.fillText(badge.name,270,388,370);
 c.font='bold 27px "DM Sans",sans-serif';c.fillText(pct(right,count)+'% accuracy',270,445);
 c.fillStyle=ink;c.font='bold 100px "DM Sans",sans-serif';c.fillText(String(score),744,320,470);
 c.font='bold 31px "DM Sans",sans-serif';c.fillText('POINTS / '+count*10,744,367,455);
 box(532,401,420,78,15,blue);c.fillStyle=white;c.font='bold 35px "DM Sans",sans-serif';c.fillText(right+' / '+count+' correct',742,452,390);
 c.fillStyle=ink;c.font='29px "DM Sans",sans-serif';c.fillText('xfunfacts.github.io/quiz/',530,557,920);
}
function share(isChallenge){
 saveResult(isChallenge?'challenge':'score');
 let results=isChallenge?challengeResults():game.results,count=results.length,right=results.filter(r=>r.right).length,score=right*10,label=rank(pct(right,count)),url;
 try{url=isChallenge?challengeLink(results):quizURL().href}catch{ $('quiz-extra').textContent='Challenge link could not be created. Please use Share Score.';return}
 const text=(isChallenge?'Can you beat my xFunFacts Quiz score? ':'I played xFunFacts Quiz! ')+label+' · '+score+' points · '+right+'/'+count+' correct.';
 const msg=text+' '+url,linkHtml=shareLinks(text,url).map(([name,href])=>shareAnchor(name,href)).join(''),onMobile=mobileDevice(),isMobile=mobileShare(),onIOS=appleMobileDevice();
 const facebook='https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url);
 const emailHtml=emailLinks(msg).map(([name,href])=>shareAnchor(name,href)).join('');
 const messenger=onMobile?btn('Messenger','quiz-messenger'):shareAnchor('Messenger','https://www.messenger.com/','quiz-messenger');
 $('quiz-extra').innerHTML='<section class="quiz-share-panel"><div class="quiz-section-heading"><h3>'+(isChallenge?'Challenge Friends':'Share Score')+'</h3><button type="button" class="quiz-close" id="quiz-close-share" aria-label="Close sharing">×</button></div><p class="quiz-share-summary">'+esc(label)+' · '+score+' pts · '+right+'/'+count+' correct'+(isChallenge?' · Challenge link ready.':'.')+'</p><div class="quiz-actions quiz-share-primary">'+(isMobile?btn('Share to apps','quiz-native',true):'')+btn('Copy text & link','quiz-copy',!isMobile)+'</div><div class="quiz-share-group"><h4>Social & messaging</h4><div class="quiz-share-grid">'+shareAnchor('Facebook',facebook,'quiz-facebook')+messenger+linkHtml+btn('Email','quiz-email')+'</div><p class="quiz-share-hint">'+(onMobile?(isMobile?'Messenger: choose Messenger in your phone’s share menu. ':'Messenger: copy the message, then open the app. '):'Messenger: choose a chat and paste the copied message. ')+'Facebook: paste the copied score into your post.</p><div id="quiz-email-options" class="quiz-email-options" hidden><p>Choose your email service:</p><div class="quiz-share-grid">'+emailHtml+'</div><p class="quiz-note">If your service opens the inbox, paste the copied message into a new email.</p></div><p id="quiz-share-status" class="quiz-share-status" role="status"></p></div><div class="quiz-share-group"><h4>Achievement image</h4><canvas id="quiz-canvas" class="quiz-share-card" width="1080" height="630" aria-label="Quiz achievement image"></canvas><img id="quiz-png-preview" class="quiz-share-card" width="1080" height="630" alt="Quiz achievement image" hidden><div class="quiz-image-actions">'+btn(onIOS?'Save image':'Download PNG','quiz-image')+'<button type="button" id="quiz-copy-image" class="ff-btn ff-btn--tint" hidden>Copy image</button><button type="button" id="quiz-native-image" class="ff-btn ff-btn--tint" hidden>Share image</button></div><p id="quiz-image-status" class="quiz-share-status" role="status"></p></div><details id="quiz-share-message" class="quiz-message"><summary>View share text & link</summary><textarea id="quiz-share-text" aria-label="Ready-to-share text and link" readonly rows="3">'+esc(msg)+'</textarea></details><p class="quiz-share-hint quiz-share-disclaimer">Scores are not server-verified.</p></section>';
 const canvas=$('quiz-canvas'),c=canvas.getContext('2d');
 achievementImage(c,right,count,score);
 // Capture the current panel. A stale async callback must never update a later round's UI.
 const statusNode=$('quiz-share-status'),status=v=>{if(statusNode)statusNode.textContent=v},imageStatusNode=$('quiz-image-status'),imageStatus=v=>{if(imageStatusNode)imageStatusNode.textContent=v},messageDetails=$('quiz-share-message');
 const revealMessage=()=>{if(messageDetails)messageDetails.open=true};
 const copyMsg=async()=>{const ok=await copy(msg);if(!ok)revealMessage();status(ok?'Copied. Paste into your preferred app.':'Select and copy the prepared text from View share text & link.');return ok};
 $('quiz-copy').onclick=copyMsg;
 $('quiz-close-share').onclick=()=>{saveResult();$('quiz-extra').innerHTML='';$('quiz-share').focus({preventScroll:true});scrollToQuiz(panel)};
 $('quiz-share-text').onclick=()=>$('quiz-share-text').select();
 $('quiz-facebook').onclick=()=>{copy(text).then(ok=>{if(!ok)revealMessage();status(ok?'Score copied. Paste it into your Facebook post. The link is attached.':'Facebook opens with the link. Copy the prepared text and paste it into your post.')})};
 $('quiz-email').onclick=()=>{const e=$('quiz-email-options');e.hidden=!e.hidden};
 const imageButton=$('quiz-native-image'),copyImageButton=$('quiz-copy-image'),saveButton=$('quiz-image'),preview=$('quiz-png-preview');
 const filename='xfunfacts-quiz-score.png';let file=null,blob=null,pngData='';
 // Prepare everything before the tap so the iOS share sheet retains user activation.
 try{
   pngData=canvas.toDataURL('image/png');
   if(!pngData.startsWith('data:image/png;base64,'))throw Error('PNG not available');
   preview.src=pngData;preview.hidden=false;canvas.hidden=true;
   const bytes=Uint8Array.from(atob(pngData.split(',')[1]),c=>c.charCodeAt(0));
   blob=new Blob([bytes],{type:'image/png'});
   try{file=new File([blob],filename,{type:'image/png'})}catch{}
 }catch{}
 const canShareFile=()=>{try{return !!(isMobile&&file&&navigator.canShare?.({files:[file]}))}catch{return false}};
 if(canShareFile())imageButton.hidden=false;
 try{if(blob&&navigator.clipboard?.write&&typeof ClipboardItem==='function')copyImageButton.hidden=false}catch{}
 const downloadPng=()=>{
   let objectUrl=null,a=null;
   try{
     if(!pngData.startsWith('data:image/png;base64,'))throw Error('PNG unavailable');
     if(blob&&typeof URL.createObjectURL==='function')try{objectUrl=URL.createObjectURL(blob)}catch{}
     a=document.createElement('a');a.download=filename;a.href=objectUrl||pngData;
     document.body.append(a);a.click();
     imageStatus(onMobile?'Download requested. Check your browser’s Downloads or Files. You can also touch and hold the image above.':'Download requested. Check your browser’s Downloads.');
   }catch{imageStatus(onMobile?'Touch and hold the image above to save it, or use Share image.':'Image download unavailable. Try Copy image.')}
   finally{if(a)a.remove();if(objectUrl)setTimeout(()=>URL.revokeObjectURL(objectUrl),60000)}
 };
 const manualSave=()=>{if(!pngData.startsWith('data:image/png;base64,')){imageStatus('Image unavailable. Open Share Score again to regenerate it.');return}imageStatus('Touch and hold the image above, then choose Save Image or Save to Photos.')};
 saveButton.onclick=async()=>{
   if(!onIOS){downloadPng();return}
   if(!canShareFile()){manualSave();return}
   try{
     // Share only the PNG file: including score text or a URL can hide Save Image.
     imageStatus('Choose Save Image or Save to Files in the menu.');
     await navigator.share({files:[file]});
     imageStatus('Returned from the save menu. If you saved the image, look in Photos or Files.');
   }catch(e){if(e.name==='AbortError'){imageStatus('Save canceled. Tap Save image to try again.')}else manualSave()}
 };
 copyImageButton.onclick=async()=>{try{if(!blob)throw Error();await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);imageStatus('Image copied. Paste into a message or post that accepts images.')}catch{imageStatus('Copy image is not supported here. Use '+(onIOS?'Save image.':'Download PNG.'))}};
 const messengerFallback=async()=>{const ok=await copy(msg);if(!ok)revealMessage();status(ok?'Message copied. Open the Messenger app, choose a chat and paste it.':'Open Messenger manually and paste the text from View share text & link.')};
 const native=async(withImage=false,messengerOnly=false)=>{const report=withImage?imageStatus:status;try{
   if(!isMobile){status('Use the social links or download the image on desktop.');return}
   // Supply both text and a recognized URL so mobile sharing extensions can
   // accept the link. The OS chooses the available apps and what each receives.
   const payload={title:'xFunFacts Quiz',text,url};
   if(withImage){if(!canShareFile()){report('Image sharing is unavailable. Use '+(onIOS?'Save image.':'Download PNG.'));return}payload.files=[file]}
   await navigator.share(payload);report('Returned from the share menu. You can share again.')
 }catch(e){if(e.name!=='AbortError'){if(messengerOnly)await messengerFallback();else report(withImage?'Image sharing was unavailable. Use '+(onIOS?'Save image.':'Download PNG.'):'Sharing unavailable. Use Copy text & link or the social buttons.')}}};
 $('quiz-messenger').onclick=()=>{if(onMobile)return isMobile?native(false,true):messengerFallback();return copy(msg).then(ok=>{if(!ok)revealMessage();status(ok?'Message copied. In Messenger choose a chat and paste it.':'Copy the prepared text and paste it into Messenger.')})};
 if(isMobile)$('quiz-native').onclick=()=>native(false);imageButton.onclick=()=>native(true);
}
function decodeChallenge(raw){
 if(!raw||raw.length>3000)throw Error('Invalid challenge');
 const d=JSON.parse(unb64(raw));let ids;
 if(d.v===1&&Array.isArray(d.ids)&&[5,10,20].includes(d.ids.length)&&new Set(d.ids).size===d.ids.length)ids=d.ids;
 else if(d.v===2&&Number.isInteger(d.n)&&d.n>=1&&d.n<=100&&typeof d.ids==='string'){
   const bytes=unb64(d.ids);if(bytes.length!==d.n*12)throw Error('Invalid questions');
   const hex=Array.from(bytes,x=>x.charCodeAt(0).toString(16).padStart(2,'0')).join('');ids=hex.match(/.{24}/g)
 }else throw Error('Invalid version');
 if(!Number.isInteger(d.score)||d.score<0||d.score>ids.length*10||d.score%10!==0||!Object.hasOwn(topics,d.scope))throw Error('Invalid score');
 const questions=ids.map(id=>questionIds.get(id));if(questions.some(q=>!q||!inScope(q,d.scope)||(requestedCollection?d.scope!==requestedCollection:entryScope&&!isKidsScope(d.scope))))throw Error('Questions unavailable');
 return {...d,ids,questions};
}
function parseChallenge(){
 let raw=new URL(location.href).searchParams.get('challenge');if(!raw)return;
 try{const d=decodeChallenge(raw);
 challenge=d;panel.innerHTML='<h2>Challenge from a friend</h2><p>Beat '+d.score+' points in '+d.ids.length+' questions.</p><div class="quiz-actions">'+btn('Accept challenge','quiz-accept',true)+btn('Choose my own quiz','quiz-decline')+'</div>';
 $('quiz-accept').onclick=()=>start(d.scope,d.ids.length,d.questions);$('quiz-decline').onclick=setup;
 }catch{note.textContent='This challenge is invalid or some questions are no longer available.'}
}
// Keep answer content out of the first request; canonical bank is an integrity fallback.
let quizManifest=null,fullQuestionBank=null;
const questionParts=new Map();
const validQuestion=q=>q&&Array.isArray(q.answers)&&q.answers.length===4&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4&&typeof q.question==='string'&&typeof q.explanation==='string';
function fetchBank(){
 if(!fullQuestionBank)fullQuestionBank=fetch('/quiz/questions.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json()}).catch(e=>{fullQuestionBank=null;throw e});
 return fullQuestionBank;
}
async function loadQuizBank(){
 if(!globalThis.crypto?.subtle)return fetchBank();
 try{
  const r=await fetch('/quiz/manifest.json',{cache:'no-cache'});if(!r.ok)throw Error();
  const m=await r.json();
  if(m.version!==1||!Array.isArray(m.rows)||!Array.isArray(m.parts)||m.parts.length!==32||!m.parts.every(x=>/^[0-9a-f]{64}$/.test(x)))throw Error();
  const ids=new Set();
  const rows=m.rows.map(row=>{
   if(!Array.isArray(row)||row.length!==3||!/^[0-9a-f]{24}$/.test(row[0])||!Number.isInteger(row[1])||ids.has(row[0]))throw Error();
   ids.add(row[0]);return {id:row[0],post_id:row[1],category_override:row[2],kind:'mcq',compact:true};
  });
  quizManifest=m;return rows;
 }catch{return fetchBank()}
}
async function hydrateQuestion(row){
 if(!quizManifest)throw Error();
 try{
  const bucket=parseInt(row.id.slice(0,2),16)%32,hash=quizManifest.parts[bucket];
  if(!questionParts.has(bucket)){
   if(questionParts.size>=8)questionParts.delete(questionParts.keys().next().value);
   questionParts.set(bucket,fetch('/quiz/parts/'+bucket.toString(16).padStart(2,'0')+'.json?v='+hash,{cache:'force-cache'}).then(async r=>{
    if(!r.ok)throw Error();const bytes=await r.arrayBuffer();
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(actual!==hash)throw Error();const rows=JSON.parse(new TextDecoder().decode(bytes));return new Map(rows.map(q=>[q.id,q]));
   }).catch(e=>{questionParts.delete(bucket);throw e}));
  }
  const q=(await questionParts.get(bucket)).get(row.id);
  if(!validQuestion(q)||String(q.post_id)!==String(row.post_id))throw Error();
  return {...row,...q};
 }catch{
  const q=(await fetchBank()).find(q=>q.id===row.id&&String(q.post_id)===String(row.post_id));
  if(!validQuestion(q))throw Error();
  return {...q,...row,answers:q.answers,question:q.question,correct:q.correct,explanation:q.explanation};
 }
}
function loadQuizCatalog(){
 // Older cached shared scripts retain the original full-catalog path.
 const pages=window.FunFactsPages;
 return typeof pages?.quizCatalog==='function'?pages.quizCatalog():fetch('/facts-index.json').then(r=>{if(!r.ok)throw Error();return r.json()});
}
const restored=restoreResult();
let restoredCollection=false;
Promise.all([loadQuizBank(),loadQuizCatalog(),fetch('/quiz/collection-index.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json()}).catch(()=>null)]).then(([data,catalog,collections])=>{
 registerCollections(collections);
 if(requestedCollection&&!isCollectionScope(requestedCollection)){
  panel.innerHTML='<h2>Collection Quiz unavailable</h2><p>This collection does not currently have enough reviewed questions.</p><a href="/collections/">Browse Collections</a>';return;
 }
 const live=new Map(catalog.facts.map(f=>[String(f.id),f]));
 installBank(data.filter(q=>live.has(String(q.post_id))&&q.kind==='mcq'&&(q.compact||validQuestion(q))).map(q=>({...q,slug:live.get(String(q.post_id)).slug,kidsTopics:live.get(String(q.post_id)).topics,topics:q.category_override&&q.category_override!=='all'&&Object.hasOwn(topics,q.category_override)?[q.category_override]:live.get(String(q.post_id)).topics})));
 if(requestedCollection){
  const h=document.querySelector('.quiz-intro h1');if(h)h.textContent=topics[requestedCollection]+' Quiz';
  if(pool(requestedCollection).length<5){panel.innerHTML='<h2>Collection Quiz unavailable</h2><a href="/collections/">Browse Collections</a>';return}
  restoredCollection=restoreResult();
 }
 if(restored||restoredCollection)return;
 if(entryScope&&!requestedCollection){
  const h=document.querySelector('.quiz-intro h1');if(h)h.textContent='Fun Facts Quiz for Kids';
 }
 if(!bank.length){panel.innerHTML='<h2>Questions coming soon</h2><p>Check back when more questions have been reviewed.</p>';return}
 setup(false);parseChallenge();
}).catch(()=>{if(restored||restoredCollection){note.textContent='You can still share your results. New quizzes require a connection.';return}panel.innerHTML='<h2>Quiz could not load</h2><p><button type="button" id="quiz-retry" class="ff-btn ff-btn--primary">Try again</button></p>';$('quiz-retry').onclick=()=>location.reload()});
})();
