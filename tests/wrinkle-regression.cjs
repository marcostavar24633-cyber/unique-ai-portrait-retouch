const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){
 const start=source.indexOf('function '+name+'(');
 assert.ok(start>=0,name);
 const end=source.indexOf('\n',start);
 if(source.slice(start,end).endsWith('}'))return source.slice(start,end);
 return source.slice(start,source.indexOf('\n}',start)+2);
}
const w=31,h=31,cx=15,cy=15;
function fixture(test){const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=test(x-cx,y-cy)?110:150,i=(y*w+x)*4;d.set([a,a,a,255],i)}return d}
const context=vm.createContext({});
const run=code=>vm.runInContext(code,context);
run(['wrinkleContrast','wrinkleConfidence','wrinkleScore','adaptiveWrinkleWeight','directionalWrinkleLift','directionalToneTarget','reconstructedWrinkleLift','retouchEdgeWeight','textureRetention','darkDetail','enhancementDelta'].map(fn).join('\n'));
const score=d=>{context.d=d;return run('wrinkleScore(d,31,31,15,15)')};
const tests=[];
function test(name,check){check();tests.push(name);console.log('PASS',name)}
test('horizontal, vertical and both diagonal lines have equal score and lift',()=>{
 const scores=[(x,y)=>y===0,(x,y)=>x===0,(x,y)=>x===y,(x,y)=>x===-y].map(f=>score(fixture(f)));
 for(const s of scores)assert.ok(s>.9);
 assert.equal(new Set(scores).size,1);
 for(const s of scores)assert.ok(run('directionalWrinkleLift('+s+')')>10);
});
test('flat skin and isolated pore not detected as lines',()=>{assert.equal(score(fixture(()=>false)),0);assert.equal(score(fixture((x,y)=>x===0&&y===0)),0)});
test('one-sided line endpoint lower confidence than continuous line',()=>{const end=score(fixture((x,y)=>y===0&&x>=0));const full=score(fixture((x,y)=>y===0));assert.ok(end<full*.5)});
test('frame edge cannot produce an out-of-bounds line score',()=>{context.d=fixture((x,y)=>x===-cx);assert.equal(run('wrinkleScore(d,31,31,0,15)'),0)});
test('compact dark detail retained while straight line can be treated',()=>{context.d=fixture((x,y)=>x===0&&y===0);assert.equal(run('darkDetail(d,31,31,480)'),true);context.d=fixture((x,y)=>y===0);assert.equal(run('darkDetail(d,31,31,480)'),false)});
test('edge attenuation monotonic, never grows mask, preserves strong interior',()=>{let prev=0;for(let i=0;i<=100;i++){const a=i/100,v=run('retouchEdgeWeight('+a+')');assert.ok(v>=prev-1e-10&&v<=a+1e-10);if(a>=.25)assert.equal(v,a);prev=v}assert.equal(run('retouchEdgeWeight(0)'),0);assert.ok(run('retouchEdgeWeight(.05)')<.025)});
test('directional lift is bounded, nonnegative, monotonic',()=>{let prev=0;for(let i=0;i<=100;i++){const v=run('directionalWrinkleLift('+i/100+')');assert.ok(v>=prev&&v<=24);prev=v}assert.equal(run('directionalWrinkleLift(NaN)'),0)});
test('auto enhancement wrinkle term follows directional score, preserves zero weight',()=>{context.d=fixture((x,y)=>y===0);run('function naturalLimit(v){return v}');const weights='{wrinkle:1,tone:0,shine:0}';assert.ok(run('enhancementDelta(0,1,21,1,150,d,31,31,480,'+weights+')')>10);assert.equal(run('enhancementDelta(0,0,0,1,150,null,31,31,480,'+weights+')'),0);assert.equal(run('enhancementDelta(0,1,21,1,150,null,31,31,480,{wrinkle:0,tone:0,shine:0})'),0)});
function shade(value){const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=value(x-cx,y-cy);d.set([a,a,a,255],(y*w+x)*4)}return d}
function contrast(d){context.d=d;return run('wrinkleContrast(d,31,31,15,15)')}
test('monotonic lighting and step shadow do not imitate a dark groove',()=>{
 assert.equal(contrast(shade((x,y)=>150+2*x+y)),0);
 assert.equal(contrast(shade((x,y)=>x<0?100:170)),0);
});
test('groove on a lighting gradient retains most of its confidence',()=>{
 const flat=contrast(shade((x,y)=>150-(x===0?20:0)));
 const uneven=contrast(shade((x,y)=>150+2*x-(x===0?20:0)));
 assert.ok(uneven>=flat*.85&&uneven<=flat);
});
test('depth remains distinguishable when both scores saturate',()=>{
 const shallow=contrast(shade((x,y)=>150-(x===0?22:0)));
 const deep=contrast(shade((x,y)=>150-(x===0?45:0)));
 assert.ok(deep>shallow);
 assert.equal(run('wrinkleConfidence('+deep+')'),1);
 assert.equal(run('wrinkleConfidence('+shallow+')'),1);
 assert.ok(run('directionalWrinkleLift(1,'+deep+')')>run('directionalWrinkleLift(1,'+shallow+')'));
 assert.ok(run('directionalWrinkleLift(1,'+deep+')')<=24);
});
test('low contrast lines have much weaker lift',()=>{
 const low=contrast(shade((x,y)=>150-(x===0?5:0)));
 const strong=contrast(shade((x,y)=>150-(x===0?25:0)));
 const lift=d=>run('directionalWrinkleLift(wrinkleConfidence('+d+'),'+d+')');
 assert.ok(lift(low)>0&&lift(low)<lift(strong)*.15);
});
test('texture protection is orientation consistent and protects isolated details',()=>{
 const values=[(x,y)=>y===0,(x,y)=>x===0,(x,y)=>x===y,(x,y)=>x===-y].map(f=>{context.d=fixture(f);return run('textureRetention(d,31,31,480)')});
 assert.deepEqual(values,[1,1,1,1]);
 context.d=shade((x,y)=>150-(x===0&&y===0?10:0));
 assert.ok(run('textureRetention(d,31,31,480)')<.6);
});
test('depth and confidence use a single cached analysis, invalidated on source change',()=>{
 run('let wrinkleCacheSource=null,wrinkleCache=null;'+fn('cachedWrinkleContrast')+'\n'+fn('cachedWrinkleWeight')+'\nlet calls=0;const actualContrast=wrinkleContrast;wrinkleContrast=(...a)=>{calls++;return actualContrast(...a)}');
 context.original={width:w,height:h,data:shade((x,y)=>150-(x===0?22:0))};
 const a=run('cachedWrinkleContrast(480)');
 assert.equal(run('cachedWrinkleWeight(480)'),1);assert.equal(run('calls'),1);
 context.original={width:w,height:h,data:shade((x,y)=>150-(x===0?45:0))};
 assert.ok(run('cachedWrinkleContrast(480)')>a);assert.equal(run('calls'),2);
});
test('alternating fine stripes and checkerboard are not persistent shadow grooves',()=>{
 for(const f of [(x,y)=>x%2===0,(x,y)=>y%2===0,(x,y)=>(x+y)%2===0]){
  assert.equal(contrast(fixture(f)),0);
 }
});
test('broad dark grooves persist at neighboring sample radii',()=>{
 const narrow=contrast(fixture((x,y)=>x===0));
 const broad=contrast(fixture((x,y)=>Math.abs(x)<=1));
 assert.ok(narrow>30&&broad>30);
});
test('soft-knee lift remains depth-sensitive beyond the old hard ceiling',()=>{
 const lift=d=>run('directionalWrinkleLift(1,'+d+')');
 assert.ok(Math.abs(lift(12)-13.8)<1e-9);
 const knee=16/1.15;assert.ok(Math.abs(lift(knee)-16)<1e-9);
 assert.ok(lift(24)<lift(40)&&lift(40)<lift(80)&&lift(80)<24);
 assert.ok(Math.abs((lift(knee+.001)-lift(knee))/(.001)-1.15)<.001);
});
test('multi-scale detection rejects repeated texture despite a lighting gradient',()=>{
 const f=shade((x,y)=>150+2*x+(x%2===0?-20:0));
 assert.equal(contrast(f),0);
});
test('zero or invalid depth never brightens a pixel',()=>{
 for(const d of ['0','-1','NaN','Infinity'])assert.equal(run('directionalWrinkleLift(1,'+d+')'),0);
});
test('dominant groove geometry tracks normal direction and persistent scale',()=>{
 for(const [f,nx,ny] of [[(x,y)=>y===0,0,1],[(x,y)=>x===0,1,0],[(x,y)=>x===y,1,-1],[(x,y)=>x===-y,1,1]]){
 context.d=fixture(f);const g=run('(()=>{const g={};const value=wrinkleContrast(d,31,31,15,15,g);return [value,g.normalX,g.normalY,g.radius,g.contrast]})()');
 assert.ok(g[0]>0);assert.equal(g[1],nx);assert.equal(g[2],ny);assert.ok(g[3]>=2&&g[3]<=4);assert.equal(g[0],g[4]);
 }
 context.d=fixture(()=>false);const flat=run('(()=>{const g={};wrinkleContrast(d,31,31,15,15,g);return g.radius})()');assert.equal(flat,0);
});
test('directional tone target uses bilateral original skin and rejects invalid geometry',()=>{
 context.d=shade((x,y)=>150-(y===0?20:0));
 const target=run('(()=>{const g={};wrinkleContrast(d,31,31,15,15,g);return directionalToneTarget(d,31,31,480,g)})()');assert.ok(target>=19&&target<=20.000001);
 context.d=shade((x,y)=>150+2*y);assert.equal(run('directionalToneTarget(d,31,31,480,{normalX:0,normalY:1,radius:2,contrast:20})'),0);
 assert.equal(run('directionalToneTarget(d,31,31,0,{normalX:0,normalY:1,radius:2,contrast:20})'),0);
 assert.equal(run('directionalToneTarget(d,31,31,480,{normalX:0,normalY:0,radius:2,contrast:20})'),0);
 context.d=shade((x,y)=>150-(y===0?80:0));assert.equal(run('directionalToneTarget(d,31,31,480,{normalX:0,normalY:1,radius:2,contrast:80})'),24);
});
console.log(tests.length+' checks passed');
