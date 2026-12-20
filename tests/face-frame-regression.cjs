const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n',start);return source.slice(start,source.slice(start,end).endsWith('}')?end:source.indexOf('\n}',start)+2)}
const c=vm.createContext({});
const zoneLine=source.split('\n').find(l=>l.startsWith('const zones='));
vm.runInContext(zoneLine+'\n'+['validFaceGeometry','faceLocalFrame','framePoint','frameCoordinates','faceZoneAreas','zonePixelBounds','buildZoneCandidates','applyZoneCandidates','zoneMaskWeight','skinChroma','skinMaskConfidence','sampleSkinProfileStrict','sampleSkinProfileWide','sampleSkinProfile','upperFaceWeight','insideForehead','underEyeWeight'].map(fn).join('\n'),c);
const w=256,h=256;
function fixture(angle=0){
 const xy=Array.from({length:468},(_,i)=>[128+70*Math.cos(i/468*Math.PI*2),128+90*Math.sin(i/468*Math.PI*2)]);
 const named={10:[128,38],152:[128,218],33:[78,105],263:[178,105],133:[112,105],362:[144,105],145:[95,110],374:[161,110],107:[112,87],336:[144,87]};
 for(const [k,v] of Object.entries(named))xy[k]=v;
 const rad=angle*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad);
 const points=xy.map(([x,y])=>({x:(128+(x-128)*cos-(y-128)*sin)/w,y:(128+(x-128)*sin+(y-128)*cos)/h}));
 const xs=points.map(p=>p.x*w),ys=points.map(p=>p.y*h),b={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
 return {points,b};
}
function run(s){return vm.runInContext(s,c)}
function frame(angle){const q=fixture(angle);c.points=q.points;c.b=q.b;c.f=run('faceLocalFrame(points,256,256,b)');return c.f}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
let tests=0;function test(name,f){f();tests++;console.log('PASS',name)}
test('face local coordinates are roll invariant',()=>{let expected;for(const angle of [0,30,-35,60]){const f=frame(angle),eye=c.points[145];c.px=eye.x*w;c.py=eye.y*h;const coords=run('frameCoordinates(f,px,py)');if(!expected)expected=Array.from(coords);else{close(coords[0],expected[0]);close(coords[1],expected[1]);}c.coords=coords;const point=run('framePoint(f,coords[0],coords[1])');close(point[0],c.px);close(point[1],c.py);assert.ok(f.width>100&&f.height>150)}});
test('landmark-based forehead and both eye areas rotate with face',()=>{let original;for(const angle of [0,30,-35]){frame(angle);const areas=run('faceZoneAreas(points,256,256,f,["forehead","eyes"],{forehead:1,eyes:.8})');assert.equal(areas.length,3);assert.equal(areas[0][5],'forehead');assert.ok(areas[0][1]<.3);assert.equal(areas[1][4],.8);assert.ok(areas[1][0]<areas[2][0]);if(original){for(let i=0;i<areas.length;i++)for(let j=0;j<5;j++)close(areas[i][j],original[i][j])}else original=areas}});
test('degenerate eye orientation rejects geometry',()=>{const q=fixture();q.points[263]={...q.points[33]};c.points=q.points;c.b=q.b;assert.throws(()=>run('faceLocalFrame(points,256,256,b)'))});
test('invalid eye width omitted, zero weight and unknown zone ignored',()=>{frame(0);c.points[133]={...c.points[33]};const areas=run('faceZoneAreas(points,256,256,f,["eyes","chin","alien"],{eyes:1,chin:0,alien:1})');assert.equal(areas.length,1);assert.equal(areas[0][5],'eyes')});
test('rotated ellipse bounds contain all sampled perimeter points',()=>{frame(40);const bounds=run('zonePixelBounds(f,.5,.5,.22,.11,256,256)');for(let i=0;i<360;i++){const t=i*Math.PI/180;c.x=.5+.22*Math.cos(t);c.y=.5+.11*Math.sin(t);const [px,py]=run('framePoint(f,x,y)');assert.ok(px>=bounds[0]&&px<=bounds[2]&&py>=bounds[1]&&py<=bounds[3])}});
test('skin samples follow rotated cheeks and reject one absent cheek',()=>{frame(-35);c.data=new Uint8ClampedArray(w*h*4);for(let p=0;p<w*h;p++)c.data.set([170,130,100,255],p*4);assert.ok(run('sampleSkinProfile(data,256,256,f,()=>false)'));assert.equal(run('sampleSkinProfile(data,256,256,f,(x,y)=>frameCoordinates(f,x,y)[0]<.5)'),null)});
test('staged zone mask never writes outside guard or expands existing coverage',()=>{frame(30);c.data=new Uint8ClampedArray(w*h*4);for(let p=0;p<w*h;p++)c.data.set([170,130,100,255],p*4);c.mask=new Float32Array(w*h);c.guard=(x,y)=>x<128;c.profile={r:170/400,g:130/400};c.areas=run('faceZoneAreas(points,256,256,f,["cheeks"],{cheeks:1})');c.candidates=run('buildZoneCandidates(data,256,256,mask,f,areas,guard,profile,[],[])');assert.ok(c.candidates.size>0);assert.ok(c.mask.every(v=>v===0));const changes=run('applyZoneCandidates(mask,candidates,256,256)');assert.ok(changes.size>0);for(let p=0;p<c.mask.length;p++)if(c.mask[p]>0){assert.ok(p%w>=128);assert.ok(c.candidates.has(p));assert.ok(changes.has(p));assert.equal(changes.get(p),0)}});
test('mask staging preserves old values and records exact undo',()=>{c.mask=new Float32Array([.6,.2,0,0]);c.candidates=new Map([[0,.3],[1,.8],[2,.9]]);const prior=Array.from(c.mask),changes=run('applyZoneCandidates(mask,candidates,2,2)');assert.equal(c.mask[0],prior[0]);assert.equal(c.mask[3],0);for(const [p,old] of changes)c.mask[p]=old;assert.deepEqual(Array.from(c.mask),prior)});
test('eye correction respects landmark-derived centers and empty areas',()=>{frame(25);const areas=run('faceZoneAreas(points,256,256,f,["eyes"],{eyes:1})');c.areas=areas;c.x=areas[0][0];c.y=areas[0][1];assert.equal(run('underEyeWeight(x,y,areas)'),1);assert.equal(run('underEyeWeight(x,y,[])'),0)});
console.log(tests+' checks passed');
