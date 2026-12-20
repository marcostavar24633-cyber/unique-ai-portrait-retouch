const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Worker:Thread}=require('node:worker_threads');
const root=require('node:path').join(__dirname,'..'),app=fs.readFileSync(root+'/app.js','utf8'),worker=fs.readFileSync(root+'/filter-worker.js','utf8');
function fn(name,source=app){const i=source.indexOf('function '+name+'(');assert.ok(i>=0,name);const e=source.indexOf('\n',i);return source.slice(i,source.slice(i,e).endsWith('}')?e:source.indexOf('\n}',i)+2)}
let n=0;async function test(name,check){await check();n++;console.log('PASS',name)}
const names=['buildCorrection','buildTone','buildRgbFrequencyLow','frequencyRadius'];
const sourceFns=names.map(name=>fn(name)).join('\n');
const pure=vm.createContext({});vm.runInContext(sourceFns,pure);
function fixture(){
 const controls={mode:{value:'frequency'},adaptiveWrinkle:{checked:true},autoCircles:{checked:true},tone:{value:'0'},texture:{value:'50'},frequencyScale:{value:'100'},strength:{value:'60'},status:{textContent:''}};
 const created=[],timers=new Map();let seq=0,renders=0,saves=0;
 class Worker{constructor(path){this.path=path;this.terminated=0;created.push(this)}postMessage(data,transfer){this.data=data;this.transfer=transfer}terminate(){this.terminated++}}
 const original={width:1000,height:1000,data:new Uint8ClampedArray(4000000)};
 original.data[0]=42;
 const ctx=vm.createContext({interactivePixelConfig:()=>null,cancelPixelJob:()=>{},pixelWorkerFailed:false,Worker,original,mask:{some:()=>true},navigator:{deviceMemory:4},base:null,tone:null,rgbFrequencyLow:null,rgbFrequencySource:null,rgbFrequencyRadius:0,enhanceFace:null,down:false,$:id=>controls[id],Float32Array,Uint8ClampedArray,setTimeout:f=>{timers.set(++seq,f);return seq},clearTimeout:i=>timers.delete(i),queueAutosave:()=>saves++});
 const run=s=>vm.runInContext(s,ctx);
 ctx.render=()=>{renders++;run('cancelFilterJob()');return true};
 run('let filterJob=null,filterWorkerFailed=false;'+['frequencyRadius','retouchBufferNeeds','deferStrokeRender','interactiveFilterPlan','sameFilterPlan','validFilterResult','cancelFilterJob','failFilterJob','renderInteractive'].map(name=>fn(name)).join('\n'));
 return {ctx,controls,created,timers,run,renders:()=>renders,saves:()=>saves};
}
function rgbReply(f,w=f.created.at(-1)){w.onmessage({data:{type:'filters',frequency:new Float32Array(f.ctx.original.width*f.ctx.original.height*3)}})}
(async()=>{
 await test('worker algorithms remain identical to synchronous filter source',()=>{for(const name of names)assert.equal(fn(name),fn(name,worker),name)});
 await test('real worker thread returns bit-identical buffers and transfers an independent source copy',async()=>{
  const width=91,height=63,pixels=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<pixels.length;i++)pixels[i]=(i*19+(i>>>5))%256;
  pure.d=pixels;const plan={base:true,tone:true,radius:7},copy=pixels.slice();
  const thread=new Thread("const {parentPort}=require('node:worker_threads');global.self={postMessage:(v,t)=>parentPort.postMessage(v,t)};"+worker+"\nparentPort.on('message',data=>self.onmessage({data}));",{eval:true});
  try{
   const promise=new Promise((resolve,reject)=>{thread.once('message',resolve);thread.once('error',reject)});
   thread.postMessage({pixels:copy,width,height,plan},[copy.buffer]);assert.equal(copy.byteLength,0);assert.equal(pixels.byteLength,width*height*4);
   const answer=await promise;assert.equal(answer.type,'filters');
   for(const [name,call] of [['base','buildCorrection(d,91,63)'],['tone','buildTone(d,91,63)'],['frequency','buildRgbFrequencyLow(d,91,63,7)']]){
    const expected=vm.runInContext(call,pure);assert.equal(Buffer.compare(Buffer.from(answer[name].buffer),Buffer.from(expected.buffer)),0);
   }
  }finally{await thread.terminate()}
 });
 await test('worker rejects malformed messages and invalid radii',()=>{
  let reply;const c=vm.createContext({self:{postMessage:r=>reply=r},Uint8ClampedArray});vm.runInContext(worker,c);
  for(const plan of [null,{base:false,tone:false,radius:0},{base:true,tone:false,radius:49},{base:true,tone:false,radius:1}]){
   c.self.onmessage({data:{pixels:new Uint8ClampedArray(4),width:1,height:1,plan}});assert.equal(reply.type,'error');
  }
 });
 await test('empty masks, zero strength, small images and low-memory oversized images avoid workers',()=>{
  const f=fixture();f.ctx.mask={some:()=>false};f.run('renderInteractive()');f.ctx.mask={some:()=>true};f.controls.strength.value='0';f.run('renderInteractive()');f.controls.strength.value='60';f.ctx.original={...f.ctx.original,width:999};f.run('renderInteractive()');f.ctx.original={...f.ctx.original,width:5000};f.ctx.navigator.deviceMemory=2;f.run('renderInteractive()');assert.equal(f.created.length,0);assert.equal(f.renders(),4);
 });
 await test('worker holds a separate input copy; identical requests are coalesced',()=>{
  const f=fixture();f.run('renderInteractive();renderInteractive()');assert.equal(f.created.length,1);const w=f.created[0];assert.equal(w.path,'./filter-worker.js');assert.notEqual(w.data.pixels,f.ctx.original.data);assert.equal(w.data.pixels[0],42);assert.equal(w.transfer[0],w.data.pixels.buffer);assert.equal(f.saves(),1);assert.equal(f.renders(),0);
 });
 await test('successful worker fills cache; final render uses current controls',()=>{
  const f=fixture();f.run('renderInteractive()');f.controls.strength.value='85';rgbReply(f);assert.equal(f.ctx.rgbFrequencyLow.length,3000000);assert.equal(f.ctx.rgbFrequencySource,f.ctx.original);assert.equal(f.created[0].terminated,1);assert.equal(f.renders(),1);assert.equal(f.timers.size,0);
 });
 await test('changed frequency radius replaces job and ignores stale result',()=>{
  const f=fixture();f.run('renderInteractive()');const old=f.created[0];f.controls.frequencyScale.value='200';f.run('renderInteractive()');assert.equal(old.terminated,1);assert.equal(f.created.length,2);rgbReply(f,old);assert.equal(f.ctx.rgbFrequencyLow,null);rgbReply(f);assert.equal(f.ctx.rgbFrequencyRadius,17);assert.equal(f.renders(),1);
 });
 await test('new source cannot receive old filters',()=>{
  const f=fixture();f.run('renderInteractive()');const old=f.created[0];f.ctx.original={...f.ctx.original};rgbReply(f,old);assert.equal(f.ctx.rgbFrequencyLow,null);assert.equal(old.terminated,1);assert.equal(f.renders(),0);
 });
 await test('synchronous render cancels pending job and rejects late result',()=>{
  const f=fixture();f.run('renderInteractive();cancelFilterJob()');rgbReply(f);assert.equal(f.ctx.rgbFrequencyLow,null);assert.equal(f.created[0].terminated,1);assert.equal(f.timers.size,0);
 });
 await test('error, invalid response and timeout fall back once without retry loop',()=>{
  for(const trigger of [f=>f.created[0].onerror(),f=>f.created[0].onmessage({data:{type:'filters',frequency:new Float32Array(2)}}),f=>[...f.timers.values()][0]()]){
   const f=fixture();f.run('renderInteractive()');trigger(f);assert.equal(f.renders(),1);assert.equal(f.run('filterWorkerFailed'),true);f.run('renderInteractive()');assert.equal(f.created.length,1);assert.equal(f.renders(),2);assert.equal(f.timers.size,0);
  }
 });
 await test('no Worker support uses existing synchronous path',()=>{const f=fixture();f.ctx.Worker=undefined;f.run('renderInteractive()');assert.equal(f.renders(),1);assert.equal(f.created.length,0)});
 console.log(n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
