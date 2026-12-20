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
run(['wrinkleScore','adaptiveWrinkleWeight','directionalWrinkleLift','retouchEdgeWeight','textureRetention','darkDetail','enhancementDelta'].map(fn).join('\n'));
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
test('directional lift is bounded, nonnegative, monotonic',()=>{let prev=0;for(let i=0;i<=100;i++){const v=run('directionalWrinkleLift('+i/100+')');assert.ok(v>=prev&&v<=18);prev=v}assert.equal(run('directionalWrinkleLift(NaN)'),0)});
test('auto enhancement wrinkle term follows directional score, preserves zero weight',()=>{run('function naturalLimit(v){return v}');const weights='{wrinkle:1,tone:0,shine:0}';assert.ok(run('enhancementDelta(0,1,1,150,null,31,31,480,'+weights+')')>10);assert.equal(run('enhancementDelta(0,0,1,150,null,31,31,480,'+weights+')'),0);assert.equal(run('enhancementDelta(0,1,1,150,null,31,31,480,{wrinkle:0,tone:0,shine:0})'),0)});
console.log(tests.length+' checks passed');
