const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=require('node:path').join(__dirname,'..'),app=fs.readFileSync(root+'/app.js','utf8'),sw=fs.readFileSync(root+'/sw.js','utf8');
function fn(name){const start=app.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=app.indexOf('\n',start);return app.slice(start,app.slice(start,end).endsWith('}')?end:app.indexOf('\n}',start)+2)}
let count=0;async function test(name,f){await f();count++;console.log('PASS',name)}
const events={},added=[],deleted=[],fetched=[],stored=[],scope='https://example.test/retouch/';
let claim=0,skip=0,hit=null;
const worker=vm.createContext({URL,Request,self:{registration:{scope},clients:{claim:async()=>claim++},skipWaiting:async()=>skip++,addEventListener:(name,f)=>events[name]=f},caches:{open:async()=>({addAll:async requests=>added.push(...requests),match:async()=>hit,put:async(...a)=>stored.push(a)}),keys:async()=>['retouch-v103','retouch-v104','retouch-v105','retouch-v106','retouch-v107','retouch-v108','retouch-v109','retouch-v110','retouch-v111','retouch-v112','retouch-v113','retouch-v114','retouch-v115','retouch-v116','retouch-v117','retouch-v118','retouch-v119','retouch-v120','retouch-v121','retouch-v122','retouch-v123','retouch-v124','retouch-v125','retouch-v126','retouch-v127','retouch-model-mediapipe-20250304-v1','another-app'],delete:async key=>deleted.push(key)},fetch:async r=>{fetched.push(r);return {ok:true,clone(){return this}}}});
vm.runInContext(sw,worker);
function event(name,props={}){let promise;events[name]({...props,waitUntil:p=>promise=p,respondWith:p=>promise=p});return promise}
const snapshot={source:{},mask:new Float32Array([0,.5]),layers:[{name:'a',visible:true,opacity:.5,indices:new Uint32Array([1]),deltas:new Int16Array([1,2,3])}],settings:{mode:'wrinkle',strength:'50'},cloneSource:null,cloneOffset:null};
const update=vm.createContext({});
vm.runInContext(fn('equalPixels')+'\n'+fn('matchesUpdateSnapshot'),update);
function matches(a,b){update.a=a;update.b=b;return vm.runInContext('matchesUpdateSnapshot(a,b)',update)}
function copy(s){return {...s,mask:s.mask.slice(),settings:{...s.settings},layers:s.layers.map(l=>({...l,indices:l.indices.slice(),deltas:l.deltas.slice()}))}}
(async()=>{
 await test('install fetches fresh versioned shell, never auto-skips waiting',async()=>{await event('install');assert.equal(added.length,6);assert.ok(added.every(r=>r.cache==='reload'));assert.equal(skip,0)});
 await test('filter worker is installed and served from the offline shell',async()=>{assert.ok(added.some(r=>r.url===scope+'filter-worker.js'));hit={ok:true,tag:'worker'};const r=await event('fetch',{request:{method:'GET',url:scope+'filter-worker.js'}});assert.equal(r.tag,'worker');hit=null});
 await test('activation deletes only old shell caches and claims clients',async()=>{await event('activate');assert.deepEqual(deleted,['retouch-v103','retouch-v104','retouch-v105','retouch-v106','retouch-v107','retouch-v108','retouch-v109','retouch-v110','retouch-v111','retouch-v112','retouch-v113','retouch-v114','retouch-v115','retouch-v116','retouch-v117','retouch-v118','retouch-v119','retouch-v120','retouch-v121','retouch-v122','retouch-v123','retouch-v124','retouch-v125','retouch-v126']);assert.equal(claim,1)});
 await test('waiting worker activates only on explicit update message',async()=>{assert.equal(event('message',{data:{type:'other'}}),undefined);await event('message',{data:{type:'RETOUCH_ACTIVATE_UPDATE'}});assert.equal(skip,1)});
 await test('navigation query uses canonical shell offline, unrelated paths bypass',async()=>{hit={ok:true,tag:'shell'};const r=await event('fetch',{request:{method:'GET',mode:'navigate',url:scope+'?launch=1'}});assert.equal(r.tag,'shell');assert.equal(event('fetch',{request:{method:'GET',mode:'navigate',url:scope+'other'}}),undefined);assert.equal(event('fetch',{request:{method:'GET',url:scope+'app.js?other=1'}}),undefined)});
 await test('cached unsuccessful response is not reused; model cache gets healthy response',async()=>{hit={ok:false};const request={method:'GET',url:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'};assert.equal((await event('fetch',{request})).ok,true);assert.equal(stored.length,1);const before=fetched.length;hit={ok:true};await event('fetch',{request});assert.equal(fetched.length,before)});
 await test('snapshot verifies mask, settings, layers, clone source and image identity',()=>{assert.equal(matches(snapshot,copy(snapshot)),true);for(const edit of [v=>v.mask[1]=.9,v=>v.settings.strength='75',v=>v.layers[0].deltas[1]=5,v=>v.layers[0].visible=false,v=>v.cloneSource={x:1,y:0},v=>v.source={}]){const v=copy(snapshot);edit(v);assert.equal(matches(snapshot,v),false)}assert.equal(matches(null,{source:null}),true);assert.equal(matches(null,{source:{}}),false)});
 function clientCase({saved=snapshot,current=copy(snapshot),waiting=true,activated=false,storageFails=false}={}){
  const button={},status={},body={},messages=[],session=new Map();let reloads=0,saves=0;
  const x=vm.createContext({original:current.source,down:false,projectLoading:false,autoZoneBusy:false,document:{body},$:id=>id==='pwaApply'?button:status,setTimeout:()=>5,clearTimeout(){},saveProject:async()=>{saves++;return saved},currentUpdateState:()=>current,location:{reload(){reloads++}},sessionStorage:{setItem:(k,v)=>{if(storageFails)throw Error('storage');session.set(k,v)},removeItem:k=>session.delete(k)}});
  x.registration={waiting:waiting?{postMessage:m=>messages.push(m)}:null};
  vm.runInContext('let pwaRegistration=registration,pwaUpdating=false,pwaActivated='+activated+',pwaActivationRequested=false,pwaUpdateSnapshot=null,pwaActivateTimer=null;'+['equalPixels','matchesUpdateSnapshot','pwaStatus','refreshUpdateButton','finishPwaUpdate','reloadUpdatedApp'].map(fn).join('\n')+'\nasync '+fn('applyPwaUpdate'),x);
  return {x,body,button,status,messages,session,counts:()=>({reloads,saves}),run:s=>vm.runInContext(s,x)};
 }
 await test('update refuses activation after failed project save',async()=>{const t=clientCase({saved:false});await t.run('applyPwaUpdate()');assert.equal(t.messages.length,0);assert.equal(t.body.inert,false);assert.equal(t.counts().reloads,0)});
 await test('update activates after verified save and marks session before reload',async()=>{const t=clientCase();await t.run('applyPwaUpdate()');assert.equal(t.messages[0].type,'RETOUCH_ACTIVATE_UPDATE');assert.equal(t.body.inert,true);assert.equal(t.counts().reloads,0);t.run('pwaActivated=true;reloadUpdatedApp()');assert.equal(t.counts().reloads,1);assert.equal(t.session.get('retouch-restore-after-update'),'1')});
 await test('updates with changed project or failed session marker do not reload',async()=>{const current=copy(snapshot),t=clientCase({current});await t.run('applyPwaUpdate()');current.mask[1]=.8;t.run('pwaActivated=true;reloadUpdatedApp()');assert.equal(t.counts().reloads,0);assert.equal(t.body.inert,false);const q=clientCase({activated:true,storageFails:true});await q.run('applyPwaUpdate()');assert.equal(q.counts().reloads,0);assert.equal(q.body.inert,false)});
 await test('startup restores saved autosave session on ordinary reload and respects opt-out',async()=>{
  for(const [enabled,marker,flag,existing,expected] of [[null,true,false,false,1],[true,true,false,false,1],[false,true,false,false,0],[true,false,false,false,0],[false,false,true,false,1],[true,true,false,true,0]]){
   let restores=0;const controls={};
   const x=vm.createContext({$:id=>controls[id]??(controls[id]={}),localStorage:{getItem:()=>enabled===null?null:String(enabled)},sessionStorage:{getItem:()=>flag?'1':null,removeItem(){}},readSessionMarker:()=>marker?{}:null,original:existing?{}:null,restoreProject:async()=>{restores++},applyPwaUpdate(){},checkPwaUpdate(){},checkPwaDiagnostics(){},window:{addEventListener(){}},navigator:{},pwaStatus(){}});
   vm.runInContext('async '+fn('initPwa'),x);await vm.runInContext('initPwa()',x);assert.equal(restores,expected);
  }
 });
 console.log(count+' checks passed');
})().catch(err=>{console.error(err);process.exitCode=1});
