const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Worker:Thread}=require('node:worker_threads');
const root=require('node:path').join(__dirname,'..'),app=fs.readFileSync(root+'/app.js','utf8'),worker=fs.readFileSync(root+'/filter-worker.js','utf8');
function fn(name,source=app){const i=source.indexOf('function '+name+'(');assert.ok(i>=0,name);const e=source.indexOf('\n',i);return source.slice(i,source.slice(i,e).endsWith('}')?e:source.indexOf('\n}',i)+2)}
let n=0;async function test(name,check){await check();n++;console.log('PASS',name)}
const helpers=['localExposure','wrinkleContrast','wrinkleConfidence','adaptiveWrinkleWeight','directionalWrinkleLift','retouchEdgeWeight','autoEnhanceMaskWeight','textureRetention','naturalBounds','darkDetail','pigmentDetail','enhancementDelta','underEyeWeight','frameCoordinates','spotCorrection','rednessCorrection','frequencyChannelDelta','frequencyNaturalTexture','frequencySelectiveWeight','frequencyTextureWeight','applyFrequencyPixel','healSample','retouchBufferNeeds'];
function reference(pixels,w,h,mask,config,guard,layers=[]){
 const controls={};for(const [k,v] of Object.entries(config))controls[k]={value:String(v),checked:v===true,setAttribute(){}};
 controls.adaptiveWrinkle={checked:config.adaptive!==false};controls.radius={value:config.mode==='heal'?config.radius:12};controls.frequencyScale={value:100};controls.autoCircles={checked:!!config.face};controls.autoBlemish={checked:!!config.spots};controls.autoRedness={checked:!!config.redness};
 const el=k=>controls[k]??(controls[k]={value:'0',checked:false,setAttribute(){}});
 const original={width:w,height:h,data:pixels};
 const ctx=vm.createContext({$:el,original,c:{width:w,height:h},mask,base:null,tone:null,layers,after:null,showBefore:false,compare:false,showMask:false,showChangeMap:false,problemPreview:null,showIdentity:false,identitySource:original,identityGuard:guard,identityMap:null,cloneOffset:config.offset??null,enhanceFace:config.face?{source:original,...config.face}:null,ctx:{putImageData(){}},ImageData:class{constructor(data,width,height){Object.assign(this,{data,width,height})}},performance,queueAutosave(){},cancelScheduledRender(){},updateActiveTool(){},recordRenderTime(){},enhanceWeight:k=>config.weights?.[k]??1,cachedSkinMetric:(k,p,fn)=>fn(pixels,w,h,p)});
 const names=[...helpers,'retouchBufferNeeds','composeRetouch','auditComposite','buildTone','buildCorrection','buildRgbFrequencyLow','getRgbFrequencyLow','frequencyRadius','naturalLimit','cachedWrinkleContrast','cachedWrinkleWeight','drawRetouchPreview','render'];
 vm.runInContext('let wrinkleCacheSource=null,wrinkleCache=null,rgbFrequencySource=null,rgbFrequencyLow=null,rgbFrequencyRadius=0;'+names.map(x=>fn(x)).join('\n'),ctx);
 assert.equal(vm.runInContext('render()',ctx),true,el('status').textContent);return {ctx,el};
}
function fake(){
 const fields={mode:{value:'wrinkle'},strength:{value:'60'},texture:{value:'70'},tone:{value:'0'},adaptiveWrinkle:{checked:true},textureLock:{checked:true},naturalLock:{checked:true},protectDetails:{checked:true},pigmentLock:{checked:true},radius:{value:12},frequencyScale:{value:100},frequencyWrinkles:{checked:true},autoCircles:{checked:true},autoBlemish:{checked:true},autoRedness:{checked:true},status:{textContent:''}};
 const original={width:1000,height:1000,data:new Uint8ClampedArray(4000000)},mask=new Float32Array(1000000);mask[0]=1;mask[1]=.5;
 const created=[],rendered=[],timers=new Map();let seq=0,rerender=0;
 class Worker{constructor(path){this.path=path;this.terminated=0;created.push(this)}postMessage(data,transfer){this.data=data;this.transfer=transfer}terminate(){this.terminated++}}
 const ctx=vm.createContext({original,mask,identitySource:original,identityGuard:(x,y)=>x===0&&y===0,down:false,navigator:{deviceMemory:4},Worker,Float32Array,Uint32Array,Uint8ClampedArray,tone:null,base:null,rgbFrequencySource:null,rgbFrequencyLow:null,rgbFrequencyRadius:0,cloneOffset:null,enhanceFace:null,enhanceWeight:()=>1,$:k=>fields[k],setTimeout:f=>{timers.set(++seq,f);return seq},clearTimeout:id=>timers.delete(id),queueAutosave(){},cancelFilterJob(){},renderInteractive:()=>rerender++});
 ctx.render=options=>{rendered.push(options);return true};
 const run=s=>vm.runInContext(s,ctx);
 run('let pixelJob=null,pixelWorkerFailed=false;'+['interactivePixelConfig','frequencyRadius','activeIdentityGuard','pixelJobCurrent','cancelPixelJob','failPixelJob','retouchBufferNeeds','pixelBufferNeeds','makeWorkerMask','validPixelResult','renderPixelsInteractive','equalPixels','deferStrokeRender'].map(x=>fn(x)).join('\n'));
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
 await test('active report sees current operation before saved layers are composed',()=>{
  const w=6,h=6,pixels=new Uint8ClampedArray(w*h*4).fill(100),mask=new Float32Array(w*h);mask[1]=1;
  const cfg={mode:'autoEnhance',strength:0,tone:0,texture:70,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
  const {ctx}=reference(pixels,w,h,mask,cfg,()=>false,[{visible:true,opacity:1,indices:[1],deltas:[10,10,10]}]);
  ctx.autoReportRequested=true;ctx.activeAutoReport=null;ctx.buildActiveAutoReport=(source,active)=>({active:active[4],source});
  assert.equal(vm.runInContext('render()',ctx),true);assert.equal(ctx.activeAutoReport.active,100);assert.equal(ctx.after.data[4],110);
 });
 await test('worker snapshot excludes protected pixels, uses independent transfers, coalesces same request',()=>{
  const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig());renderPixelsInteractive(interactivePixelConfig())');assert.equal(f.created.length,1);const w=f.created[0];assert.equal(w.data.allowed,null);assert.deepEqual([...w.data.indices],[1]);assert.deepEqual([...w.data.weights],[.5]);assert.equal(f.ctx.mask[0],1);assert.notEqual(w.data.pixels,f.ctx.original.data);assert.equal(w.transfer.length,3);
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
 await test('sub-megapixel auto and wrinkle modes use worker, lightweight modes retain threshold',()=>{const f=fake();f.ctx.original={...f.ctx.original,width:600,height:700};f.ctx.mask=new Float32Array(420000);f.ctx.mask[0]=1;f.fields.mode.value='autoEnhance';assert.equal(f.run('interactivePixelConfig().mode'),'autoEnhance');f.fields.mode.value='wrinkle';assert.equal(f.run('interactivePixelConfig().mode'),'wrinkle');f.fields.mode.value='dodge';assert.equal(f.run('interactivePixelConfig()'),null)});
 await test('unsupported modes and low memory avoid pixel worker',()=>{
  const f=fake();f.fields.mode.value='invalid';assert.equal(f.run('interactivePixelConfig()'),null);f.fields.mode.value='wrinkle';f.fields.adaptiveWrinkle.checked=false;assert.equal(f.run('interactivePixelConfig().adaptive'),false);f.fields.adaptiveWrinkle.checked=true;f.ctx.navigator.deviceMemory=2;f.ctx.original={...f.ctx.original,width:3000};assert.equal(f.run('interactivePixelConfig()'),null);
 });
 await test('real worker matches frequency and complex auto enhancement with face geometry and fractional weights',async()=>{
  const w=57,h=49,pixels=new Uint8ClampedArray(w*h*4),mask=new Float32Array(w*h),guard=(x,y)=>(x===21&&y===21)||x===5;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*w+x,v=170+((x*13+y*7)%41)-(y===21?28:0);pixels.set([Math.min(255,v+((x+y)%11)*3),v,v-9,p%19===0?100:255],p*4);if(x>3&&x<w-4&&y>4&&y<h-5)mask[p]=((x+y)%5+1)/5}
  const common={strength:72,texture:35,tone:38,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
  const face={frame:{ox:0,oy:0,ux:1,uy:0,vx:0,vy:1,minU:0,minV:0,width:w,height:h},eyeAreas:[[.35,.49,.18,.09],[.65,.49,.18,.09]]};
  const weights={wrinkle:.78,tone:.63,shine:.45,eyes:.87,spots:.56,redness:.92};
  const configs=[
   {...common,mode:'frequency',radius:2,frequencyWrinkles:true},
   {...common,mode:'frequency',radius:2,frequencyWrinkles:false,pigmentLock:false,naturalLock:false},
   {...common,mode:'frequency',radius:2,frequencyWrinkles:true,texture:100},
   {...common,mode:'frequency',radius:2,frequencyWrinkles:false,tone:0,textureLock:false},
   {...common,mode:'autoEnhance',weights:{...weights,depth:1.6},face,spots:true,redness:true},
   {...common,mode:'autoEnhance',weights,face:null,spots:false,redness:false}
  ];
  const thread=new Thread("const {parentPort}=require('node:worker_threads');global.self={postMessage:(v,t)=>parentPort.postMessage(v,t)};"+worker+"\nparentPort.on('message',data=>self.onmessage({data}));",{eval:true});
  try{for(const cfg of configs){
   const sync=reference(pixels,w,h,mask,cfg,guard),copy=pixels.slice(),allowed=mask.slice();
   for(let p=0;p<allowed.length;p++)if(guard(p%w,Math.floor(p/w)))allowed[p]=0;
   const promise=new Promise((resolve,reject)=>{thread.once('message',resolve);thread.once('error',reject)});
   thread.postMessage({kind:'pixels',pixels:copy,width:w,height:h,allowed,config:cfg,tone:null},[copy.buffer,allowed.buffer]);
   const got=await promise;assert.equal(got.type,'pixels',cfg.mode);assert.equal(Buffer.compare(Buffer.from(got.active),Buffer.from(sync.ctx.after.data)),0,JSON.stringify(cfg));
   if(cfg.mode==='frequency'&&cfg.texture===100)assert.equal(got.frequency,undefined);
   if(cfg.mode==='autoEnhance'&&cfg.face)assert.equal(Buffer.compare(Buffer.from(got.base.buffer),Buffer.from(sync.ctx.base.buffer)),0);
   if(got.tone)assert.equal(Buffer.compare(Buffer.from(got.tone.buffer),Buffer.from(sync.ctx.tone.buffer)),0);
  }}finally{await thread.terminate()}
 });
 await test('frequency worker respects stricter memory bound and transfers only matching radius cache',()=>{
  const f=fake();f.fields.mode.value='frequency';let cfg=f.run('interactivePixelConfig()');assert.equal(cfg.radius,8);
  f.ctx.rgbFrequencySource=f.ctx.original;f.ctx.rgbFrequencyRadius=cfg.radius;f.ctx.rgbFrequencyLow=new Float32Array(3000000);f.run('renderPixelsInteractive(interactivePixelConfig())');assert.ok(f.created[0].data.frequency);assert.notEqual(f.created[0].data.frequency,f.ctx.rgbFrequencyLow);
  f.run('cancelPixelJob()');f.fields.frequencyScale.value=200;f.run('renderPixelsInteractive(interactivePixelConfig())');assert.equal(f.created[1].data.frequency,null);
  f.ctx.original={...f.ctx.original,width:5000};assert.equal(f.run('interactivePixelConfig()'),null);
 });
 await test('auto enhancement snapshots geometry, flags and weights; stale geometry rejects response',()=>{
  const f=fake();f.fields.mode.value='autoEnhance';f.ctx.enhanceFace={source:f.ctx.original,frame:{ox:0,oy:0,ux:1,uy:0,vx:0,vy:1,minU:0,minV:0,width:1000,height:1000},eyeAreas:[[.4,.5,.1,.1]]};
  f.run('renderPixelsInteractive(interactivePixelConfig())');const job=f.created[0];assert.notEqual(job.data.config.face.frame,f.ctx.enhanceFace.frame);
  f.ctx.enhanceFace.frame.ox=5;reply(f,job);assert.equal(f.rendered.length,0);assert.equal(f.rerenders(),1);
 });
 await test('background promise resolves on verified result, or false on cancellation',async()=>{
  const f=fake(),first=f.run('renderPixelsInteractive(interactivePixelConfig())');let done=false;first.then(()=>done=true);await Promise.resolve();assert.equal(done,false);reply(f);assert.equal(await first,true);
  const second=f.run('renderPixelsInteractive(interactivePixelConfig())');f.run('cancelPixelJob()');assert.equal(await second,false);
 });
 await test('unexpected cache payload rejected and cannot populate main cache',()=>{
  const f=fake();f.run('renderPixelsInteractive(interactivePixelConfig())');f.created[0].onmessage({data:{type:'pixels',active:f.ctx.original.data.slice(),base:new Float32Array(1000000)}});assert.deepEqual(f.rendered,[undefined]);assert.equal(f.ctx.base,null);assert.equal(f.run('pixelWorkerFailed'),true);
 });
 await test('worker refuses malformed frequency and enhancement geometry',()=>{
  let reply;const c=vm.createContext({self:{postMessage:r=>reply=r},Uint8ClampedArray,Float32Array});vm.runInContext(worker,c);
  const cfg={mode:'frequency',strength:60,tone:0,texture:70,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true,frequencyWrinkles:false,radius:99};
  c.self.onmessage({data:{kind:'pixels',pixels:new Uint8ClampedArray(4),allowed:new Float32Array(1),width:1,height:1,tone:null,config:cfg}});assert.equal(reply.type,'error');
  c.self.onmessage({data:{kind:'pixels',pixels:new Uint8ClampedArray(4),allowed:new Float32Array(1),width:1,height:1,tone:null,config:{...cfg,mode:'autoEnhance',weights:{},face:{}}}});assert.equal(reply.type,'error');
 });
 await test('initial auto enhancement skips intermediate full render and awaits audited final result',async()=>{
  const controls=new Map(),el=k=>{if(!controls.has(k))controls.set(k,{disabled:false,value:'0',textContent:'',setAttribute(){}});return controls.get(k)};
  const original={},mask=new Float32Array(2),checks=[{value:'forehead',checked:false}],c=vm.createContext({original,mask,down:false,erase:true,identitySource:null,identityGuard:null,autoMaskSource:null,autoMaskSnapshot:null,showMask:true,showIdentity:true,showBefore:true,compare:false,$:el,document:{querySelectorAll:()=>checks},applyEnhancementPreset(){},sameAutoMask:()=>false});
  el('erase').click=()=>{c.erase=!c.erase};
  let zoneOptions,resolve;el('autoZone').onclick=async opts=>{zoneOptions=opts;mask[0]=1;c.identitySource=original;c.identityGuard=()=>false;return true};
  c.renderAutoEnhancement=()=>new Promise(r=>resolve=r);
  vm.runInContext(app.split('\n').find(l=>l.startsWith("$('autoEnhance').onclick=async()=>")),c);
  const promise=el('autoEnhance').onclick();await new Promise(r=>setImmediate(r));assert.equal(zoneOptions.deferRender,true);assert.equal(c.erase,false);assert.equal(el('autoEnhance').disabled,true);assert.doesNotMatch(el('status').textContent,/завершено/);
  resolve(true);await promise;assert.equal(el('autoEnhance').disabled,false);assert.equal(checks[0].checked,false);assert.match(el('status').textContent,/Автоулучшение завершено/);
  mask[1]=.7;zoneOptions=null;const repeat=el('autoEnhance').onclick();await new Promise(r=>setImmediate(r));assert.equal(zoneOptions,null);assert.ok(Math.abs(mask[1]-.7)<1e-6);resolve(true);await repeat;assert.match(el('status').textContent,/Пересчитано по текущей маске/);
 });
 await test('actual worker matches remaining modes, legacy wrinkles and protected donor sampling',async()=>{
  const w=43,h=35,pixels=new Uint8ClampedArray(w*h*4),mask=new Float32Array(w*h),guard=(x,y)=>(x===23&&y===17)||x===4;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*w+x,v=144+(x*19+y*13)%93-(y===15?35:0);pixels.set([v+5,v,v-8,p%23===0?100:255],p*4);if(x>15&&x<25&&y>12&&y<22)mask[p]=((x+y)%5+1)/5}
  const common={strength:73,texture:40,tone:30,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
  const configs=[{...common,mode:'clone',offset:{x:-7,y:3}},{...common,mode:'clone',offset:null},{...common,mode:'heal',radius:3},{...common,mode:'circles'},{...common,mode:'blemish'},{...common,mode:'wrinkle',adaptive:false},{...common,mode:'wrinkle',adaptive:false,tone:0}];
  const thread=new Thread("const {parentPort}=require('node:worker_threads');global.self={postMessage:(v,t)=>parentPort.postMessage(v,t)};"+worker+"\nparentPort.on('message',data=>self.onmessage({data}));",{eval:true});
  try{for(const cfg of configs){
   const sync=reference(pixels,w,h,mask,cfg,guard),copy=pixels.slice(),allowed=mask.slice();
   for(let p=0;p<allowed.length;p++)if(guard(p%w,Math.floor(p/w)))allowed[p]=0;
   const promise=new Promise((resolve,reject)=>{thread.once('message',resolve);thread.once('error',reject)});
   thread.postMessage({kind:'pixels',pixels:copy,width:w,height:h,allowed,config:cfg,tone:null,sampleMask:cfg.mode==='heal'?mask:null},[copy.buffer,allowed.buffer]);
   const got=await promise;assert.equal(got.type,'pixels',cfg.mode);assert.equal(Buffer.compare(Buffer.from(got.active),Buffer.from(sync.ctx.after.data)),0,JSON.stringify(cfg));
   if(got.base)assert.equal(Buffer.compare(Buffer.from(got.base.buffer),Buffer.from(sync.ctx.base.buffer)),0);
   if(got.tone)assert.equal(Buffer.compare(Buffer.from(got.tone.buffer),Buffer.from(sync.ctx.tone.buffer)),0);
  }}finally{await thread.terminate()}
 });
 await test('heal receives full original sampling mask without transferring live mask',()=>{
  const f=fake();f.fields.mode.value='heal';f.run('renderPixelsInteractive(interactivePixelConfig())');const msg=f.created[0].data;
  assert.equal(msg.allowed,null);assert.deepEqual([...msg.indices],[1]);assert.equal(msg.sampleMask[0],1);assert.notEqual(msg.sampleMask,f.ctx.mask);assert.ok(!f.created[0].transfer.includes(msg.sampleMask.buffer));
  f.fields.radius.value=20;reply(f);assert.equal(f.rendered.length,0);assert.equal(f.rerenders(),1);
 });
 await test('changed clone offset invalidates background result',()=>{
  const f=fake();f.fields.mode.value='clone';f.ctx.cloneOffset={x:3,y:-5};f.run('renderPixelsInteractive(interactivePixelConfig())');assert.notEqual(f.created[0].data.config.offset,f.ctx.cloneOffset);
  f.ctx.cloneOffset.x=10;reply(f);assert.equal(f.rendered.length,0);assert.equal(f.rerenders(),1);
 });
 await test('legacy wrinkle and blemish use tonal/base buffers permitted only for correct mode',()=>{
  const f=fake();f.fields.mode.value='blemish';f.ctx.base=new Float32Array(1000000);f.ctx.tone=new Float32Array(1000000);f.run('renderPixelsInteractive(interactivePixelConfig())');
  const msg=f.created[0].data;assert.ok(msg.base&&msg.tone);assert.notEqual(msg.base,f.ctx.base);assert.notEqual(msg.tone,f.ctx.tone);f.run('cancelPixelJob()');
  f.fields.mode.value='wrinkle';f.fields.adaptiveWrinkle.checked=false;f.run('renderPixelsInteractive(interactivePixelConfig())');assert.ok(f.created[1].data.base);
 });
 await test('invalid healing donor mask and invalid clone offsets rejected',()=>{
  let reply;const c=vm.createContext({self:{postMessage:r=>reply=r},Uint8ClampedArray,Float32Array});vm.runInContext(worker,c);
  const cfg={mode:'heal',strength:60,tone:0,texture:70,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true,radius:12};
  c.self.onmessage({data:{kind:'pixels',pixels:new Uint8ClampedArray(4),allowed:new Float32Array(1),width:1,height:1,tone:null,config:cfg,sampleMask:null}});assert.equal(reply.type,'error');
  c.self.onmessage({data:{kind:'pixels',pixels:new Uint8ClampedArray(4),allowed:new Float32Array(1),width:1,height:1,tone:null,config:{...cfg,mode:'clone',offset:{x:.5,y:1}}}});assert.equal(reply.type,'error');
 });
 await test('sparse mask uses bounded transfer and switches to dense for broad strokes',()=>{
  const f=fake();f.ctx.mask.fill(0);f.ctx.mask.fill(.5,1000,11000);
  f.run('renderPixelsInteractive(interactivePixelConfig())');const msg=f.created[0].data;
  assert.equal(msg.indices.buffer.byteLength+msg.weights.buffer.byteLength,80000);assert.equal(msg.allowed,null);
  f.run('cancelPixelJob()');f.ctx.mask.fill(.5);f.run('renderPixelsInteractive(interactivePixelConfig())');
  const dense=f.created[1].data;assert.equal(dense.allowed.length,1000000);assert.equal(dense.allowed[0],0);assert.equal(dense.indices,null);
 });
 await test('real worker sparse and dense outputs match bit for bit in all ten modes, including cached inputs',async()=>{
  const w=43,h=35,pixels=new Uint8ClampedArray(w*h*4),mask=new Float32Array(w*h);
  for(let p=0;p<mask.length;p++){const v=100+p%121;pixels.set([v+5,v,v-8,p%13===0?100:255],p*4);if(p%17===0)mask[p]=(p%5+1)/5}
  const guard=(x,y)=>x===0||y===0,allowed=mask.slice();for(let p=0;p<mask.length;p++)if(guard(p%w,Math.floor(p/w)))allowed[p]=0;
  const indices=Uint32Array.from(allowed.keys()).filter(p=>allowed[p]>0),weights=Float32Array.from(indices,p=>allowed[p]);
  const common={strength:73,texture:40,tone:30,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
  const configs=['wrinkle','dodge','burn','shine','frequency','autoEnhance','clone','heal','circles','blemish'].map(mode=>({...common,mode,
   ...(mode==='frequency'?{radius:2,frequencyWrinkles:false}:mode==='clone'?{offset:{x:1,y:2}}:mode==='heal'?{radius:3}:mode==='autoEnhance'?{weights:{wrinkle:.8,tone:.9,shine:.7,eyes:.5,spots:.6,redness:.7},face:null,spots:true,redness:true}:{})}));
  const thread=new Thread("const {parentPort}=require('node:worker_threads');global.self={postMessage:(v,t)=>parentPort.postMessage(v,t)};"+worker+"\nparentPort.on('message',data=>self.onmessage({data}));",{eval:true});
  const send=data=>new Promise((resolve,reject)=>{thread.once('message',resolve);thread.once('error',reject);thread.postMessage(data)});
  try{for(const cfg of configs){
   const req={kind:'pixels',width:w,height:h,pixels,config:cfg,tone:null,sampleMask:cfg.mode==='heal'?mask:null};
   const dense=await send({...req,allowed}),sparse=await send({...req,allowed:null,indices,weights});
   assert.equal(dense.type,'pixels',cfg.mode);assert.deepEqual(sparse,dense,cfg.mode);
   const reuse=await send({...req,allowed:null,indices,weights,omitInputCaches:true,tone:dense.tone??null,base:dense.base??null,frequency:dense.frequency??null});
   assert.deepEqual(reuse,{type:'pixels',active:dense.active},cfg.mode);
  }}finally{await thread.terminate()}
 });
 await test('worker rejects malformed sparse mask and accepts empty protected selection',()=>{
  let result;const c=vm.createContext({self:{postMessage:r=>result=r},Uint8ClampedArray,Uint32Array,Float32Array});vm.runInContext(worker,c);
  const config={mode:'dodge',strength:60,tone:0,texture:70,textureLock:true,naturalLock:true,protectDetails:true,pigmentLock:true};
  const req={kind:'pixels',pixels:new Uint8ClampedArray(64).fill(100),allowed:null,width:4,height:4,tone:null,config};
  for(const [idx,weights] of [[[2,2],[1,1]],[[3,2],[1,1]],[[16],[1]],[[1],[NaN]],[[1],[2]],[[1],[0]],[[1,2],[1]],[[0,1,2,3,4],[1,1,1,1,1]]]){
   c.self.onmessage({data:{...req,indices:Uint32Array.from(idx),weights:Float32Array.from(weights)}});assert.equal(result.type,'error');
  }
  c.self.onmessage({data:{...req,indices:new Uint32Array(0),weights:new Float32Array(0)}});assert.equal(result.type,'pixels');assert.deepEqual(result.active,req.pixels);
 });
 await test('main accepts absent reused caches but rejects unexpected returned copies',()=>{
  for(const unexpected of [false,true]){
   const f=fake();f.fields.mode.value='blemish';f.ctx.base=new Float32Array(1000000);f.ctx.tone=new Float32Array(1000000);
   f.run('renderPixelsInteractive(interactivePixelConfig())');const w=f.created[0];assert.equal(w.data.omitInputCaches,true);
   const r={type:'pixels',active:f.ctx.original.data.slice()};if(unexpected)r.tone=new Float32Array(1000000);
   w.onmessage({data:r});assert.equal(f.run('pixelWorkerFailed'),unexpected);assert.equal(!!f.rendered[0],!unexpected);
  }
 });
 await test('automatic retouch preserves active mask or stops without clearing it',()=>{
  for(const scenario of ['saved','failed','limit','empty']){
   const mask=new Float32Array([scenario==='empty'?0:.7]),layers=Array.from({length:scenario==='limit'?10:0},()=>({})),status={},events=[];let calls=0;
   const c=vm.createContext({mask,layers,diagnosticEvent:(type,details)=>events.push({type,...details}),$:id=>id==='status'?status:{onclick(){calls++;if(scenario==='saved'){layers.push({});mask.fill(0)}}}});
   vm.runInContext(fn('preserveMaskForAuto'),c);
   assert.equal(vm.runInContext("preserveMaskForAuto('oneTouch')",c),scenario==='saved'||scenario==='empty');
   assert.equal(calls,scenario==='saved'||scenario==='failed'?1:0);
   if(scenario==='failed'||scenario==='limit'){assert.ok(mask[0]>0);assert.equal(events[0].type,'auto-blocked')}
   if(scenario==='saved'){assert.equal(mask[0],0);assert.equal(layers.length,1);assert.equal(events[0].type,'auto-mask-preserved')}
  }
 });
 await test('automatic masks exclude visible corrected pixels without modifying layers',()=>{
  const c=vm.createContext({});vm.runInContext(fn('excludeRetouchedCandidates'),c);
  const candidates=new Map([[0,.5],[1,.8],[2,.7],[3,.9],[4,.4]]);
  const layers=[{visible:true,opacity:1,indices:Uint32Array.from([0,1])},{visible:true,opacity:.2,indices:Uint32Array.from([1,2])},{visible:false,indices:Uint32Array.from([3])},{visible:true,opacity:0,indices:Uint32Array.from([4])}];
  assert.equal(c.excludeRetouchedCandidates(candidates,layers),3);
  assert.deepEqual([...candidates],[[3,.9],[4,.4]]);
  assert.deepEqual([...layers[0].indices],[0,1]);
  assert.equal(c.excludeRetouchedCandidates(candidates,layers),0);
 });
 await test('wrinkle contrast bands handle boundaries and invalid measurements',()=>{
  const c=vm.createContext({});vm.runInContext(fn('wrinkleDepthBand'),c);
  for(const [value,expected] of [[NaN,'none'],[Infinity,'none'],[-1,'none'],[3,'none'],[3.01,'fine'],[8.99,'fine'],[9,'medium'],[17.99,'medium'],[18,'deep'],[40,'deep']])assert.equal(c.wrinkleDepthBand(value),expected);
 });
 await test('wrinkle effect measures improvement, regression and empty masks',()=>{
  const c=vm.createContext({wrinkleContrast:(d,w,h,x,y)=>d[y*w+x]});vm.runInContext(fn('sampledMaskIndices')+'\n'+fn('measureWrinkleEffect'),c);
  const a=[20,10,2,30],b=[10,15,1,0],mask=[1,1,1,0];
  const result=c.measureWrinkleEffect(a,b,mask,4,1);
  assert.equal(result.sampled,2);assert.equal(result.improved,1);assert.equal(result.worsened,1);assert.equal(result.reduction,16.7);
  assert.equal(c.measureWrinkleEffect(a,b,[0,0,0,0],4,1).reduction,null);
  assert.equal(c.measureWrinkleEffect(a,a,mask,4,1).reduction,0);
 });
 await test('texture retention distinguishes unchanged detail and flattened texture',()=>{
  const c=vm.createContext({});vm.runInContext(fn('sampledMaskIndices')+'\n'+fn('measureTextureEffect'),c);
  const rgba=values=>Uint8ClampedArray.from(values.flatMap(v=>[v,v,v,255]));
  const a=rgba([100,100,100,100,140,100,100,100,100]),b=rgba(Array(9).fill(100)),half=rgba([100,100,100,100,120,100,100,100,100]),mask=Array(9).fill(1);
  assert.equal(c.measureTextureEffect(a,a,mask,3,3).retention,100);
  assert.equal(c.measureTextureEffect(a,b,mask,3,3).retention,0);
  assert.equal(c.measureTextureEffect(a,half,mask,3,3).retention,50);
  assert.equal(c.measureTextureEffect(b,b,mask,3,3).retention,null);
  assert.equal(c.measureTextureEffect(a,b,Array(9).fill(0),3,3).sampled,0);
 });
 await test('quality warnings respect sample limits and preliminary thresholds',()=>{
  const c=vm.createContext({});vm.runInContext(fn('retouchQualityWarnings'),c);
  for(const [effect,expected] of [
   [{sampled:29,reduction:-20,texture:{sampled:29,retention:0}},[]],
   [{sampled:30,reduction:-1,texture:{sampled:30,retention:64}},['wrinkle-contrast-increased','low-local-detail']],
   [{sampled:30,reduction:4.9},['low-wrinkle-reduction']],
   [{sampled:30,reduction:5,texture:{sampled:30,retention:65}},[]],
   [{sampled:100,reduction:null,texture:{sampled:100,retention:null}},[]],
   [{sampled:100,reduction:20,texture:{sampled:100,retention:100}},[]]
  ])assert.deepEqual(Array.from(c.retouchQualityWarnings(effect)),expected);
 });
 await test('mask sampling covers sparse masks and bounds large samples',()=>{
  const c=vm.createContext({});vm.runInContext(fn('sampledMaskIndices'),c);
  const sparse=new Float32Array(50000);for(const p of [1,177,49999])sparse[p]=1;
  assert.deepEqual(Array.from(c.sampledMaskIndices(sparse)),[1,177,49999]);
  assert.equal(c.sampledMaskIndices(new Float32Array(100)).length,0);
  const dense=new Float32Array(10000).fill(1),indices=Array.from(c.sampledMaskIndices(dense));
  assert.equal(indices.length,2048);assert.equal(new Set(indices).size,2048);
  assert.ok(indices[0]<5&&indices.at(-1)>9994);
 });
 await test('adaptive automatic strength is bounded and responds to score distribution',()=>{
 const c=vm.createContext({});vm.runInContext(fn('adaptiveAutoStrength'),c);
 assert.equal(c.adaptiveAutoStrength([]),0);
 assert.equal(c.adaptiveAutoStrength([0,-1,NaN,Infinity]),0);
 assert.equal(c.adaptiveAutoStrength([.1]),24);
 assert.equal(c.adaptiveAutoStrength([.5]),43);
 assert.equal(c.adaptiveAutoStrength([1,2]),60);
 assert.ok(c.adaptiveAutoStrength([.1,.9])>c.adaptiveAutoStrength([.1]));
 assert.ok(c.adaptiveAutoStrength([.1,.9])<c.adaptiveAutoStrength([.9]));
 });
 await test('quality feedback proposes bounded reductions without increasing strength',()=>{
 const c=vm.createContext({});vm.runInContext(fn('retouchQualityWarnings')+'\n'+fn('suggestQualityStrength'),c);
 const bad={sampled:40,reduction:-2},detail={texture:{sampled:40,retention:50}},good={sampled:40,reduction:20,texture:{sampled:40,retention:90}};
 assert.equal(c.suggestQualityStrength(60,bad),48);
 assert.equal(c.suggestQualityStrength(50,detail),40);
 assert.equal(c.suggestQualityStrength(50,good),50);
 assert.equal(c.suggestQualityStrength(80,good),60);
 assert.equal(c.suggestQualityStrength(50,{sampled:29,reduction:-5}),50);
 assert.equal(c.suggestQualityStrength(0,bad),0);
 assert.equal(c.suggestQualityStrength(NaN,bad),0);
 });
 await test('quality retry accepts only measurable conservative improvements',()=>{
 const c=vm.createContext({});vm.runInContext(fn('acceptQualityRetry'),c);
 const e=(reduction,retention,sampled=40)=>({sampled,reduction,texture:{sampled,retention}});
 assert.equal(c.acceptQualityRetry(e(20,50),e(17,60)),true);
 assert.equal(c.acceptQualityRetry(e(20,50),e(14,60)),false);
 assert.equal(c.acceptQualityRetry(e(20,50),e(20,49)),false);
 assert.equal(c.acceptQualityRetry(e(-2,80),e(1,80)),true);
 assert.equal(c.acceptQualityRetry(e(20,50),e(20,60,29)),false);
 assert.equal(c.acceptQualityRetry(e(20,50),e(20,null)),false);
 assert.equal(c.acceptQualityRetry(e(20,50),e(20,50)),false);
 });
 await test('quality retry accepts, restores or reports failed rollback',()=>{
 for(const [accept,results,expectedStrength,expectedOk,calls] of [[true,[true],48,true,1],[false,[true,true],60,true,2],[false,[false,true],60,true,2],[false,[false,false],60,false,2]]){
 const controls={strength:{value:60},sv:{value:'60%'}},events=[];let count=0;
 const c=vm.createContext({$:k=>controls[k],original:{data:[]},after:{data:[]},mask:[],c:{width:1,height:1},diagnosticActive:true,measureWrinkleEffect:()=>({}),measureTextureEffect:()=>({}),suggestQualityStrength:()=>48,acceptQualityRetry:()=>accept,render:()=>results[count++],diagnosticEvent:(type,details)=>events.push({type,...details})});
 vm.runInContext(fn('runQualityRetry'),c);assert.equal(c.runQualityRetry(true),expectedOk);assert.equal(controls.strength.value,expectedStrength);assert.equal(count,calls);assert.equal(events[0].accepted,accept);
 }
 });
 await test('visible wrinkle lift improves moderate grooves without correcting zero confidence',()=>{
 const c=vm.createContext({});vm.runInContext(fn('adaptiveWrinkleWeight')+'\n'+fn('directionalWrinkleLift'),c);
 assert.equal(c.directionalWrinkleLift(0,20),0);
 assert.ok(c.directionalWrinkleLift(.25,8)>4);
 assert.ok(c.directionalWrinkleLift(.5,12)>9);
 assert.ok(c.directionalWrinkleLift(1,100)<24);
 assert.ok(c.directionalWrinkleLift(1,20)>c.directionalWrinkleLift(.5,12));
 });
 console.log(n+' checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
