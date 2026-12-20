const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n',start);return source.slice(start,source.slice(start,end).endsWith('}')?end:source.indexOf('\n}',start)+2)}
const c=vm.createContext({});
const run=s=>vm.runInContext(s,c);
run(['pigmentDetail','frequencyChannelDelta','frequencyNaturalTexture','applyFrequencyPixel','qualityMetrics','maskedImpact'].map(fn).join('\n'));
run(fn('naturalBounds'));
const tests=[];
function test(name,check){check();tests.push(name);console.log('PASS',name)}
const w=11,h=11,p=60;
test('natural bounds allow broad bilateral grooves but not flat skin',()=>{c.d=new Uint8ClampedArray(11*11*4);for(let y=0;y<11;y++)for(let x=0;x<11;x++){const v=Math.abs(y-5)<=2?100:130;c.d.set([v,v,v,255],(y*11+x)*4)}assert.ok(run('naturalBounds(d,11,11,60)[1]')>15);c.d.fill(100);assert.equal(run('naturalBounds(d,11,11,60)[1]'),0)});
function field(f){const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)d.set(f(x-5,y-5),(y*w+x)*4);return d}
function pigment(f){c.d=field(f);return run('pigmentDetail(d,11,11,60)')}
test('compact chromatic detail recognized independently of complexion',()=>{
 for(const base of [[170,130,100],[105,76,57],[225,191,167]])assert.equal(pigment((x,y)=>[base[0]+(x===0&&y===0?18:0),base[1],base[2],255]),true);
});
test('neutral brightness changes and continuous color gradients not flagged as pigment',()=>{
 assert.equal(pigment((x,y)=>{const a=x===0&&y===0?-25:0;return [180+a,140+a,110+a,255]}),false);
 assert.equal(pigment((x,y)=>[180+2*x,140,110,255]),false);
 assert.equal(pigment(()=>[180,140,110,255]),false);
});
function pixel(src,low,tone,texture,alpha,color,natural){c.src=new Uint8ClampedArray(src);c.dst=c.src.slice();c.low=low;run('applyFrequencyPixel(src,dst,0,low,'+[tone,texture,alpha,color,natural].join(',')+')');return Array.from(c.dst)}
test('shared RGB correction preserves exact channel differences and alpha',()=>{
 const src=[180,120,100,255],q=pixel(src,[100,200,130],8,.1,.7,true,false);
 const shifts=[0,1,2].map(k=>q[k]-src[k]);assert.equal(new Set(shifts).size,1);assert.equal(q[3],255);
});
test('shared headroom prevents clipped color shifts in either direction',()=>{
 assert.deepEqual(pixel([253,160,20,255],null,30,1,1,true,false),[255,162,22,255]);
 assert.deepEqual(pixel([253,160,2,255],null,-30,1,1,true,false),[251,158,0,255]);
});
test('natural setting retains at least half the residual and caps intensity',()=>{
 assert.equal(run('frequencyNaturalTexture(.1,true)'),.5);
 assert.equal(run('frequencyNaturalTexture(.8,true)'),.8);
 assert.equal(run('frequencyNaturalTexture(.1,false)'),.1);
 assert.deepEqual(pixel([100,100,100,255],null,50,1,1,true,true),[118,118,118,255]);
 assert.deepEqual(pixel([100,100,100,255],null,50,1,.5,false,true),[109,109,109,255]);
});
test('quality counts chromatic changes, alpha and newly clipped pixels',()=>{
 c.a=new Uint8ClampedArray([10,20,30,255,100,110,120,255,250,10,20,255]);
 c.b=new Uint8ClampedArray([15,25,35,255,100,120,120,254,255,10,20,255]);
 const q=run('qualityMetrics(a,b)');
 assert.equal(q.changed,3);assert.equal(q.colorChanged,2);assert.equal(q.newClip,1);assert.equal(q.alphaChanged,1);assert.equal(q.percent,100);
});
test('quality reports local contrast ratio only with usable original structure',()=>{
 c.a=field((x,y)=>x===0&&y===0?[100,100,100,255]:[150,150,150,255]);c.b=c.a.slice();c.b.set([125,125,125,255],p*4);
 const q=run('qualityMetrics(a,b,11,11)');assert.equal(q.detailSamples,1);assert.ok(Math.abs(q.detailRatio-50)<1e-8);
 c.a=field(()=>[150,150,150,255]);c.b=c.a.slice();c.b.set([151,151,151,255],p*4);assert.equal(run('qualityMetrics(a,b,11,11).detailRatio'),null);
});
test('masked impact excludes outside pixels and measures weak and chromatic edits',()=>{
 c.a=new Uint8ClampedArray([100,100,100,255,100,100,100,255,100,100,100,255]);c.b=c.a.slice();c.m=[1,.5,0];c.b[0]=101;c.b[8]=200;
 let q=run('maskedImpact(a,b,m)');assert.equal(q.masked,2);assert.equal(q.changed,1);assert.equal(q.meanRGB,1/6);assert.equal(q.weak,true);
 c.b[0]=130;c.b[1]=70;q=run('maskedImpact(a,b,m)');assert.equal(q.meanRGB,10);assert.equal(q.weak,false);
});
console.log(tests.length+' checks passed');

run('function frameCoordinates(frame,x,y){return [x,y]}');run(fn('zoneResultStats'));
test('zone report assigns overlap once and excludes zero mask',()=>{c.a=new Uint8ClampedArray(12);c.b=c.a.slice();c.b[4]=10;c.b[8]=10;c.m=[1,1,0];const q=run("zoneResultStats(a,b,m,3,{},[[0,0,2,2,1,'forehead'],[1,0,2,2,1,'eyes']])");assert.equal(q.forehead.masked,1);assert.equal(q.eyes.masked,1);assert.equal(q.eyes.changed,1)});

run(fn('filterProblemCandidates'));
test('problem search only narrows safe candidate map, preserves weights and reports zones',()=>{c.candidates=new Map([[0,.8],[1,.7],[2,.4],[3,.6]]);const q=run("filterProblemCandidates(candidates,4,{},[[0,0,2,2,1,'forehead'],[3,0,2,2,1,'eyes']],p=>[.5,.1,NaN,.8][p])");assert.equal(q.eligible,4);assert.equal(q.detected,2);assert.equal(q.zones.forehead,1);assert.equal(q.zones.eyes,1);assert.deepEqual([...c.candidates],[[0,.8],[3,.6]])});
test('no confident wrinkles returns empty candidates without adding pixels',()=>{c.candidates=new Map([[2,.5]]);const q=run("filterProblemCandidates(candidates,4,{},[[2,0,2,2,1,'forehead']],()=>0)");assert.equal(q.detected,0);assert.equal(c.candidates.size,0)});


run(fn('autoEnhanceMaskWeight'));
test('auto mask preserves zero and full weight without double feathering',()=>{assert.equal(run('autoEnhanceMaskWeight(0)'),0);assert.equal(run('autoEnhanceMaskWeight(1)'),1);for(let i=1;i<100;i++){const a=i/100,v=run('autoEnhanceMaskWeight('+a+')');assert.ok(v>=a&&v<=1&&v<=a*1.125)}const worker=fs.readFileSync(require('node:path').join(__dirname,'../filter-worker.js'),'utf8');assert.ok(worker.includes(fn('autoEnhanceMaskWeight')))});
run(fn('paintChangeMap'));
test('change map highlights actual RGB changes only, never modifies result or alpha',()=>{c.a=new Uint8ClampedArray([10,20,30,255,10,20,30,255,10,20,30,255]);c.b=c.a.slice();c.b[0]=11;c.b[4]=15;c.b[11]=254;c.preview=c.b.slice();c.m=[1,0,1];const q=run('paintChangeMap(a,b,preview,m)');assert.equal(q.changed,2);assert.equal(q.weak,1);assert.equal(q.visible,1);assert.equal(q.active,1);assert.deepEqual([...c.b],[11,20,30,255,15,20,30,255,10,20,30,254]);assert.deepEqual([...c.preview.slice(8)],[10,20,30,254]);assert.equal(c.preview[3],255);assert.notEqual(c.preview[0],11)});

run(fn('wrinkleContrast'));
test('broad soft elongated groove is recognized, but flat skin and linear light gradient are not',()=>{const field=(f)=>{const a=new Uint8ClampedArray(31*31*4);for(let y=0;y<31;y++)for(let x=0;x<31;x++){const v=f(x,y);a.set([v,v,v,255],(y*31+x)*4)}return a};c.d=field((x,y)=>Math.abs(y-15)<=4?120:130);assert.ok(run('wrinkleContrast(d,31,31,15,15)')>=9);assert.ok(run('naturalBounds(d,31,31,480)[1]')>=6);c.d=field(()=>120);assert.equal(run('wrinkleContrast(d,31,31,15,15)'),0);c.d=field((x,y)=>100+y);assert.equal(run('wrinkleContrast(d,31,31,15,15)'),0)});
test('subtle candidates are reported separately without accepting weak noise or changing safe weights',()=>{c.candidates=new Map([[0,.8],[1,.7],[2,.4]]);const q=run("filterProblemCandidates(candidates,3,{},[[1,0,3,2,1,'forehead']],p=>[.15,.09,.5][p])");assert.equal(q.detected,2);assert.equal(q.faint,1);assert.equal(q.strong,1);assert.deepEqual([...c.candidates],[[0,.8],[2,.4]])});

run(fn('unchangedSampleSignals'));
test('unchanged signals count mutually exclusive blockers on a bounded sample',()=>{c.a=new Uint8ClampedArray(24);c.b=c.a.slice();c.b[0]=1;c.m=[1,1,1,1,.1,1];const q=run('unchangedSampleSignals(a,b,m,[0,1,2,3,4,5],6,x=>x===1,p=>p===3?0:1,p=>p===2,()=>false,85)');assert.equal(q.sampled,6);assert.equal(q.unchanged,5);assert.equal(q.protected,1);assert.equal(q.pigment,1);assert.equal(q.lowConfidence,1);assert.equal(q.softMask,1);assert.equal(q.other,1)});
test('zone report includes mask pixels outside all predefined face ellipses',()=>{c.a=new Uint8ClampedArray(12);c.b=c.a.slice();c.b[8]=2;c.m=[1,0,1];const q=run("zoneResultStats(a,b,m,3,{},[[0,0,.4,.4,1,'forehead']])");assert.equal(q.other.masked,1);assert.equal(q.other.changed,1);assert.equal(q.forehead.masked,1)});

run([fn('adaptiveWrinkleWeight'),fn('directionalWrinkleLift'),fn('enhancementDelta')].join('\n'));run('function naturalLimit(raw,d,w,h,p){const b=naturalBounds(d,w,h,p);return Math.max(b[0],Math.min(raw,b[1]))}');
test('deep automatic correction amplifies supported grooves within natural bound and leaves flat skin unchanged',()=>{c.d=new Uint8ClampedArray(31*31*4);for(let y=0;y<31;y++)for(let x=0;x<31;x++){const v=Math.abs(y-15)<=2?115:130;c.d.set([v,v,v,255],(y*31+x)*4)}const low=run('enhancementDelta(0,.25,7,.7,115,d,31,31,480,{wrinkle:1,tone:1,shine:1,depth:1})'),high=run('enhancementDelta(0,.25,7,.7,115,d,31,31,480,{wrinkle:1,tone:1,shine:1,depth:1.6})');assert.ok(high>low);assert.ok(high<=run('naturalBounds(d,31,31,480)[1]'));assert.ok(run('enhancementDelta(-10,.25,7,.7,115,d,31,31,480,{wrinkle:1,tone:1,shine:1,depth:1.6})')>0);c.d.fill(120);assert.equal(run('enhancementDelta(0,0,0,1,120,d,31,31,480,{wrinkle:1,tone:1,shine:1,depth:1.8})'),0)});

run(fn('faceZoneAreas'));
test('forehead area covers a wider side region while leaving other zones unselected',()=>{c.points=Array.from({length:468},()=>({x:.5,y:.5}));c.points[10]={x:.5,y:.1};c.points[107]={x:.3,y:.4};c.points[336]={x:.7,y:.4};const a=run("faceZoneAreas(points,1,1,{},['forehead'],{forehead:1})");assert.equal(a.length,1);assert.equal(a[0][5],'forehead');assert.ok(a[0][2]>.31);assert.ok(a[0][3]>.3*.36);});

run(fn('isDelayedClick'));
test('only stale delayed button events are rejected, ordinary clicks and epoch timestamps work',()=>{assert.equal(run('isDelayedClick(100,120,0)'),false);assert.equal(run('isDelayedClick(100,1300,0)'),true);assert.equal(run('isDelayedClick(1700000000100,1300,1700000000000)'),true);assert.equal(run('isDelayedClick(0,1300,0)'),false)});
