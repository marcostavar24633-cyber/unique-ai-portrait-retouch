const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n',start);return source.slice(start,source.slice(start,end).endsWith('}')?end:source.indexOf('\n}',start)+2)}
const c=vm.createContext({});
const run=s=>vm.runInContext(s,c);
run(['retouchBufferNeeds','composeRetouch','buildTone','auditComposite'].map(fn).join('\n'));
const tests=[];
function test(name,check){check();tests.push(name);console.log('PASS',name)}
test('buffer requirements avoid irrelevant full-frame arrays',()=>{
 for(const mode of ['clone','heal','dodge','burn','shine','frequency','wrinkle']){
  const q=run('retouchBufferNeeds('+JSON.stringify(mode)+',true,false,0)');assert.equal(q.base,false,mode);assert.equal(q.tone,false,mode);
 }
 assert.equal(run('retouchBufferNeeds("frequency",true,false,10).tone'),true);
 assert.equal(run('retouchBufferNeeds("autoEnhance",true,true,0).base'),true);
 assert.equal(run('retouchBufferNeeds("autoEnhance",true,false,0).tone'),true);
 assert.equal(run('retouchBufferNeeds("blemish",true,false,0).base'),true);
 assert.equal(run('retouchBufferNeeds("wrinkle",false,false,0).base'),true);
});
test('no visible layers reuses active RGBA and mask; hidden layers ignored',()=>{
 c.a=new Uint8ClampedArray([10,20,30,255,40,50,60,255]);c.b=c.a.slice();c.b[4]=41;c.mask=new Float32Array([0,1]);c.layers=[{visible:false,indices:[0],deltas:[5,5,5]}];
 const q=run('composeRetouch(a,b,mask,layers)');assert.equal(q.composed,c.b);assert.equal(q.covered,c.mask);
});
test('visible layer composition retains ordering, clamping, and mask union',()=>{
 c.a=new Uint8ClampedArray([251,20,30,255,40,50,60,255,10,20,30,255]);c.b=c.a.slice();c.b[0]=248;c.mask=new Float32Array([1,0,0]);c.layers=[{visible:true,opacity:.5,indices:[0,1],deltas:[20,6,-6,8,2,-2]},{visible:true,indices:[0],deltas:[-5,0,0]}];
 const q=run('composeRetouch(a,b,mask,layers)');assert.deepEqual(Array.from(q.composed),[247,23,27,255,44,51,59,255,10,20,30,255]);assert.deepEqual(Array.from(q.covered),[1,1,0]);assert.deepEqual(Array.from(c.a),[251,20,30,255,40,50,60,255,10,20,30,255]);
});
test('negative mask cannot authorize changes',()=>{c.a=new Uint8ClampedArray([10,20,30,255]);c.b=c.a.slice();c.b[0]=11;c.mask=new Float32Array([-1]);assert.equal(run('auditComposite(a,b,mask,1,1,null).ok'),false)});
function referenceTone(d,w,h){
 const n=w*h,l=new Float32Array(n),tmp=new Float32Array(n),low=new Float32Array(n),out=new Float32Array(n),r=Math.max(2,Math.min(24,Math.round(Math.min(w,h)/120)));
 for(let p=0;p<n;p++)l[p]=.299*d[p*4]+.587*d[p*4+1]+.114*d[p*4+2];
 for(let y=0;y<h;y++){let sum=0;for(let j=-r;j<=r;j++)sum+=l[y*w+Math.max(0,Math.min(w-1,j))];for(let x=0;x<w;x++){tmp[y*w+x]=sum/(2*r+1);sum+=l[y*w+Math.min(w-1,x+r+1)]-l[y*w+Math.max(0,x-r)]}}
 for(let x=0;x<w;x++){let sum=0;for(let j=-r;j<=r;j++)sum+=tmp[Math.max(0,Math.min(h-1,j))*w+x];for(let y=0;y<h;y++){low[y*w+x]=sum/(2*r+1);sum+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x]}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let p=y*w+x,a=low[y*w+Math.max(0,x-r)],b=low[y*w+Math.min(w-1,x+r)],c=low[Math.max(0,y-r)*w+x],e=low[Math.min(h-1,y+r)*w+x];out[p]=Math.max(-12,Math.min(12,(a+b+c+e)/4-low[p]))}return out;
}
test('two-array tone filter is bit-identical to previous four-array filter',()=>{
 for(const [w,h] of [[1,1],[9,7],[350,321],[1024,768]]){
  c.d=new Uint8ClampedArray(w*h*4);for(let p=0;p<w*h;p++)c.d.set([p%253,p*13%251,p*17%255,255],p*4);
  const a=referenceTone(c.d,w,h),b=run('buildTone(d,'+w+','+h+')');assert.equal(Buffer.compare(Buffer.from(a.buffer),Buffer.from(b.buffer)),0);
 }
});
console.log(tests.length+' checks passed');
