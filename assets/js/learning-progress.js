/* B31 dashboard, loaded only on /my-progress/. */
(()=>{
'use strict';
const root=document.getElementById('ff-learning-dashboard'),api=window.FunFactsLearning,pages=window.FunFactsPages;if(!root)return;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const link=(label,href,cls='ff-btn ff-btn--tint')=>{const a=el('a',label,cls);a.href=href;return a};
const button=(label,fn,cls='ff-btn ff-btn--tint')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b};
const fmt=n=>Number(n).toLocaleString(), pct=(a,b)=>b?Math.round(a*100/b):0;
const section=(heading,desc)=>{const s=el('section',undefined,'ff-learning-section');s.append(el('h2',heading));if(desc)s.append(el('p',desc,'ff-learning-muted'));return s};
const row=(title,value)=>{const n=el('div',undefined,'ff-learning-stat');n.append(el('strong',value),el('span',title));return n};
const grid=(...items)=>{const n=el('div',undefined,'ff-learning-grid');n.append(...items);return n};
const activityMsg=el('p','','ff-learning-status');activityMsg.role='status';
let data=null,query='',limit=12,queued=false;
const facts=()=>data?.facts||[], ids=()=>facts().map(f=>f.id), read=(s,id)=>Object.prototype.hasOwnProperty.call(s.reads,id);
const meter=(label,href,m)=>{const n=el('div',undefined,'ff-learning-meter');const top=el('div',undefined,'ff-learning-meter__top');top.append(link(label,href,'ff-learning-textlink'),el('span',fmt(m.read)+' / '+fmt(m.total)+' · '+m.percent+'%'));const p=el('progress');p.max=m.total||1;p.value=m.read;p.setAttribute('aria-label',label+' progress');n.append(top,p);return n};
const queue=()=>{if(!queued){queued=true;queueMicrotask(()=>{queued=false;paint()})}};
function renderCollections(s,container,focus=false){
 const coll=data?.collections||[];const filtered=coll.filter(c=>c.title.toLowerCase().includes(query.toLowerCase()));
 filtered.sort((a,b)=>{const aa=api.measure(a.members,s.reads),bb=api.measure(b.members,s.reads);return Number(bb.read>0&&bb.read<bb.total)-Number(aa.read>0&&aa.read<aa.total)||bb.percent-aa.percent||a.title.localeCompare(b.title)});
 container.replaceChildren(...filtered.slice(0,limit).map(c=>meter(c.title,'/collections/'+c.slug+'/',api.measure(c.members,s.reads))));
 if(!filtered.length)container.append(el('p','No matching collections.'));
 if(filtered.length>limit)container.append(button('Show more collections',()=>{limit+=12;renderCollections(s,container,true)}));
 if(focus){const b=container.querySelector('button');if(b)b.focus()}
}
function paint(){
 if(!api){root.textContent='Learning progress is temporarily unavailable. Reload the page to try again.';return}
 const s=api.sync(),f=facts(),ss=api.savedIds(),days=api.streak(s),m=data?api.measure(ids(),s.reads):null,readCount=Object.keys(s.reads).length;
 root.replaceChildren();
 const warning=api.warning();if(warning)root.append(el('p',warning,'ff-learning-warning'));
 if(activityMsg.textContent)root.append(activityMsg);
 const overview=section('Your learning journey','Opening a fact page counts as exploring it once. Reading history, quizzes and first Daily Challenge results available on this browser are included.');
 overview.append(grid(row('Unique facts explored',fmt(readCount)),row('Current catalog explored',m?m.percent+'%':'—'),row('Facts left to explore',m?fmt(m.total-m.read):'—'),row('Saved facts',fmt(ss.length))));
 if(m)overview.append(meter('All published facts','/random-fun-facts/',m));
 else overview.append(el('p','The current catalog is unavailable. Your personal totals remain intact.','ff-learning-warning'),button('Retry catalog',loadCatalog));
 root.append(overview);
 const next=section('Continue learning','Pick up where you left off.');
 const choices=el('div',undefined,'ff-learning-actions');
 const unseen=f.find(v=>!read(s,v.id));choices.append(link('Explore next unread fact',unseen?'/'+unseen.slug+'/':'/random-fun-facts/','ff-btn ff-btn--primary'));
 const active=data?.collections?.find(c=>c.members.some(id=>read(s,id))&&c.members.some(id=>!read(s,id)));
 if(active){const unread=active.members.find(id=>!read(s,id)),article=f.find(x=>x.id===unread);if(article)choices.append(link('Continue '+active.title,'/'+article.slug+'/'));choices.append(link('Open collection','/collections/'+active.slug+'/'))}
 else choices.append(link('Explore collections','/collections/'));
 const suggested=Object.keys(data?.topics||{}).filter(t=>t!=='fun-facts-for-kids').map(t=>[t,api.measure(f.filter(x=>x.topics.includes(t)).map(x=>x.id),s.reads)]).filter(([,p])=>p.total>0).sort((a,b)=>a[1].percent-b[1].percent)[0];
 choices.append(link(suggested?'Quiz: '+data.topics[suggested[0]]:'Play a Quiz','/quiz/'+(suggested?'?topic='+encodeURIComponent(suggested[0]):'')),link('Daily Quiz Challenge','/daily-challenge/'),link('Saved facts','/saved/'));next.append(choices);root.append(next);
 const topic=section('Progress by topic','A fact can belong to more than one topic. The overall count is never duplicated.');
 if(data){const list=el('div',undefined,'ff-learning-list');for(const [k,label] of Object.entries(data.topics)){const m=api.measure(f.filter(x=>x.topics.includes(k)).map(x=>x.id),s.reads);list.append(meter(label,'/'+k+'/',m))}topic.append(list)}
 else topic.append(el('p','Topic progress will appear when the catalog is available.'));root.append(topic);
 const collection=section('Collection progress','Your progress reflects the current published members of each collection.');
 if(data){const list=el('div',undefined,'ff-learning-list'),label=el('label','Find a collection','ff-learning-muted'),search=el('input');search.type='search';search.id='ff-learning-collection-search';label.htmlFor=search.id;search.placeholder='Search collections';search.value=query;search.addEventListener('input',()=>{query=search.value;limit=12;renderCollections(s,list)});const total=data.collections.filter(c=>c.members.every(id=>read(s,id))).length;collection.append(el('p',fmt(total)+' of '+fmt(data.collections.length)+' collections completed.'),label,search,list);renderCollections(s,list)}else collection.append(el('p','Collection data is unavailable.'));root.append(collection);
 const quiz=section('Quiz performance','Completed regular quiz games only. First Daily Challenge scores are tracked separately.');
 quiz.append(grid(row('Games completed',fmt(s.quiz.games)),row('Answers submitted',fmt(s.quiz.answered)),row('Correct answers',fmt(s.quiz.correct)),row('Accuracy',pct(s.quiz.correct,s.quiz.answered)+'%'),row('Total points',fmt(s.quiz.points)),row('Best game',fmt(s.quiz.best)+' pts')),link('Play a Quiz','/quiz/'));
 const daily=Object.values(s.daily);quiz.append(el('h3','Daily Quiz Challenge'),grid(row('Challenges completed',fmt(daily.length)),row('Accuracy',pct(daily.reduce((a,b)=>a+b,0),daily.length*10)+'%'),row('Best first result',fmt(daily.reduce((a,b)=>Math.max(a,b),0)*10)+' pts')),link('Play Daily Challenge','/daily-challenge/'));root.append(quiz);
 const streak=section('Learning streak & milestones','A learning day is recorded when you explore a fact or finish a quiz. Days use UTC for consistency with Daily Challenge.');
 streak.append(grid(row('Current streak',fmt(days.current)+' days'),row('Longest streak',fmt(days.longest)+' days'),row('Active learning days',fmt(s.days.length))));
 const badges=el('div',undefined,'ff-learning-badges');for(const [title,done] of [['First Fact',readCount>=1],['Curious Explorer · 10 facts',readCount>=10],['Knowledge Seeker · 50 facts',readCount>=50],['Fact Master · 100 facts',readCount>=100],['Quiz Starter · 1 game',s.quiz.games>=1],['Quiz Explorer · 10 games',s.quiz.games>=10],['3-day streak',days.longest>=3],['7-day streak',days.longest>=7],['First Daily Challenge',daily.length>=1],['First Collection',!!data?.collections.some(c=>c.members.every(id=>read(s,id)))]]){const b=el('span',(done?'✓ ':'')+title,'ff-learning-badge'+(done?' is-earned':''));b.setAttribute('aria-label',title+(done?' earned':' not yet earned'));badges.append(b)}streak.append(badges);root.append(streak);
 const backup=section('Manage your progress','Progress stays in this browser. Download a backup before switching devices or clearing browser data. Import replaces learning progress and merges Saved facts. Existing Quiz and Daily Challenge histories are not deleted.');
 const input=el('input');input.type='file';input.accept='.json,application/json';input.hidden=true;
 function message(t){activityMsg.textContent=t;if(!activityMsg.isConnected)root.prepend(activityMsg);activityMsg.scrollIntoView({block:'nearest'})}
 input.addEventListener('change',async()=>{const file=input.files?.[0];input.value='';if(!file)return;try{if(file.size>5*1024*1024)throw Error('Backup exceeds 5 MB');const backup=JSON.parse(await file.text());api.validateBackup(backup);if(!window.confirm('Replace learning progress with this backup and merge saved facts?'))return;api.importData(backup);message('Learning backup imported. '+api.warning());queue()}catch(e){message('Import failed: '+e.message)}});
 const actions=el('div',undefined,'ff-learning-actions');actions.append(button('Export progress',()=>{try{const blob=new Blob([JSON.stringify(api.exportData(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='xfunfacts-learning-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Backup exported.')}catch(e){message('Export failed: '+e.message)}}),button('Import progress',()=>input.click()),button('Reset learning progress',()=>{if(window.confirm('Reset only My Learning Progress? Saved facts and existing Quiz and Daily Challenge histories will be kept.')){api.reset();message('Learning progress reset. '+api.warning());queue()}},'ff-btn ff-btn--secondary'));backup.append(actions,input);root.append(backup);
}
function loadCatalog(){if(!pages?.progressCatalog){paint();return}pages.progressCatalog({collections:true,links:true}).then(d=>{data=d;paint()}).catch(()=>{data=null;paint()})}
window.addEventListener('xff-learning',queue);window.addEventListener('storage',e=>{if([api?.KEY,'ff_saved','xff.quiz.v1','xff.daily.v1'].includes(e.key))queue()});window.addEventListener('pageshow',queue);
paint();loadCatalog();
})();
