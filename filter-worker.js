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
self.onmessage=({data})=>{
 try{
  const {pixels,width,height,plan}=data||{},n=width*height;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!Number.isSafeInteger(n)||n>24000000||!(pixels instanceof Uint8ClampedArray)||pixels.length!==n*4||!plan||typeof plan.base!=='boolean'||typeof plan.tone!=='boolean'||!Number.isInteger(plan.radius)||plan.radius<0||plan.radius===1||plan.radius>48||(!plan.base&&!plan.tone&&!plan.radius))throw Error('Invalid filter request');
  const result={type:'filters'},transfer=[];
  if(plan.base){result.base=buildCorrection(pixels,width,height);transfer.push(result.base.buffer)}
  if(plan.tone){result.tone=buildTone(pixels,width,height);transfer.push(result.tone.buffer)}
  if(plan.radius){result.frequency=buildRgbFrequencyLow(pixels,width,height,plan.radius);transfer.push(result.frequency.buffer)}
  self.postMessage(result,transfer);
 }catch(e){self.postMessage({type:'error'})}
};
