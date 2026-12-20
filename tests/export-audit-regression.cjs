const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n',start);return source.slice(start,source.slice(start,end).endsWith('}')?end:source.indexOf('\n}',start)+2)}
const c=vm.createContext({});
const run=s=>vm.runInContext(s,c);
run(['auditComposite','equalPixels','qualityWarnings'].map(fn).join('\n'));
const tests=[];
function test(name,check){check();tests.push(name);console.log('PASS',name)}
c.a=new Uint8ClampedArray([10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255]);c.covered=new Uint8Array([0,1,1,0]);
function audit(edits,guard='null'){c.b=c.a.slice();for(const [i,v] of edits)c.b[i]=v;return run('auditComposite(a,b,covered,2,2,'+guard+')')}
test('valid local RGB changes pass',()=>{const q=audit([[4,41]]);assert.equal(q.ok,true);assert.equal(q.changed,1)});
test('outside pixel is rejected',()=>{const q=audit([[0,11]]);assert.equal(q.ok,false);assert.equal(q.outside,1)});
test('protected pixel is rejected inside mask',()=>{const q=audit([[8,71]],'(x,y)=>x===0&&y===1');assert.equal(q.ok,false);assert.equal(q.protectedDiff,1)});
test('alpha modification rejected even inside mask',()=>{const q=audit([[7,254]]);assert.equal(q.ok,false);assert.equal(q.alphaChanged,1)});
test('wrong dimensions and mask lengths rejected',()=>{assert.equal(run('auditComposite(a,a,covered,3,2,null).ok'),false);assert.equal(run('auditComposite(a,a,new Uint8Array(1),2,2,null).ok'),false)});
test('PNG comparator detects any channel or length difference',()=>{assert.equal(run('equalPixels(a,a.slice())'),true);assert.equal(run('equalPixels(a,a.slice(1))'),false);c.b=c.a.slice();c.b[15]=254;assert.equal(run('equalPixels(a,b)'),false)});
test('quality warnings distinguish clipping, contrast loss and amplification',()=>{assert.equal(run('qualityWarnings({newClip:1,alphaChanged:1,detailSamples:16,detailRatio:20}).length'),3);assert.equal(run('qualityWarnings({detailSamples:16,detailRatio:180}).length'),1);assert.equal(run('qualityWarnings({detailSamples:2,detailRatio:0}).length'),0);assert.equal(run('qualityWarnings({detailSamples:20,detailRatio:100}).length'),0)});
async function exportCase(options={}){
 let downloads=0,renderCalls=0,closed=0;
 const button={disabled:false},status={textContent:'ready'},source={};
 const current=new Uint8ClampedArray([10,20,30,255]),stale=new Uint8ClampedArray([99,20,30,255]);
 let written;
 const canvas={width:0,height:0,getContext:()=>({putImageData:r=>{written=r.data.slice()},clearRect(){},drawImage(){},getImageData:()=>({data:options.mismatch?stale:written})}),toBlob:cb=>cb(options.nullBlob?null:{})};
 const ctx=vm.createContext({$:id=>id==='save'?button:status,original:source,pixelJob:null,down:false,after:{width:1,height:1,data:stale},
 document:{createElement:tag=>tag==='canvas'?canvas:{click(){downloads++}}},
 URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout:f=>f(),
 createImageBitmap:async()=>({width:options.wrongSize?2:1,height:1,close(){closed++}})});
 ctx.render=()=>{renderCalls++;ctx.after=options.renderError?null:{width:1,height:1,data:current};return !options.renderError};
 vm.runInContext(fn('equalPixels')+'\nasync '+fn('prepareExportFrame')+'\nasync '+fn('exportRetouched'),ctx);
 let resolve,matching=true;
 if(options.pending){ctx.pixelJob={promise:new Promise(r=>resolve=r)};ctx.pixelJobCurrent=()=>matching;ctx.interactivePixelConfig=()=>({});}
 const task=vm.runInContext('exportRetouched()',ctx);
 if(options.pending){assert.equal(button.disabled,true);assert.equal(renderCalls,0);ctx.after={width:1,height:1,data:current};if(options.pendingStale)matching=false;if(options.pendingSource)ctx.original={};resolve(!options.pendingFail);}
 await task;
 return {downloads,renderCalls,closed,button,status,written,current,canvas};
}
(async()=>{
 let r=await exportCase();assert.equal(r.downloads,1);assert.equal(r.renderCalls,1);assert.deepEqual(r.written,r.current);assert.equal(r.closed,1);assert.equal(r.button.disabled,false);assert.equal(r.canvas.width,0);assert.equal(r.canvas.height,0);console.log('PASS export rerenders and downloads verified current frame');
 for(const [name,opts] of Object.entries({mismatch:{mismatch:true},size:{wrongSize:true},encoding:{nullBlob:true},render:{renderError:true}})){
  r=await exportCase(opts);assert.equal(r.downloads,0,name);assert.equal(r.button.disabled,false);if(name!=='render')assert.match(r.status.textContent,/Экспорт остановлен/);console.log('PASS export rejects '+name+' failure');
 }
 r=await exportCase({pending:true});assert.equal(r.downloads,1);assert.equal(r.renderCalls,0);assert.deepEqual(r.written,r.current);assert.equal(r.canvas.width,0);assert.equal(r.canvas.height,0);console.log('PASS export awaits matching worker without re-render');
 for(const name of ['pendingStale','pendingSource','pendingFail']){r=await exportCase({pending:true,[name]:true});assert.equal(r.downloads,0,name);assert.equal(r.renderCalls,0);assert.equal(r.button.disabled,false);console.log('PASS export rejects '+name);}
 console.log((tests.length+9)+' checks passed');
})().catch(err=>{console.error(err);process.exitCode=1});
