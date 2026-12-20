const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../app.js'), 'utf8');
const line = (name, code=source) => {
  const match=code.split('\n').find(l=>l.startsWith('function '+name+'('));
  assert.ok(match, name);if(match.endsWith('}'))return match;const start=code.indexOf(match);return code.slice(start,code.indexOf('\n}',start)+2);
};
const w=7,h=7;
const pixels=new Uint8ClampedArray(w*h*4);
for(let p=0;p<w*h;p++)pixels.set([100+(p*13)%70,90+(p*7)%60,75+(p*11)%80,255],p*4);
const fields = new Map(), reads = new Map();
const el = k => {
 if(!fields.has(k))fields.set(k,{checked:false,value:'0',type:'text',tagName:'INPUT',setAttribute(){},previousElementSibling:{}});
 return fields.get(k);
};
for(const [k,v] of Object.entries({mode:'frequency',strength:'80',texture:'30',tone:'20',radius:'12',frequencyScale:'100'}))el(k).value=v;
el('frequencyScale').tagName='SELECT';
el('frequencyScale').options=[50,100,200].map(value=>({value:String(value)}));
const context=vm.createContext({
 $:k=>{reads.set(k,(reads.get(k)||0)+1);return el(k);},
 original:{width:w,height:h,data:pixels},c:{width:w,height:h},mask:new Float32Array(w*h),
 base:new Float32Array(w*h),tone:new Float32Array(w*h).fill(2),layers:[],after:null,
 showBefore:false,compare:false,showMask:false,showChangeMap:false,problemPreview:null,showIdentity:false,identitySource:null,identityGuard:null,identityMap:null,
 ctx:{putImageData(){}},ImageData:class{constructor(data,width,height){Object.assign(this,{data,width,height})}},
 performance, queueAutosave(){},cancelScheduledRender(){},updateActiveTool(){},recordRenderTime(){},enhanceWeight:()=>1,
 cachedSkinMetric:()=>1,cachedWrinkleWeight:()=>0.5,cachedWrinkleContrast:()=>21,pigmentDetail:()=>false,darkDetail:()=>false,textureRetention:()=>1
});
const helpers=['retouchBufferNeeds','composeRetouch','auditComposite','pigmentDetail','applyFrequencyPixel','frequencyNaturalTexture','adaptiveWrinkleWeight','directionalWrinkleLift','retouchEdgeWeight','autoEnhanceMaskWeight','paintChangeMap','drawRetouchPreview','frequencyRadius','getRgbFrequencyLow','buildRgbFrequencyLow','frequencyChannelDelta','frequencyTextureWeight','frequencySelectiveWeight','render'];
vm.runInContext('let rgbFrequencySource=null,rgbFrequencyLow=null,rgbFrequencyRadius=0;'+helpers.map(k=>line(k)).join('\n')+'\nlet builds=0;const actualBuild=buildRgbFrequencyLow;buildRgbFrequencyLow=(...args)=>{builds++;return actualBuild(...args)};',context);
const run = code=>vm.runInContext(code,context);
const checks=[];
function test(name, fn){fn();checks.push(name);console.log('PASS', name)}
test('empty mask skips RGB allocation',()=>{run('render()');assert.equal(run('builds'),0);assert.deepEqual(Array.from(context.after.data),Array.from(pixels))});
test('frequency render caches one blur and reads scale once',()=>{context.mask[10]=0.5;context.mask[11]=1;reads.clear();run('render()');assert.equal(run('builds'),1);assert.equal(reads.get('frequencyScale'),1);run('render()');assert.equal(run('builds'),1)});
test('masked RGB matches reference; pixels outside and alpha unchanged',()=>{const low=run('rgbFrequencyLow');for(let p=0;p<w*h;p++){for(let k=0;k<4;k++){const i=p*4+k;let expected=pixels[i];if(k<3&&context.mask[p])expected=new Uint8ClampedArray([expected+context.mask[p]*.8*(.4-(expected-low[p*3+k])*.7)])[0];assert.equal(context.after.data[i],expected)}}});
test('zero intensity skips blur for new source',()=>{context.original={...context.original};el('strength').value='0';run('render()');assert.equal(run('builds'),1);assert.deepEqual(Array.from(context.after.data),Array.from(pixels));el('strength').value='80'});
test('100% texture and zero tone skip blur',()=>{el('texture').value='100';el('tone').value='0';run('render()');assert.equal(run('builds'),1);assert.deepEqual(Array.from(context.after.data),Array.from(pixels));el('texture').value='30';el('tone').value='20'});
test('source change recomputes blur',()=>{run('render()');assert.equal(run('builds'),2)});
test('cache invalidation releases buffers and old source refs',()=>{const start=source.indexOf('function resetImageCaches(){'),end=source.indexOf('\n}',start)+2;run('let wrinkleCacheSource=original,wrinkleCache=[1],skinMetricSource=original,skinMetricCache=new Map([[1,2]]),enhanceFace={source:original},autoMaskSource=original,autoMaskSnapshot=[1],renderStatsSource=original,renderStats=[1];'+source.slice(start,end)+';resetImageCaches()');assert.equal(run('rgbFrequencyLow'),null);assert.equal(run('rgbFrequencySource'),null);assert.equal(run('skinMetricCache.size'),0);assert.equal(run('wrinkleCache'),null);assert.equal(run('autoMaskSource'),null);context.base=new Float32Array(w*h);context.tone=new Float32Array(w*h).fill(2)});
test('project settings restore checkboxes and scale; legacy fields remain compatible',()=>{const start=source.indexOf('const projectFields='),end=source.indexOf('function validateSavedProject(',start);run(source.slice(start,end));el('frequencyScale').value='200';el('frequencyWrinkles').checked=false;el('textureLock').checked=true;const settings=run('captureProjectSettings()');el('frequencyScale').value='50';el('frequencyWrinkles').checked=true;el('textureLock').checked=false;context.settings=settings;run('restoreProjectSettings(settings)');assert.equal(el('frequencyScale').value,'200');assert.equal(el('frequencyWrinkles').checked,false);assert.equal(el('textureLock').checked,true);run('restoreProjectSettings({frequencyScale:"invalid",frequencyWrinkles:"false",strength:"25"})');assert.equal(el('frequencyScale').value,'200');assert.equal(el('frequencyWrinkles').checked,false);assert.equal(el('strength').value,'25')});
test('adaptive wrinkle mode corrects scored line even with zero legacy base',()=>{el('mode').value='wrinkle';el('adaptiveWrinkle').checked=true;el('tone').value='0';el('texture').value='0';context.cachedWrinkleWeight=()=>1;run('render()');assert.ok(context.after.data[11*4]>pixels[11*4]);assert.equal(context.after.data[0],pixels[0]);assert.equal(context.after.data[11*4+3],255)});
test('dark-detail guard blocks manual wrinkle correction',()=>{el('protectDetails').checked=true;el('textureLock').checked=false;context.cachedSkinMetric=(key,p)=>key==='details'&&p===11;run('render()');assert.equal(context.after.data[11*4],pixels[11*4]);assert.ok(context.after.data[10*4]>pixels[10*4]);el('protectDetails').checked=false});
test('recognized identity guard restores protected pixels inside mask',()=>{context.identitySource=context.original;context.identityGuard=(x,y)=>y*w+x===11;run('render()');assert.equal(context.after.data[11*4],pixels[11*4]);assert.ok(context.after.data[10*4]>pixels[10*4]);context.identityGuard=null});
test('pigment lock uses equal RGB shifts and preserves protected local color',()=>{el('mode').value='frequency';el('pigmentLock').checked=true;el('strength').value='80';el('texture').value='0';el('tone').value='20';context.cachedSkinMetric=(key,p)=>key==='pigment'&&p===11;run('render()');for(let k=0;k<4;k++)assert.equal(context.after.data[11*4+k],pixels[11*4+k]);const i=10*4;const shifts=[0,1,2].map(k=>context.after.data[i+k]-pixels[i+k]);assert.equal(new Set(shifts).size,1);assert.notEqual(shifts[0],0);el('pigmentLock').checked=false});
test('tone-only frequency operation skips RGB blur for new source',()=>{const builds=run('builds');context.original={...context.original};el('texture').value='100';el('tone').value='100';el('strength').value='100';run('render()');assert.equal(run('builds'),builds);assert.ok(context.after.data[11*4]>pixels[11*4]);});
test('pigment lock is persisted in project settings',()=>{el('pigmentLock').checked=true;context.settings=run('captureProjectSettings()');el('pigmentLock').checked=false;run('restoreProjectSettings(settings)');assert.equal(el('pigmentLock').checked,true)});
test('empty mask on fresh source does not allocate correction or tone buffers',()=>{context.base=null;context.tone=null;context.mask.fill(0);el('mode').value='frequency';el('tone').value='100';el('strength').value='80';assert.equal(run('render()'),true);assert.equal(context.base,null);assert.equal(context.tone,null)});
test('zero strength on fresh source does not allocate buffers even with mask',()=>{context.mask[10]=1;el('mode').value='wrinkle';el('adaptiveWrinkle').checked=false;el('strength').value='0';assert.equal(run('render()'),true);assert.equal(context.base,null);assert.equal(context.tone,null)});
test('protected active pixels skip expensive per-pixel analysis',()=>{
 context.mask.fill(0);context.mask[10]=1;context.identitySource=context.original;context.identityGuard=(x,y)=>y*w+x===10;
 el('mode').value='frequency';el('strength').value='80';el('texture').value='30';el('tone').value='0';el('pigmentLock').checked=true;
 context.cachedSkinMetric=()=>{throw Error('protected pixel analyzed')};
 assert.equal(run('render()'),true);assert.deepEqual(Array.from(context.after.data),Array.from(pixels));
 context.identityGuard=null;el('pigmentLock').checked=false;context.cachedSkinMetric=()=>1;
});
test('visible layers cannot override protected pixel or alpha despite early guard',()=>{
 context.mask.fill(0);context.mask[10]=1;context.identitySource=context.original;context.identityGuard=(x,y)=>y*w+x===10;
 context.layers=[{visible:true,opacity:1,indices:[10,11],deltas:[20,20,20,10,10,10]}];el('strength').value='80';
 assert.equal(run('render()'),true);
 for(let k=0;k<4;k++)assert.equal(context.after.data[10*4+k],pixels[10*4+k]);
 for(let k=0;k<3;k++)assert.equal(context.after.data[11*4+k],pixels[11*4+k]+10);
 assert.equal(context.after.data[11*4+3],pixels[11*4+3]);
 context.layers=[];context.identityGuard=null;
});
test('compare renderer avoids allocating an extra image buffer',()=>{
 let allocations=0,draws=[];const previous=context.ImageData,ctx=context.ctx;
 context.ImageData=class extends previous{constructor(...a){super(...a);allocations++}};
 context.ctx={putImageData:(...a)=>draws.push(a)};context.drawCurtain=()=>{};run(line('refreshCurtain'));
 context.compare=true;el('compareRange').value='50';context.mask.fill(0);context.mask[10]=1;
 assert.equal(run('render()'),true);assert.equal(allocations,1);assert.equal(draws.length,2);
 assert.equal(draws[0][0],context.original);assert.equal(draws[1][0],context.after);
 context.compare=false;context.ctx=ctx;context.ImageData=previous;
});
test('overlapping preview overlays share one scratch image without modifying export pixels',()=>{
 let allocations=0,drawn;const previous=context.ImageData,ctx=context.ctx;
 context.ImageData=class extends previous{constructor(...a){super(...a);allocations++}};
 context.ctx={putImageData:im=>drawn=im};context.showMask=true;context.showIdentity=true;context.identitySource=context.original;context.identityGuard=(x,y)=>x===0;context.identityMap=null;
 el('intensityMap').checked=true;context.intensityColor=()=>[255,0,0];context.mask.fill(0);context.mask[10]=1;
 assert.equal(run('render()'),true);assert.equal(allocations,2);assert.notEqual(drawn,context.after);assert.notEqual(drawn,context.original);
 assert.equal(run('auditComposite(original.data,after.data,mask,c.width,c.height,identityGuard).ok'),true);
 context.showMask=false;context.showIdentity=false;context.identityGuard=null;el('intensityMap').checked=false;context.ctx=ctx;context.ImageData=previous;
});
test('change map preview uses actual differences without modifying exported image',()=>{
 let drawn;const ctx=context.ctx;context.ctx={putImageData:im=>drawn=im};context.showChangeMap=false;context.mask.fill(0);context.mask[10]=1;
 assert.equal(run('render()'),true);const output=Array.from(context.after.data);
 context.showChangeMap=true;assert.equal(run('render()'),true);assert.deepEqual(Array.from(context.after.data),output);assert.notEqual(drawn,context.after);assert.match(el('changeMapStatus').textContent,/Фактические изменения:/);
 context.showChangeMap=false;context.ctx=ctx;
});
test('mask button exits curtain mode and shows actual mask instead of hidden active toggle',()=>{
 const start=source.indexOf("$('maskView').onclick="),end=source.indexOf(";$('strength').oninput",start);assert.ok(start>=0&&end>start);
 const controls=new Map(),el=k=>{if(!controls.has(k))controls.set(k,{setAttribute(){}});return controls.get(k)};
 const c=vm.createContext({$:el,original:{},down:false,showMask:true,showChangeMap:false,compare:true,showBefore:false,renderViewOnly(){}});vm.runInContext(source.slice(start,end),c);el('maskView').onclick();assert.equal(c.compare,false);assert.equal(c.showMask,true);assert.equal(el('compareControls').hidden,true);el('maskView').onclick();assert.equal(c.showMask,false);
});
test('view-only redraw never runs pixel calculation or cancels pending work',()=>{let calls=0;const controls=new Map(),el=k=>{if(!controls.has(k))controls.set(k,{setAttribute(){}});return controls.get(k)};const c=vm.createContext({$:el,original:{},after:{},showBefore:false,compare:false,showMask:true,showIdentity:false,updateActiveTool(){},drawRetouchPreview(){calls++},scheduleRender(){throw Error('unexpected recalculation')}});vm.runInContext(line('renderViewOnly'),c);assert.equal(vm.runInContext('renderViewOnly()',c),true);assert.equal(calls,1)});
console.log(checks.length+' checks passed');
