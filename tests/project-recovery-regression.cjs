const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n',start);return source.slice(start,source.slice(start,end).endsWith('}')?end:source.indexOf('\n}',start)+2)}
const c=vm.createContext({Uint8ClampedArray,Float32Array,Uint32Array,Int16Array,ImageData:class{constructor(data,width,height){Object.assign(this,{data,width,height})}}});
vm.runInContext(['validImageSize','validateSavedProject','writeProjectRecord'].map(fn).join('\n'),c);
const valid=()=>({version:1,w:2,h:2,original:new Uint8ClampedArray(16),mask:new Float32Array(4),layers:[{name:'a',visible:true,opacity:.5,indices:new Uint32Array([0,2]),deltas:new Int16Array([1,2,3,-1,-2,-3])}]});
function validate(v){c.data=v;return vm.runInContext('validateSavedProject(data)',c)}
let count=0;function test(name,f){f();count++;console.log('PASS',name)}
test('valid v1 project and old record without layers can be restored',()=>{assert.equal(validate(valid()).image.width,2);const v=valid();delete v.layers;assert.equal(validate(v).layers.length,0)});
test('bad dimensions, missing originals and wrong array types rejected',()=>{for(const modify of [v=>v.w=Infinity,v=>v.w=-1,v=>v.original=null,v=>v.original=new Uint8Array(16),v=>v.mask=new Float32Array(3)]){const v=valid();modify(v);assert.throws(()=>validate(v))}});
test('nonfinite and out-of-range mask rejected before replacement',()=>{for(const k of [NaN,Infinity,-.1,1.1]){const v=valid();v.mask[0]=k;assert.throws(()=>validate(v),/маски/)}});
test('layer coordinates, duplicate indices and malformed deltas rejected',()=>{for(const modify of [l=>l.indices[1]=5,l=>l.indices[1]=0,l=>l.deltas[0]=256,l=>l.deltas=new Int16Array(2),l=>l.opacity=NaN,l=>l.visible=1]){const v=valid();modify(v.layers[0]);assert.throws(()=>validate(v))}});
test('invalid clone source and offset rejected',()=>{const v=valid();v.cloneSource={x:2,y:0};assert.throws(()=>validate(v));delete v.cloneSource;v.cloneOffset={x:0,y:-2};assert.throws(()=>validate(v))});
function db(initial,failKey){
 const disk=new Map(Object.entries(initial));return {disk,transaction(){const changes=new Map();let aborted=false,scheduled=false;const tx={error:null,abort(){aborted=true;tx.onabort?.()},objectStore(){return {get(key){const req={result:disk.get(key)};queueMicrotask(()=>req.onsuccess());return req},put(value,key){if(key===failKey)throw Error('quota');changes.set(key,value);if(!scheduled){scheduled=true;queueMicrotask(()=>{if(!aborted){for(const [k,v] of changes)disk.set(k,v);tx.oncomplete()}})}}}}};return tx}};
}
async function asyncTest(name,f){await f();count++;console.log('PASS',name)}
(async()=>{
 await asyncTest('latest and previous update together, explicit backup remains intact',async()=>{const d=db({latest:'old',previous:'older',backup:'manual'});c.db=d;await vm.runInContext('writeProjectRecord(db,"latest","new")',c);assert.equal(d.disk.get('latest'),'new');assert.equal(d.disk.get('previous'),'old');assert.equal(d.disk.get('backup'),'manual');await vm.runInContext('writeProjectRecord(db,"backup","new backup")',c);assert.equal(d.disk.get('previous'),'old')});
 await asyncTest('quota failure rolls back both records',async()=>{const d=db({latest:'old',previous:'older'},'latest');c.db=d;await assert.rejects(vm.runInContext('writeProjectRecord(db,"latest","new")',c));assert.equal(d.disk.get('latest'),'old');assert.equal(d.disk.get('previous'),'older')});
 await asyncTest('failed decode closes bitmap and releases scratch canvas',async()=>{
  let closed=0;const canvas={width:0,height:0,getContext:()=>({drawImage(){throw Error('decode failure')}})};
  const x=vm.createContext({createImageBitmap:async()=>({width:2,height:2,close(){closed++}}),document:{createElement:()=>canvas},Float32Array});
  vm.runInContext(fn('validImageSize')+'\nasync '+fn('decodePhoto'),x);
  await assert.rejects(vm.runInContext('decodePhoto({})',x));assert.equal(closed,1);assert.equal(canvas.width,0);assert.equal(canvas.height,0);
 });
 await asyncTest('failed import and slower old import cannot replace active project',async()=>{
  const status={},jobs=new Map(),installs=[];
  const x=vm.createContext({$:()=>status,down:false,original:null,layers:[],mask:new Float32Array(),confirm:()=>true,saveQueue:Promise.resolve(),decodePhoto:file=>new Promise((resolve,reject)=>jobs.set(file,{resolve,reject})),installProject:next=>installs.push(next),scanIdentity(){}});
  vm.runInContext('let projectLoadEpoch=0,projectLoading=false;async '+fn('openPhoto'),x);
  const a=vm.runInContext('openPhoto("old")',x);await new Promise(r=>setImmediate(r));
  const b=vm.runInContext('openPhoto("new")',x);await new Promise(r=>setImmediate(r));
  jobs.get('new').resolve('new');await b;jobs.get('old').resolve('old');await a;assert.deepEqual(installs,['new']);
  const failed=vm.runInContext('openPhoto("bad")',x);await new Promise(r=>setImmediate(r));jobs.get('bad').reject(Error('decode'));await failed;assert.deepEqual(installs,['new']);assert.match(status.textContent,/Ошибка загрузки/);
 });
 await asyncTest('save queue serializes operations and reports allocation errors',async()=>{
  const waits=[],statuses={},image={width:1,height:1,data:new Uint8ClampedArray(4)};
  const x=vm.createContext({original:image,down:false,mask:new Float32Array(1),layers:[],cloneSource:null,cloneOffset:null,structuredClone,Uint8ClampedArray,Float32Array,captureProjectSettings:()=>({}),recordSavedSession(){},projectDB:async()=>({close(){}}),writeProjectRecord:(db,slot,data)=>new Promise(resolve=>waits.push({slot,data,resolve})),$:id=>statuses[id]??(statuses[id]={})});
  vm.runInContext('let saveQueue=Promise.resolve();'+fn('saveProject'),x);
  const a=vm.runInContext('saveProject("latest")',x),b=vm.runInContext('saveProject("backup")',x);await new Promise(r=>setImmediate(r));assert.equal(waits.length,1);waits[0].resolve();await new Promise(r=>setImmediate(r));assert.equal(waits.length,2);assert.equal(waits[1].slot,'backup');waits[1].resolve();assert.equal(await a,true);assert.equal(await b,true);
  x.structuredClone=()=>{throw Error('allocation')};assert.equal(await vm.runInContext('saveProject()',x),false);assert.match(statuses.projectStatus.textContent,/Ошибка сохранения/);
 });
 await asyncTest('recovery falls back to validated previous or backup only for latest',async()=>{
  vm.runInContext('async '+fn('readRecoverableProject'),c);
  const bad=valid();bad.w=-1;
  c.read=async key=>({latest:bad,previous:valid(),backup:valid()})[key];
  assert.equal((await vm.runInContext('readRecoverableProject(read,"latest")',c)).slot,'previous');
  c.read=async key=>({latest:bad,previous:bad,backup:valid()})[key];
  assert.equal((await vm.runInContext('readRecoverableProject(read,"latest")',c)).slot,'backup');
  await assert.rejects(vm.runInContext('readRecoverableProject(read,"previous")',c));
  c.read=async()=>undefined;assert.equal(await vm.runInContext('readRecoverableProject(read,"latest")',c),null);
 });
 console.log(count+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
