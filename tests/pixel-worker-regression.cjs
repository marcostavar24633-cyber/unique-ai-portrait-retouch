const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Worker:Thread}=require('node:worker_threads');
const root=require('node:path').join(__dirname,'..'),app=fs.readFileSync(root+'/app.js','utf8'),worker=fs.readFileSync(root+'/filter-worker.js','utf8');
function fn(name,source=app){const i=source.indexOf('function '+name+'(');assert.ok(i>=0,name);const e=source.indexOf('\n',i);return source.slice(i,source.slice(i,e).endsWith('}')?e:source.indexOf('\n}',i)+2)}
let n=0;async function test(name,check){await check();n++;console.log('PASS',name)}
const helpers=['localExposure','wrinkleContrast','wrinkleConfidence','adaptiveWrinkleWeight','directionalWrinkleLift','retouchEdgeWeight','textureRetention','naturalBounds','darkDetail','pigmentDetail'];
function reference(pixels,w,h,mask,config,guard,layers=[]){
 const controls={};for(const [k,v] of Object.entries(config))controls[k]={value:String(v),checked:v===true,setAttribute(){}};
 controls.adaptiveWrinkle={checked:true};controls.radius={value:12};
 const el=k=>controls[k]??(controls[k]={value:'0',checked:false,setAttribute(){}});
 const original={width:w,height:h,data:pixels};
 const ctx=vm.createContext({$:el,original,c:{width:w,height:h},mask,base:null,tone:null,layers,after:null,showBefore:false,compare:false,showMask:false,showIdentity:false,identitySource:original,identityGuard:guard,identityMap:null,enhanceFace:null,ctx:{putImageData(){}},ImageData:class{constructor(data,width,height){Object.assign(this,{data,width,height})}},performance,queueAutosave(){},cancelScheduledRender(){},updateActiveTool(){},recordRenderTime(){},enhanceWeight:()=>1,cachedSkinMetric:(k,p,fn)=>fn(pixels,w,h,p)});
 const names=[...helpers,'retouchBufferNeeds','composeRetouch','auditComposite','buildTone','naturalLimit','cachedWrinkleContrast','cachedWrinkleWeight','render'];
 vm.runInContext('let wrinkleCacheSource=null,wrinkleCache=null;'+names.map(x=>fn(x)).join('\n'),ctx);
 assert.equal(vm.runInContext('render()',ctx),true,el('status').textContent);return {ctx,el};
}
function fake(){
 const fields={mode:{value:'wrinkle'},strength:{value:'60'},texture:{value:'70'},tone:{value:'0'},adaptiveWrinkle:{checked:true},textureLock:{checked:true},naturalLock:{checked:true},protectDetails:{checked:true},pigmentLock:{checked:true},status:{textContent:''}};
 const original={width:1000,height:1000,data:new Uint8ClampedArray(4000000)},mask=new Float32Array(1000000);mask[0]=1;mask[1]=.5;
 const created=[],rendered=[],timers=new Map();let seq=0,rerender=0;
 class Worker{constructor(path){this.path=path;this.terminated=0;created.push(this)}postMessage(data,transfer){this.data=data;this.transfer=transfer}terminate(){this.terminated++}}
 const ctx=vm.createContext({original,mask,identitySource:original,identityGuard:(x,y)=>x===0&&y===0,down:false,navigator:{deviceMemory:4},Worker,Float32Array,Uint8ClampedArray,tone:null,$:k=>fields[k],setTimeout:f=>{timers.set(++seq,f);return seq},clearTimeout:id=>timers.delete(id),queueAutosave(){},cancelFilterJob(){},renderInteractive:()=>rerender++});
 ctx.render=options=>{rendered.push(options);return true};
 const run=s=>vm.runInContext(s,ctx);
 run('let pixelJob=null,pixelWorkerFailed=false;'+['interactivePixelConfig','activeIdentityGuard','pixelJobCurrent','cancelPixelJob','failPixelJob','renderPixelsInteractive','equalPixels','deferStrokeRender'].map(x=>fn(x)).join('\n'));
 return {ctx,run,created,rendered,timers,fields,rerenders:()=>rerender};
}
function reply(f,w=f.created.at(-1),data=new Uint8ClampedArray(f.ctx.original.data)){w.onmessage({data:{type:'pixels',active:data}})}
(async()=>{
 await test('pixel worker helper implementations match source',()=>{for(const x of helpers)assert.equal(fn(x),fn(x,worker))});
 await test('actual background pixel processing matches existing synchronous renderer in four modes and tone correction',async()=>{
  const w=43,h=35,pixels=new Uint8ClampedArray(w*h*4),mask=new Float32Array(w*h),guard=(x,y)=>x===13&&y===14;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*w+x,v=170+(x%5)-(y===14?30:0);pixels.set([v+10,v,v-10,p%17===0?101:255],p*4);if(x>3&&x<w-4&&y>5&&y<h-5)mask[p]=((x+y)%5+1)/5}
  const thread=new Thread("const {parentPort}=require('node:worker_threads');global.self={postMessage:(v,t)=>parentPort.postMessage(v,t)};"+worker+"\nparentPort.on('message',data=>self.onmessage({data}));",{eval:true});
  try{for(const [mode,tone] of [['wrinkle',0],['wrinkle',45],['dodge',0],['burn',0],['shine',0]]){
   const config={mode,strength:83,texture:35,tone,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
   const sync=reference(pixels,w,h,mask,config,guard),copy=pixels.slice(),allowed=mask.slice();allowed[14*w+13]=0;
   const promise=new Promise((resolve,reject)=>{thread.once('message',resolve);thread.once('error',reject)});
   thread.postMessage({kind:'pixels',pixels:copy,width:w,height:h,allowed,config,tone:null},[copy.buffer,allowed.buffer]);
   const result=await promise;assert.equal(result.type,'pixels');assert.equal(copy.byteLength,0);
   assert.equal(Buffer.compare(Buffer.from(result.active),Buffer.from(sync.ctx.after.data)),0,mode);
   for(let p=0;p<mask.length;p++)if(!mask[p]||guard(p%w,Math.floor(p/w)))assert.deepEqual(result.active.slice(p*4,p*4+4),pixels.slice(p*4,p*4+4));
   if(tone)assert.equal(Buffer.compare(Buffer.from(result.tone.buffer),Buffer.from(sync.ctx.tone.buffer)),0);
  }}finally{await thread.terminate()}
 });
 await test('main renderer independently refuses bad worker pixels before layer composition',()=>{
  const w=6,h=6,pixels=new Uint8ClampedArray(w*h*4).fill(100),mask=new Float32Array(w*h);mask[1]=mask[2]=1;
  const guard=(x,y)=>x===2&&y===0,config={mode:'dodge',strength:60,tone:0,texture:70,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
  const {ctx}=reference(pixels,w,h,mask,config,guard,[{visible:true,opacity:1,indices:[3],deltas:[2,2,2]}]);
  for(const p of [0,2]){ctx.bad=pixels.slice();ctx.bad[p*4]++;assert.equal(vm.runInContext('render({preparedActive:bad})',ctx),false);assert.equal(ctx.after,null)}
  ctx.bad=pixels.slice();ctx.bad[7]++;assert.equal(vm.runInContext('render({preparedActive:bad})',ctx),false);assert.equal(ctx.after,null);
  ctx.good=pixels.slice();ctx.good[4]+=4;assert.equal(vm.runInContext('render({preparedActive:good})',ctx),true);assert.equal(ctx.after.data[4],104);assert.equal(ctx.after.data[12],102);
 });
 await test('worker snapshot excludes protected pixels, uses independent transfers, coalesces same request',()=>{
  const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig());renderPixelsInteractive(interactivePixelConfig())');assert.equal(f.created.length,1);const w=f.created[0];assert.equal(w.data.allowed[0],0);assert.equal(w.data.allowed[1],.5);assert.equal(f.ctx.mask[0],1);assert.notEqual(w.data.pixels,f.ctx.original.data);assert.equal(w.transfer.length,2);
 });
 await test('stale mask and stale parameters never reach main renderer',()=>{
  for(const edit of [f=>f.ctx.mask[1]=.7,f=>f.fields.strength.value='99',f=>f.ctx.identityGuard=()=>false]){
   const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig())');edit(f);reply(f);assert.equal(f.rendered.length,0);assert.equal(f.rerenders(),1);assert.equal(f.created[0].terminated,1);
  }
 });
 await test('source replacement and direct cancellation reject late worker response',()=>{
  for(const edit of [f=>f.ctx.original={...f.ctx.original},f=>f.run('cancelPixelJob()')]){
   const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig())');edit(f);reply(f);assert.equal(f.rendered.length,0);assert.equal(f.rerenders(),0);
  }
 });
 await test('valid result delegates to audited main renderer exactly once',()=>{
  const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig())');const result=f.ctx.original.data.slice();reply(f,f.created[0],result);assert.equal(f.rendered.length,1);assert.equal(f.rendered[0].preparedActive,result);assert.equal(f.timers.size,0);
 });
 await test('invalid worker payload and error fall back without accepting stale pixels',()=>{
  for(const trigger of [f=>reply(f,f.created[0],new Uint8ClampedArray(1)),f=>f.created[0].onerror(),f=>[...f.timers.values()][0]()] ){const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig())');trigger(f);assert.deepEqual(f.rendered,[undefined]);assert.equal(f.run('pixelWorkerFailed'),true);assert.equal(f.timers.size,0)}
 });
 await test('rejected audited worker result falls back and cannot populate tone cache',()=>{
  const f=fake();f.fields.tone.value='50';f.ctx.render=o=>{f.rendered.push(o);return !o};f.run('renderPixelsInteractive(interactivePixelConfig())');f.created[0].onmessage({data:{type:'pixels',active:f.ctx.original.data.slice(),tone:new Float32Array(1000000)}});assert.equal(f.rendered.length,2);assert.equal(f.ctx.tone,null);assert.equal(f.run('pixelWorkerFailed'),true);
 });
 await test('unsupported modes and low memory avoid pixel worker',()=>{
  const f=fake();for(const mode of ['autoEnhance','frequency','clone','heal','circles','blemish']){f.fields.mode.value=mode;assert.equal(f.run('interactivePixelConfig()'),null)}f.fields.mode.value='wrinkle';f.fields.adaptiveWrinkle.checked=false;assert.equal(f.run('interactivePixelConfig()'),null);f.fields.adaptiveWrinkle.checked=true;f.ctx.navigator.deviceMemory=2;f.ctx.original={...f.ctx.original,width:3000};assert.equal(f.run('interactivePixelConfig()'),null);
 });
 console.log(n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
