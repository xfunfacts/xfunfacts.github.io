const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const raw=fs.readFileSync('assets/js/script.js','utf8').split('/* B31: local, account-free')[1];assert.ok(raw);
let now=Date.parse('2027-01-01T10:00:00Z');const mem=new Map(),store={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
function put(k,v){store.setItem(k,JSON.stringify(v))}
put('ff_history',[{i:8,t:now-86400000},{i:8,t:now-10},{i:9,t:now-5},{i:0,t:now},{i:10,t:now+1000}]);
put('ff_saved',[8,9]);put('xff.quiz.v1',{games:2,answered:10,correct:8,total:80,best:{all:50},records:[{at:now-1000,score:50}]});put('xff.daily.v1',{'2026-12-31':{correct:7,played:'2026-12-31'}});
class DateMock extends Date {static now(){return now}}
const ctx={window:{localStorage:store,dispatchEvent(){}},document:{readyState:'loading',addEventListener(){}},Date:DateMock,Event:class {}};
vm.runInNewContext('/* B31: local, account-free'+raw,ctx);
const a=ctx.window.FunFactsLearning,s=()=>a.sync();
assert.equal(Object.keys(s().reads).length,2);assert.equal(s().quiz.games,2);assert.equal(s().quiz.correct,8);assert.equal(a.streak().current,2);assert.equal(s().daily['2026-12-31'],7);
a.recordFact(8);a.recordFact(8);assert.equal(Object.keys(s().reads).length,2);a.recordFact(11);assert.equal(Object.keys(s().reads).length,3);
put('xff.quiz.v1',{games:3,answered:15,correct:12,total:120,best:{all:50},records:[{at:now,score:40}]});a.activity();assert.equal(s().quiz.games,3);assert.equal(s().quiz.correct,12);assert.equal(s().quiz.best,50);
const backup=a.exportData();assert.throws(()=>a.importData({...backup,progress:{...backup.progress,reads:{bad:now}}}));assert.equal(Object.keys(s().reads).length,3);
a.reset();assert.equal(Object.keys(s().reads).length,0);assert.equal(s().quiz.games,0);assert.equal(Object.keys(s().daily).length,0);assert.equal(JSON.parse(store.getItem('xff.quiz.v1')).games,3);assert.equal(a.savedIds().length,2);
now+=1000;a.recordFact(12);assert.equal(Object.keys(s().reads).length,1);put('ff_saved',[12]);a.importData(backup);assert.equal(Object.keys(s().reads).length,3);assert.equal(a.savedIds().length,3);
put('xff.quiz.v1',{games:4,answered:20,correct:16,total:160,best:{all:50},records:[{at:now+1,score:40}]});now+=2;a.activity();assert.equal(s().quiz.games,4);assert.equal(s().quiz.correct,16);
assert.equal(a.measure([8,9,100],s().reads).read,2);
console.log('B31 core migration, ID dedup, streak, quiz delta, daily, validated backup and safe reset PASS');
