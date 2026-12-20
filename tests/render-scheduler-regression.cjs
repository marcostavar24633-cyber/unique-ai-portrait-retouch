const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n',start);return source.slice(start,source.slice(start,end).endsWith('}')?end:source.indexOf('\n}',start)+2)}
let n=0;function test(name,check){check();n++;console.log('PASS',name)}
const tasks=new Map(),cancelled=[],calls=[];let next=0;
const context=vm.createContext({requestAnimationFrame:f=>{const id=next++;tasks.set(id,f);return id},cancelAnimationFrame:id=>cancelled.push(id),renderInteractive:()=>calls.push('render'),cancelFilterJob:()=>{},cancelPixelJob:()=>{},refreshCurtain:()=>calls.push('curtain')});
const run=s=>vm.runInContext(s,context);
run('let scheduledRender=null,scheduledCurtain=null;'+['makeRenderScheduler','scheduleRender','scheduleCurtain','cancelScheduledRender'].map(fn).join('\n'));
function fire(id){const f=tasks.get(id);assert.ok(f);tasks.delete(id);f()}
test('rapid render requests are coalesced, including RAF id zero',()=>{run('scheduleRender();scheduleRender();scheduleRender()');assert.equal(next,1);fire(0);assert.deepEqual(calls,['render']);assert.equal(run('scheduledRender.pending()'),false)});
test('cancelled callback cannot steal newer render or run stale work',()=>{run('scheduleRender();cancelScheduledRender();scheduleRender()');assert.deepEqual(cancelled,[1]);fire(1);assert.equal(run('scheduledRender.pending()'),true);assert.deepEqual(calls,['render']);fire(2);assert.deepEqual(calls,['render','render'])});
test('full render supersedes pending compare refresh, and compare cannot enqueue while render pending',()=>{run('scheduleCurtain();scheduleCurtain();scheduleRender();scheduleCurtain()');assert.equal(next,5);assert.ok(cancelled.includes(3));fire(3);assert.equal(calls.includes('curtain'),false);fire(4);assert.deepEqual(calls,['render','render','render'])});
test('curtain changes use one animation frame',()=>{run('scheduleCurtain();scheduleCurtain()');assert.equal(next,6);fire(5);assert.equal(calls.at(-1),'curtain')});
const drawCalls=[],before={label:'before'},after={label:'after'},field={value:50};
const preview=vm.createContext({original:before,after,compare:true,c:{width:10,height:6},ctx:{putImageData:(...a)=>drawCalls.push(a)},$:()=>field,drawCurtain:()=>drawCalls.push(['handle'])});
vm.runInContext(fn('refreshCurtain'),preview);
test('compare draws distinct non-overlapping dirty rectangles directly from source images',()=>{vm.runInContext('refreshCurtain()',preview);assert.deepEqual(drawCalls,[[before,0,0,0,0,5,6],[after,0,0,5,0,5,6],['handle']])});
test('compare at both ends draws exactly one source without allocation',()=>{drawCalls.length=0;field.value=0;vm.runInContext('refreshCurtain()',preview);assert.deepEqual(drawCalls,[[after,0,0,0,0,10,6],['handle']]);drawCalls.length=0;field.value=100;vm.runInContext('refreshCurtain()',preview);assert.deepEqual(drawCalls,[[before,0,0,0,0,10,6],['handle']]);drawCalls.length=0;preview.after=null;vm.runInContext('refreshCurtain()',preview);assert.equal(drawCalls.length,0)});
const brushEvents=[],controls={radius:{value:12},mode:{value:'wrinkle'},status:{textContent:''}};
const brush=vm.createContext({original:{},mask:[0],c:{width:2000,height:2000,getBoundingClientRect:()=>({left:0,top:0,width:2000,height:2000})},down:true,panMode:false,stroke:new Map(),last:null,showBefore:true,history:[],$:id=>controls[id],dab(){},scheduleRender:()=>brushEvents.push('schedule'),cancelScheduledRender:()=>brushEvents.push('cancel'),queueAutosave:()=>brushEvents.push('save')});
vm.runInContext('let strokeRenderDeferred=false;'+['deferStrokeRender','paint','finish'].map(fn).join('\n'),brush);
test('4 MP brush defers full render until release but still updates mask and history',()=>{brush.dab=()=>{brush.stroke.set(0,0);brush.mask[0]=1};vm.runInContext('paint({clientX:10,clientY:10});paint({clientX:20,clientY:20})',brush);assert.deepEqual(brushEvents,['cancel']);assert.equal(brush.mask[0],1);assert.equal(brush.showBefore,false);assert.match(controls.status.textContent,/после окончания/);vm.runInContext('finish();finish()',brush);assert.deepEqual(brushEvents,['cancel','save','schedule']);assert.equal(brush.history.length,1);assert.equal(brush.down,false)});
test('small brush keeps live scheduled preview',()=>{brushEvents.length=0;brush.c.width=100;brush.c.height=100;brush.down=true;brush.stroke=new Map();vm.runInContext('paint({clientX:10,clientY:10});finish()',brush);assert.deepEqual(brushEvents,['schedule','save'])});
console.log(n+' checks passed');
