// Source-dependent pixel filters; kept identical to the synchronous implementation by regression tests.
function buildCorrection(d,w,h){
 const result=new Float32Array(w*h),lum=new Float32Array(w*h);
 for(let p=0;p<lum.length;p++)lum[p]=.299*d[p*4]+.587*d[p*4+1]+.114*d[p*4+2];
 const radius=Math.max(3,Math.min(18,Math.round(Math.min(w,h)/180)));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const p=y*w+x;let near=0,far=0,weight=0;
 for(let j=-radius;j<=radius;j++){const v=lum[Math.max(0,Math.min(h-1,y+j))*w+x],a=Math.max(0,1-Math.abs(v-lum[p])/65);far+=v*a;weight+=a}
 for(let j=-1;j<=1;j++)near+=lum[Math.max(0,Math.min(h-1,y+j))*w+x]/3;
 result[p]=Math.max(0,Math.min(32,(far/Math.max(weight,1)-near)*1.25));
 }return result;
}

function buildTone(d,w,h){
 const n=w*h,tmp=new Float32Array(n),low=new Float32Array(n);
 const r=Math.max(2,Math.min(24,Math.round(Math.min(w,h)/120)));
 const lum=p=>Math.fround(.299*d[p*4]+.587*d[p*4+1]+.114*d[p*4+2]);
 for(let y=0;y<h;y++){let sum=0;for(let j=-r;j<=r;j++)sum+=lum(y*w+Math.max(0,Math.min(w-1,j)));for(let x=0;x<w;x++){tmp[y*w+x]=sum/(2*r+1);sum+=lum(y*w+Math.min(w-1,x+r+1))-lum(y*w+Math.max(0,x-r))}}
 for(let x=0;x<w;x++){let sum=0;for(let j=-r;j<=r;j++)sum+=tmp[Math.max(0,Math.min(h-1,j))*w+x];for(let y=0;y<h;y++){low[y*w+x]=sum/(2*r+1);sum+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x]}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let p=y*w+x,a=low[y*w+Math.max(0,x-r)],b=low[y*w+Math.min(w-1,x+r)],c=low[Math.max(0,y-r)*w+x],e=low[Math.min(h-1,y+r)*w+x];tmp[p]=Math.max(-12,Math.min(12,(a+b+c+e)/4-low[p]))}return tmp;
}

function buildRgbFrequencyLow(d,w,h,radius=frequencyRadius(w,h,100)){
 const n=w*h,out=new Float32Array(n*3),column=new Float32Array(h),r=radius,span=2*r+1;
 for(let k=0;k<3;k++){
  for(let y=0;y<h;y++){let sum=0;const row=y*w;for(let j=-r;j<=r;j++)sum+=d[(row+Math.max(0,Math.min(w-1,j)))*4+k];for(let x=0;x<w;x++){out[(row+x)*3+k]=sum/span;sum+=d[(row+Math.min(w-1,x+r+1))*4+k]-d[(row+Math.max(0,x-r))*4+k]}}
  // Keep the horizontal pass in the final array; one column of scratch
  // is sufficient before overwriting it with the vertical pass.
  for(let x=0;x<w;x++){for(let y=0;y<h;y++)column[y]=out[(y*w+x)*3+k];let sum=0;for(let j=-r;j<=r;j++)sum+=column[Math.max(0,Math.min(h-1,j))];for(let y=0;y<h;y++){out[(y*w+x)*3+k]=sum/span;sum+=column[Math.min(h-1,y+r+1)]-column[Math.max(0,y-r)]}}
 }return out;
}

function frequencyRadius(w,h,scale){return Math.max(2,Math.min(48,Math.round(Math.min(w,h)/120*Math.max(.5,Math.min(2,Number.isFinite(scale)?scale/100:1)))))}
function localExposure(r,g,b,direction){const l=(.2126*r+.7152*g+.0722*b)/255;return direction*32*Math.sqrt(Math.max(0,4*l*(1-l)))}

function wrinkleContrast(d,w,h,x,y,geometry){
 const lum=(a,b)=>{const i=(b*w+a)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};
 const ridge=(x,y,dx,dy,r)=>{
  if(x-Math.abs(dx*r)<0||x+Math.abs(dx*r)>=w||y-Math.abs(dy*r)<0||y+Math.abs(dy*r)>=h)return 0;
  const a=lum(x-dx*r,y-dy*r),b=lum(x+dx*r,y+dy*r),center=lum(x,y);
  const bilateral=Math.min(a,b)-center;
  // A monotonic lighting gradient is not a groove. Recover a limited part
  // of flank asymmetry only when both sides are brighter than the center.
  if(bilateral<=0)return 0;
  return bilateral+Math.min(bilateral*.35,Math.abs(a-b)*.15);
 };
 let best=0,bestDx=0,bestDy=0,bestRadius=0;const scale=Math.max(1,Math.min(4,Math.round(Math.min(w,h)/600)));
 for(const [dx,dy] of [[0,1],[1,0],[1,1],[1,-1]]){
  let previous=0;
  for(let k=1;k<=4;k++){
   const r=k*scale,center=ridge(x,y,dx,dy,r);
   let continuity=0;
   if(center>0){
    const left=ridge(x-dy*r,y+dx*r,dx,dy,r),right=ridge(x+dy*r,y-dx*r,dx,dy,r);
    continuity=Math.min(center,.75*Math.min(left,right)+.25*Math.max(left,right));
   }
   // A shadow groove persists at nearby normal sampling scales. A single
   // scale response (e.g. repetitive fine texture) is not sufficient.
   if(k>1){const response=Math.min(previous,continuity);if(response>best){best=response;bestDx=dx;bestDy=dy;bestRadius=r}}
   previous=continuity;
  }
 }if(geometry){geometry.normalX=bestDx;geometry.normalY=bestDy;geometry.radius=bestRadius;geometry.contrast=best}return best;
}

function wrinkleConfidence(contrast){return adaptiveWrinkleWeight((contrast-3)/18)}

function adaptiveWrinkleWeight(score){return Math.max(0,Math.min(1,Number.isFinite(score)?score:0))}

function directionalToneTarget(d,w,h,p,g){if(!g||!(g.radius>0)||!(g.contrast>0)||!Number.isInteger(g.normalX)||!Number.isInteger(g.normalY)||Math.abs(g.normalX)>1||Math.abs(g.normalY)>1||(!g.normalX&&!g.normalY))return 0;const x=p%w,y=Math.floor(p/w),dx=g.normalX*g.radius,dy=g.normalY*g.radius;if(x-dx<0||x-dx>=w||x+dx<0||x+dx>=w||y-dy<0||y-dy>=h||y+dy<0||y+dy>=h)return 0;const lum=(a,b)=>{const i=(b*w+a)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),left=lum(x-dx,y-dy),right=lum(x+dx,y+dy);return Math.max(0,Math.min(24,g.contrast,Math.min(left,right)-center))}
function reconstructedWrinkleLift(score,depth,d,w,h,p){const base=directionalWrinkleLift(score,depth);if(!(base>0))return 0;const g={};wrinkleContrast(d,w,h,p%w,Math.floor(p/w),g);const target=directionalToneTarget(d,w,h,p,g);return Math.min(24,base+.35*Math.max(0,target-base)*Math.sqrt(adaptiveWrinkleWeight(score)))}
function directionalWrinkleLift(score,depth=3+18*score){const s=adaptiveWrinkleWeight(score);const d=Number.isFinite(depth)?Math.max(0,depth):0;const linear=d*1.15;return Math.sqrt(s)*(linear<=16?linear:16+8*(-Math.expm1(-(linear-16)/8)))}

function retouchEdgeWeight(value){const a=Math.max(0,Math.min(1,value));if(a>=.25)return a;const t=a/.25;return a*t*(2-t)}

function textureRetention(d,w,h,p){const x=p%w,y=Math.floor(p/w),lum=(a,b)=>{const i=(Math.max(0,Math.min(h-1,b))*w+Math.max(0,Math.min(w-1,a)))*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),horizontal=Math.abs(lum(x-1,y)+lum(x+1,y)-2*center),vertical=Math.abs(lum(x,y-1)+lum(x,y+1)-2*center),diagonalA=Math.abs(lum(x-1,y-1)+lum(x+1,y+1)-2*center),diagonalB=Math.abs(lum(x-1,y+1)+lum(x+1,y-1)-2*center);return 1-.65*Math.min(1,Math.min(horizontal,vertical,diagonalA,diagonalB)/24)}

function naturalBounds(d,w,h,p){const x=p%w,y=Math.floor(p/w),lum=(a,b)=>{const i=(Math.max(0,Math.min(h-1,b))*w+Math.max(0,Math.min(w-1,a)))*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y);let high=center,low=center;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const v=lum(x+i,y+j);high=Math.max(high,v);low=Math.min(low,v)}return [-Math.min(12,(center-low)*.65),Math.min(18,(high-center)*.65)]}

function darkDetail(d,w,h,p){const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(5,Math.round(Math.min(w,h)/400)));if(x<r||y<r||x>=w-r||y>=h-r)return false;const lum=(a,b)=>{const i=(b*w+a)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),ring=[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]].map(([a,b])=>lum(x+a,y+b));return Math.min(...ring)-center>=14&&Math.max(...ring)-Math.min(...ring)<=18}

function pigmentDetail(d,w,h,p){
 const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(5,Math.round(Math.min(w,h)/400)));
 if(x<r||y<r||x>=w-r||y>=h-r||d[p*4+3]!==255)return false;
 const a=[],b=[];for(const [dx,dy] of [[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]]){
  const i=((y+dy)*w+x+dx)*4;if(d[i+3]!==255)return false;
  a.push(d[i]-d[i+1]);b.push(d[i+2]-d[i+1]);
 }
 if(Math.max(...a)-Math.min(...a)>12||Math.max(...b)-Math.min(...b)>12)return false;
 const i=p*4,da=d[i]-d[i+1]-a.reduce((s,v)=>s+v,0)/8,db=d[i+2]-d[i+1]-b.reduce((s,v)=>s+v,0)/8;
 return Math.hypot(da,db)>=12;
}

function enhancementDelta(tone,score,depth,texture,peak,d,w,h,p,weights){const wrinkle=reconstructedWrinkleLift(score,depth,d,w,h,p)*(.4+.6*texture)*weights.wrinkle,even=tone*.45*weights.tone,shine=-Math.max(0,peak-205)*.08*weights.shine;return naturalLimit(wrinkle+even+shine,d,w,h,p)}

function underEyeWeight(x,y,areas=zones.eyes){let best=0;for(const [cx,cy,rx,ry] of areas)best=Math.max(best,1-Math.hypot((x-cx)/rx,(y-cy)/ry));return best}

function frameCoordinates(f,x,y){const dx=x-f.ox,dy=y-f.oy;return [(dx*f.ux+dy*f.uy-f.minU)/f.width,(dx*f.vx+dy*f.vy-f.minV)/f.height]}

function spotCorrection(d,w,h,p){const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(5,Math.round(Math.min(w,h)/400)));if(x<r||y<r||x>=w-r||y>=h-r)return 0;const lum=(a,b)=>{const i=(b*w+a)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),ring=[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]].map(([a,b])=>lum(x+a,y+b));const mean=ring.reduce((a,b)=>a+b,0)/8,delta=mean-center;if(Math.max(...ring)-Math.min(...ring)>12||Math.abs(delta)<8||Math.abs(delta)>45)return 0;return Math.max(-8,Math.min(8,delta*.35))}

function rednessCorrection(d,w,h,p){const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(8,Math.round(Math.min(w,h)/300)));if(x<r||y<r||x>=w-r||y>=h-r)return 0;const chroma=(a,b)=>{const i=(b*w+a)*4;return d[i]-d[i+1]};const ring=[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]].map(([a,b])=>chroma(x+a,y+b));if(Math.max(...ring)-Math.min(...ring)>15)return 0;const excess=chroma(x,y)-ring.reduce((a,b)=>a+b,0)/8;return Math.max(0,Math.min(8,(excess-5)*.4))}

function frequencyChannelDelta(value,low,tone,texture){return tone-(value-low)*(1-Math.max(0,Math.min(1,texture)))}

function frequencyNaturalTexture(texture,enabled){return enabled?Math.max(.5,texture):texture}

function frequencySelectiveWeight(texture,retention,score){return frequencyTextureWeight(texture,retention*Math.max(0,Math.min(1,score)))}

function frequencyTextureWeight(texture,retention){const t=Math.max(0,Math.min(1,texture)),r=Math.max(0,Math.min(1,retention));return 1-(1-t)*r}

function applyFrequencyPixel(src,dst,p,low,tone,texture,alpha,preserveColor,natural){
 const i=p*4,j=p*3;const limit=v=>natural?Math.max(-18,Math.min(18,v)):v;
 const r=low?frequencyChannelDelta(src[i],low[j],tone,texture):tone;
 const g=low?frequencyChannelDelta(src[i+1],low[j+1],tone,texture):tone;
 const b=low?frequencyChannelDelta(src[i+2],low[j+2],tone,texture):tone;
 if(preserveColor){
  // A shared integer delta preserves channel differences even near clipping.
  const shift=Math.round(alpha*limit(.299*r+.587*g+.114*b));
  const delta=Math.max(-Math.min(src[i],src[i+1],src[i+2]),Math.min(shift,255-Math.max(src[i],src[i+1],src[i+2])));
  dst[i]=src[i]+delta;dst[i+1]=src[i+1]+delta;dst[i+2]=src[i+2]+delta;
 }else{dst[i]=src[i]+alpha*limit(r);dst[i+1]=src[i+1]+alpha*limit(g);dst[i+2]=src[i+2]+alpha*limit(b)}
}
function naturalLimit(raw,d,w,h,p){const bounds=naturalBounds(d,w,h,p);return Math.max(bounds[0],Math.min(raw,bounds[1]))}
function retouchBufferNeeds(mode,adaptive,autoEyes,toneStrength){if(mode==='frequency')return {base:false,tone:toneStrength!==0};if(mode==='autoEnhance')return {base:!!autoEyes,tone:true};if(mode==='blemish')return {base:true,tone:true};if(mode==='circles')return {base:true,tone:false};if(['clone','heal','dodge','burn','shine'].includes(mode))return {base:false,tone:false};return {base:!(mode==='wrinkle'&&adaptive),tone:toneStrength!==0}}
function healSample(data,mask,w,h,p,r){
 const x=p%w,y=Math.floor(p/w),sum=[0,0,0];let n=0;
 for(const scale of [1,2,3]){const radius=Math.max(2,r*scale);for(let j=0;j<16;j++){const a=j*Math.PI/8,xx=Math.round(x+Math.cos(a)*radius),yy=Math.round(y+Math.sin(a)*radius);if(xx<0||xx>=w||yy<0||yy>=h)continue;const q=yy*w+xx;if(mask[q]>0||data[q*4+3]!==data[p*4+3])continue;for(let k=0;k<3;k++)sum[k]+=data[q*4+k];n++}if(n>=8)break}return n?sum.map(v=>v/n):null;
}
function workerRetouchPixels(pixels,w,h,allowed,cfg,tone,base,frequency,sampleMask,indices=null,weights=null){
 const active=new Uint8ClampedArray(pixels),wrinkle=cfg.mode==='wrinkle',auto=cfg.mode==='autoEnhance',freq=cfg.mode==='frequency';
 const needs=retouchBufferNeeds(cfg.mode,cfg.adaptive!==false,!!cfg.face,cfg.tone);
 if(needs.tone&&!tone)tone=buildTone(pixels,w,h);
 if(needs.base&&!base)base=buildCorrection(pixels,w,h);
 for(let j=0;j<(indices?indices.length:allowed.length);j++){
  const p=indices?indices[j]:j,weight=indices?weights[j]:allowed[p];
  if(!(weight>0)||!cfg.strength)continue;
  const i=p*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2];let raw;
  if(cfg.mode==='clone'){if(cfg.offset){const x=p%w+cfg.offset.x,y=Math.floor(p/w)+cfg.offset.y;if(x>=0&&x<w&&y>=0&&y<h){const q=(y*w+x)*4,a=weight*cfg.strength/100;for(let k=0;k<3;k++)active[i+k]=pixels[i+k]*(1-a)+pixels[q+k]*a}}continue}
  if(cfg.mode==='heal'){const sample=healSample(pixels,sampleMask,w,h,p,cfg.radius);if(sample){const a=weight*cfg.strength/100;for(let k=0;k<3;k++)active[i+k]=pixels[i+k]*(1-a)+sample[k]*a}continue}
  if((wrinkle||auto||freq)&&cfg.pigmentLock&&pigmentDetail(pixels,w,h,p))continue;
  if(freq){
   if(cfg.protectDetails&&darkDetail(pixels,w,h,p))continue;
   const alpha=retouchEdgeWeight(weight)*cfg.strength/100;if(!alpha)continue;
   const score=cfg.frequencyWrinkles?wrinkleConfidence(Math.fround(wrinkleContrast(pixels,w,h,p%w,Math.floor(p/w)))):1;
   const texture=frequencyNaturalTexture(frequencySelectiveWeight(cfg.texture/100,cfg.textureLock?textureRetention(pixels,w,h,p):1,score),cfg.naturalLock);
   const toneDelta=(cfg.tone?tone[p]:0)*cfg.tone/100;
   if(texture===1&&!toneDelta)continue;if(texture!==1&&!frequency)frequency=buildRgbFrequencyLow(pixels,w,h,cfg.radius);
   applyFrequencyPixel(pixels,active,p,texture===1?null:frequency,toneDelta,texture,alpha,cfg.pigmentLock,cfg.naturalLock);continue;
  }
  if(wrinkle||auto){
   const depth=wrinkle&&cfg.adaptive===false?0:Math.fround(wrinkleContrast(pixels,w,h,p%w,Math.floor(p/w))),score=wrinkleConfidence(depth);
   if(wrinkle){
    if(cfg.adaptive===false)raw=base[p]*(1-cfg.texture/200)+(cfg.tone?tone[p]:0)*cfg.tone/100;else raw=reconstructedWrinkleLift(score,depth,pixels,w,h,p)*(1-cfg.texture/200)+(cfg.tone?tone[p]:0)*cfg.tone/100*score;
    if(cfg.textureLock)raw*=textureRetention(pixels,w,h,p);
    if(cfg.naturalLock)raw=naturalLimit(raw,pixels,w,h,p);
   }else{
    const weights=cfg.weights;
    raw=enhancementDelta(tone[p],score,depth,textureRetention(pixels,w,h,p),Math.max(r,g,b),pixels,w,h,p,weights);
    if(cfg.face){const [x,y]=frameCoordinates(cfg.face.frame,p%w,Math.floor(p/w));raw=naturalLimit(raw+weights.eyes*underEyeWeight(x,y,cfg.face.eyeAreas)*Math.min(10,Math.max(0,base[p]*.5+tone[p]*.3)),pixels,w,h,p)}
    if(cfg.spots)raw=naturalLimit(raw+weights.spots*spotCorrection(pixels,w,h,p)*(1-score),pixels,w,h,p);
   }
   if(cfg.protectDetails&&darkDetail(pixels,w,h,p))continue;
  }else if(cfg.mode==='circles')raw=Math.min(25,base[p]*1.4+5);
  else if(cfg.mode==='blemish')raw=Math.max(-20,Math.min(20,tone[p]*2+base[p]*.5));
  else if(cfg.mode==='shine')raw=-Math.max(0,Math.min(24,(Math.max(r,g,b)-180)*.32));
  else raw=localExposure(r,g,b,cfg.mode==='dodge'?1:-1);
  const effectiveMask=wrinkle||auto?retouchEdgeWeight(weight):weight;
  const delta=Math.max(-Math.min(r,g,b),Math.min(raw*effectiveMask*cfg.strength/100,255-Math.max(r,g,b)));
  for(let k=0;k<3;k++)active[i+k]+=delta;
  if(auto&&cfg.redness){const correction=cfg.weights.redness*rednessCorrection(pixels,w,h,p)*effectiveMask*cfg.strength/100;active[i]-=correction;active[i+1]+=correction*.35}
 }
 return {active,tone,base,frequency};
}
function validExtraPixelConfig(cfg){
 if(cfg.mode==='frequency')return Number.isInteger(cfg.radius)&&cfg.radius>=2&&cfg.radius<=48&&typeof cfg.frequencyWrinkles==='boolean';
 if(cfg.mode==='clone')return cfg.offset===null||!!cfg.offset&&Number.isSafeInteger(cfg.offset.x)&&Number.isSafeInteger(cfg.offset.y);
 if(cfg.mode==='heal')return Number.isFinite(cfg.radius)&&cfg.radius>=2&&cfg.radius<=80;
 if(cfg.mode==='wrinkle')return cfg.adaptive===undefined||typeof cfg.adaptive==='boolean';
 if(cfg.mode!=='autoEnhance')return true;
 if(!cfg.weights||!['wrinkle','tone','shine','eyes','spots','redness'].every(k=>Number.isFinite(cfg.weights[k])&&cfg.weights[k]>=0&&cfg.weights[k]<=1)||typeof cfg.spots!=='boolean'||typeof cfg.redness!=='boolean')return false;
 if(cfg.face===null)return true;
 const f=cfg.face?.frame,a=cfg.face?.eyeAreas;
 return !!f&&['ox','oy','ux','uy','vx','vy','minU','minV','width','height'].every(k=>Number.isFinite(f[k]))&&f.width>0&&f.height>0&&Array.isArray(a)&&a.length<=2&&a.every(v=>Array.isArray(v)&&v.length>=4&&v.slice(0,4).every(Number.isFinite)&&v[2]>0&&v[3]>0);
}
function validWorkerMask(allowed,indices,weights,n){
 if(allowed instanceof Float32Array)return allowed.length===n&&indices==null&&weights==null;
 if(allowed!==null||!(indices instanceof Uint32Array)||!(weights instanceof Float32Array)||indices.length!==weights.length||indices.length>n/4)return false;
 let previous=-1;
 for(let j=0;j<indices.length;j++){const p=indices[j],v=weights[j];if(p<=previous||p>=n||!Number.isFinite(v)||v<=0||v>1)return false;previous=p}
 return true;
}
function processPixelRequest(data){
 const {pixels,width,height,allowed,indices=null,weights=null,omitInputCaches=false,config,tone,base=null,frequency=null,sampleMask=null}=data,n=width*height,valid=(value,length)=>value===null||value instanceof Float32Array&&value.length===length;
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!Number.isSafeInteger(n)||n>12000000||!(pixels instanceof Uint8ClampedArray)||pixels.length!==n*4||!validWorkerMask(allowed,indices,weights,n)||typeof omitInputCaches!=='boolean'||!config||!['wrinkle','dodge','burn','shine','frequency','autoEnhance','clone','heal','circles','blemish'].includes(config.mode)||!['strength','texture','tone'].every(k=>Number.isFinite(config[k])&&config[k]>=0&&config[k]<=100)||!['textureLock','naturalLock','protectDetails','pigmentLock'].every(k=>typeof config[k]==='boolean')||!validExtraPixelConfig(config)||!valid(tone,n)||!valid(base,n)||!valid(frequency,n*3)||(config.mode==='heal'&&(!(sampleMask instanceof Float32Array)||sampleMask.length!==n)))throw Error('Invalid pixel request');
 const out=workerRetouchPixels(pixels,width,height,allowed,config,tone,base,frequency,sampleMask,indices,weights),result={type:'pixels',active:out.active},transfer=[out.active.buffer];
 for(const key of ['tone','base','frequency'])if(out[key]&&!(omitInputCaches&&data[key])){result[key]=out[key];transfer.push(out[key].buffer)}
 self.postMessage(result,transfer);
}
self.onmessage=({data})=>{
 try{
  if(data?.kind==='pixels'){processPixelRequest(data);return}
  const {pixels,width,height,plan}=data||{},n=width*height;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!Number.isSafeInteger(n)||n>24000000||!(pixels instanceof Uint8ClampedArray)||pixels.length!==n*4||!plan||typeof plan.base!=='boolean'||typeof plan.tone!=='boolean'||!Number.isInteger(plan.radius)||plan.radius<0||plan.radius===1||plan.radius>48||(!plan.base&&!plan.tone&&!plan.radius))throw Error('Invalid filter request');
  const result={type:'filters'},transfer=[];
  if(plan.base){result.base=buildCorrection(pixels,width,height);transfer.push(result.base.buffer)}
  if(plan.tone){result.tone=buildTone(pixels,width,height);transfer.push(result.tone.buffer)}
  if(plan.radius){result.frequency=buildRgbFrequencyLow(pixels,width,height,plan.radius);transfer.push(result.frequency.buffer)}
  self.postMessage(result,transfer);
 }catch(e){self.postMessage({type:'error'})}
};
