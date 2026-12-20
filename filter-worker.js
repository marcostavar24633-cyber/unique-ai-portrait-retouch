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

function wrinkleContrast(d,w,h,x,y){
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
 let best=0;const scale=Math.max(1,Math.min(4,Math.round(Math.min(w,h)/600)));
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
   if(k>1)best=Math.max(best,Math.min(previous,continuity));
   previous=continuity;
  }
 }return best;
}

function wrinkleConfidence(contrast){return adaptiveWrinkleWeight((contrast-3)/18)}

function adaptiveWrinkleWeight(score){return Math.max(0,Math.min(1,Number.isFinite(score)?score:0))}

function directionalWrinkleLift(score,depth=3+18*score){const s=adaptiveWrinkleWeight(score);const d=Number.isFinite(depth)?Math.max(0,depth):0;const linear=d*.75;return s*(linear<=12?linear:12+6*(-Math.expm1(-(linear-12)/6)))}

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

function workerRetouchPixels(pixels,w,h,allowed,cfg,tone){
 const active=new Uint8ClampedArray(pixels),wrinkle=cfg.mode==='wrinkle';
 if(wrinkle&&cfg.tone&&!tone)tone=buildTone(pixels,w,h);
 for(let p=0;p<allowed.length;p++){
  if(!(allowed[p]>0)||!cfg.strength)continue;
  const i=p*4,r=pixels[i],g=pixels[i+1],b=pixels[i+2];let raw;
  if(wrinkle){
   if(cfg.pigmentLock&&pigmentDetail(pixels,w,h,p))continue;
   const depth=Math.fround(wrinkleContrast(pixels,w,h,p%w,Math.floor(p/w))),score=wrinkleConfidence(depth);
   raw=directionalWrinkleLift(score,depth)*(1-cfg.texture/200)+(cfg.tone?tone[p]:0)*cfg.tone/100*score;
   if(cfg.textureLock)raw*=textureRetention(pixels,w,h,p);
   if(cfg.naturalLock){const bounds=naturalBounds(pixels,w,h,p);raw=Math.max(bounds[0],Math.min(raw,bounds[1]))}
   if(cfg.protectDetails&&darkDetail(pixels,w,h,p))continue;
  }else if(cfg.mode==='shine')raw=-Math.max(0,Math.min(24,(Math.max(r,g,b)-180)*.32));
  else raw=localExposure(r,g,b,cfg.mode==='dodge'?1:-1);
  const effectiveMask=wrinkle?retouchEdgeWeight(allowed[p]):allowed[p];
  const delta=Math.max(-Math.min(r,g,b),Math.min(raw*effectiveMask*cfg.strength/100,255-Math.max(r,g,b)));
  for(let k=0;k<3;k++)active[i+k]+=delta;
 }
 return {active,tone};
}
function processPixelRequest(data){
 const {pixels,width,height,allowed,config,tone}=data,n=width*height;
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!Number.isSafeInteger(n)||n>12000000||!(pixels instanceof Uint8ClampedArray)||pixels.length!==n*4||!(allowed instanceof Float32Array)||allowed.length!==n||!config||!['wrinkle','dodge','burn','shine'].includes(config.mode)||!['strength','texture','tone'].every(k=>Number.isFinite(config[k])&&config[k]>=0&&config[k]<=100)||!['textureLock','naturalLock','protectDetails','pigmentLock'].every(k=>typeof config[k]==='boolean')||(tone!==null&&(!(tone instanceof Float32Array)||tone.length!==n)))throw Error('Invalid pixel request');
 const out=workerRetouchPixels(pixels,width,height,allowed,config,tone),result={type:'pixels',active:out.active},transfer=[out.active.buffer];
 if(config.mode==='wrinkle'&&config.tone&&out.tone){result.tone=out.tone;transfer.push(out.tone.buffer)}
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
