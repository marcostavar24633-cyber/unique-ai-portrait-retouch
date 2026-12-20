const $=id=>document.getElementById(id), c=$('canvas'), ctx=c.getContext('2d',{willReadFrequently:true});let original,mask,base,after,down=false,showBefore=false;let history=[],stroke=null,last=null,erase=false;let showMask=false;let tone;
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;const b=await createImageBitmap(f);c.width=b.width;c.height=b.height;ctx.drawImage(b,0,0);b.close();original=ctx.getImageData(0,0,c.width,c.height);history=[];stroke=null;last=null;mask=new Float32Array(c.width*c.height);base=new Float32Array(mask.length);const w=c.width,h=c.height,d=original.data;base=buildCorrection(d,w,h);tone=buildTone(d,w,h);render()};
function render(){if(!original)return;$('before').setAttribute('aria-pressed',String(showBefore));after=new ImageData(new Uint8ClampedArray(original.data),c.width,c.height);let count=0;for(let p=0;p<mask.length;p++){if(!mask[p])continue;let i=p*4;let raw=base[p]*(1-Number($('texture').value)/200)+tone[p]*Number($('tone').value)/100;const mode=$('mode').value;if(mode==='circles')raw=Math.min(25,base[p]*1.4+5);if(mode==='shine')raw=-Math.max(0,Math.min(24,(Math.max(original.data[i],original.data[i+1],original.data[i+2])-180)*.32));if(mode==='blemish')raw=Math.max(-20,Math.min(20,tone[p]*2+base[p]*.5));let delta=Math.max(-Math.min(...original.data.subarray(i,i+3)),Math.min(raw*mask[p]*Number($('strength').value)/100,255-Math.max(...original.data.subarray(i,i+3))));if(mode==='heal'){const sample=healSample(original.data,mask,c.width,c.height,p,Number($('radius').value));if(sample){const a=mask[p]*Number($('strength').value)/100;for(let k=0;k<3;k++)after.data[i+k]=original.data[i+k]*(1-a)+sample[k]*a}}else{for(let k=0;k<3;k++)after.data[i+k]+=delta;}if(after.data[i]!==original.data[i]||after.data[i+1]!==original.data[i+1]||after.data[i+2]!==original.data[i+2])count++}let outside=0;for(let p=0;p<mask.length;p++){if(mask[p]===0){for(let k=0;k<4;k++)if(after.data[p*4+k]!==original.data[p*4+k]){outside++;break}}}if(outside){after=null;$('status').textContent='Ошибка Pixel Lock';return}let preview=showBefore?original:after;if(showMask){preview=new ImageData(new Uint8ClampedArray(preview.data),c.width,c.height);for(let p=0;p<mask.length;p++){let a=mask[p]*0.55,i=p*4;preview.data[i]=preview.data[i]*(1-a)+255*a;preview.data[i+1]*=1-a;preview.data[i+2]*=1-a}}ctx.putImageData(preview,0,0);$('status').textContent='Изменено пикселей: '+count+' · вне маски: '+outside;}
function dab(x,y,r){for(let j=Math.max(0,Math.floor(y-r));j<Math.min(c.height,y+r);j++)for(let i=Math.max(0,Math.floor(x-r));i<Math.min(c.width,x+r);i++){let a=Math.max(0,1-Math.hypot(i-x,j-y)/r),p=j*c.width+i;if(!a)continue;let v=erase?Math.max(0,mask[p]-a):Math.max(mask[p],a);if(v!==mask[p]){if(!stroke.has(p))stroke.set(p,mask[p]);mask[p]=v}}}
function paint(e){if(!down||!original||panMode)return;const b=c.getBoundingClientRect(),x=(e.clientX-b.left)*c.width/b.width,y=(e.clientY-b.top)*c.height/b.height,r=Number($('radius').value);let from=last||{x,y},n=Math.max(1,Math.ceil(Math.hypot(x-from.x,y-from.y)/Math.max(1,r/3)));for(let i=1;i<=n;i++)dab(from.x+(x-from.x)*i/n,from.y+(y-from.y)*i/n,r);last={x,y};showBefore=false;render()}
function finish(){down=false;last=null;if(stroke&&stroke.size){history.push(stroke);if(history.length>15)history.shift()}stroke=null}
c.onpointerdown=e=>{if(!original||down||panMode)return;down=true;stroke=new Map();c.setPointerCapture(e.pointerId);paint(e)};c.onpointermove=paint;c.onpointerup=c.onpointercancel=finish;$('undo').onclick=()=>{if(down||!mask)return;const h=history.pop();if(h){for(const [p,v] of h)mask[p]=v;render()}};$('erase').onclick=()=>{erase=!erase;$('erase').textContent=erase?'Ластик активен':'Ластик';$('erase').setAttribute('aria-pressed',String(erase))};$('maskView').onclick=()=>{showMask=!showMask;$('maskView').setAttribute('aria-pressed',String(showMask));render()};$('strength').oninput=render;$('clear').onclick=()=>{if(mask){mask.fill(0);history=[];render()}};$('before').onclick=()=>{showBefore=!showBefore;render()};$('save').onclick=()=>{if(!after)return;const exportCanvas=document.createElement('canvas');exportCanvas.width=c.width;exportCanvas.height=c.height;exportCanvas.getContext('2d').putImageData(after,0,0);exportCanvas.toBlob(b=>{if(!b)return;let a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='retouched.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)},'image/png');};if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.error);
const zones={forehead:[[.50,.24,.31,.12]],glabella:[[.50,.39,.07,.07]],eyes:[[.30,.53,.13,.045],[.70,.53,.13,.045]],cheeks:[[.26,.65,.14,.12],[.74,.65,.14,.12]],folds:[[.35,.72,.045,.10],[.65,.72,.045,.10]],chin:[[.50,.88,.17,.055]]};
$('autoZone').onclick=async()=>{if(!original||down)return;const source=original;try{const input=document.createElement('canvas');input.width=c.width;input.height=c.height;input.getContext('2d').putImageData(source,0,0);const faces=await detectPortrait(input);if(source!==original||down)return;if(faces.length!==1){$('status').textContent='Для авторетуши требуется одно распознанное лицо.';return}const points=faces[0].points;if(!points||points.length<468)throw Error('Landmarks required');const b=faces[0].boundingBox, selected=Array.from(document.querySelectorAll('input[name=autoZone]:checked'),e=>e.value), areas=selected.flatMap(z=>zones[z]||[]);if(!areas.length){$('status').textContent='Выберите хотя бы одну зону';return;}const protectedPixel=makeProtection(points,c.width,c.height,b);const changes=new Map();for(const [cx,cy,rx,ry] of areas){const x=b.x+cx*b.width,y=b.y+cy*b.height,a=rx*b.width,d=ry*b.height;if(a<=0||d<=0)continue;for(let j=Math.max(0,Math.floor(y-d));j<Math.min(c.height,Math.ceil(y+d));j++)for(let i=Math.max(0,Math.floor(x-a));i<Math.min(c.width,Math.ceil(x+a));i++){if(protectedPixel(i,j))continue;const p=j*c.width+i,k=p*4,R=source.data[k],G=source.data[k+1],B=source.data[k+2];if(R<45||R<G*.95||R<B*.95||Math.max(R,G,B)-Math.min(R,G,B)<8)continue;const t=Math.max(0,1-Math.hypot((i-x)/a,(j-y)/d)),v=Math.max(mask[p],Math.min(1,t*2));if(v>mask[p]){if(!changes.has(p))changes.set(p,mask[p]);mask[p]=v}}}if(changes.size){history.push(changes);if(history.length>15)history.shift()}showBefore=false;showMask=true;render();$('maskView').setAttribute('aria-pressed','true');$('status').textContent+=' · Проверьте приблизительную маску, уточните ластиком.'}catch(e){$('status').textContent='Не удалось распознать лицо. Используйте кисть.'}};

let meshPromise;
async function detectPortrait(input){
 
 if(!meshPromise)meshPromise=(async()=>{const {FaceLandmarker,FilesetResolver}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/vision_bundle.mjs');const files=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm');return FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'},runningMode:'IMAGE',numFaces:2})})().catch(e=>{meshPromise=null;throw e});
 const mesh=await meshPromise;return mesh.detect(input).faceLandmarks.map(points=>{const xs=points.map(p=>p.x*input.width),ys=points.map(p=>p.y*input.height),x=Math.min(...xs),y=Math.min(...ys);return {boundingBox:{x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y},points}})
}

function makeProtection(points,w,h,b){
 const groups=[[33,133,159,145,160,144,158,153],[362,263,386,374,385,380,387,373],[70,63,105,66,107,55,65,52,53,46],[336,296,334,293,300,285,295,282,283,276],[61,291,0,17,13,14,78,308],[1,2,98,327,168,4]];
 const pad=Math.max(2,b.width*.025);
 const boxes=groups.map(ids=>{const p=ids.map(i=>points[i]);return [Math.min(...p.map(v=>v.x*w))-pad,Math.min(...p.map(v=>v.y*h))-pad,Math.max(...p.map(v=>v.x*w))+pad,Math.max(...p.map(v=>v.y*h))+pad]});
 const oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109].map(i=>[points[i].x*w,points[i].y*h]);
 return (x,y)=>{if(boxes.some(([l,t,r,d])=>x>=l&&x<=r&&y>=t&&y<=d))return true;let inside=false;for(let i=0,j=oval.length-1;i<oval.length;j=i++){const [a,b]=oval[i],[c,d]=oval[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;const dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));if(Math.hypot(x-a-t*dx,y-b-t*dy)<pad)return true}return !inside};
}

$('preset').onchange=()=>{const v=$('preset').value;if(v==='custom')return;$('strength').value=v;$('sv').value=v+'%';render()};$('strength').addEventListener('input',()=>{$('preset').value='custom'});$('allZones').onclick=()=>{const items=Array.from(document.querySelectorAll('input[name=autoZone]'));const next=!items.every(e=>e.checked);items.forEach(e=>e.checked=next)};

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
 const n=w*h,l=new Float32Array(n),tmp=new Float32Array(n),low=new Float32Array(n),out=new Float32Array(n);
 const r=Math.max(2,Math.min(24,Math.round(Math.min(w,h)/120)));
 for(let p=0;p<n;p++)l[p]=.299*d[p*4]+.587*d[p*4+1]+.114*d[p*4+2];
 for(let y=0;y<h;y++){let sum=0;for(let j=-r;j<=r;j++)sum+=l[y*w+Math.max(0,Math.min(w-1,j))];for(let x=0;x<w;x++){tmp[y*w+x]=sum/(2*r+1);sum+=l[y*w+Math.min(w-1,x+r+1)]-l[y*w+Math.max(0,x-r)]}}
 for(let x=0;x<w;x++){let sum=0;for(let j=-r;j<=r;j++)sum+=tmp[Math.max(0,Math.min(h-1,j))*w+x];for(let y=0;y<h;y++){low[y*w+x]=sum/(2*r+1);sum+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x]}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let p=y*w+x,a=low[y*w+Math.max(0,x-r)],b=low[y*w+Math.min(w-1,x+r)],c=low[Math.max(0,y-r)*w+x],e=low[Math.min(h-1,y+r)*w+x];out[p]=Math.max(-12,Math.min(12,(a+b+c+e)/4-low[p]))}return out;
}
$('mode').onchange=render;

function healSample(data,mask,w,h,p,r){
 const x=p%w,y=Math.floor(p/w),sum=[0,0,0];let n=0;
 for(const scale of [1,2,3]){const radius=Math.max(2,r*scale);for(let j=0;j<16;j++){const a=j*Math.PI/8,xx=Math.round(x+Math.cos(a)*radius),yy=Math.round(y+Math.sin(a)*radius);if(xx<0||xx>=w||yy<0||yy>=h)continue;const q=yy*w+xx;if(mask[q]>0||data[q*4+3]!==data[p*4+3])continue;for(let k=0;k<3;k++)sum[k]+=data[q*4+k];n++}if(n>=8)break}return n?sum.map(v=>v/n):null;
}
let zoom=1,panMode=false,panStart=null;
const viewport=$('viewport');
function setZoom(value){const old=zoom;zoom=Math.max(1,Math.min(5,value));const x=(viewport.scrollLeft+viewport.clientWidth/2)/old,y=(viewport.scrollTop+viewport.clientHeight/2)/old;c.style.width=zoom*100+'%';$('zoomValue').value=Math.round(zoom*100)+'%';viewport.scrollLeft=x*zoom-viewport.clientWidth/2;viewport.scrollTop=y*zoom-viewport.clientHeight/2}
$('zoomIn').onclick=()=>setZoom(zoom+.25);$('zoomOut').onclick=()=>setZoom(zoom-.25);$('zoomReset').onclick=()=>setZoom(1);
$('panMode').onclick=()=>{finish();panMode=!panMode;$('panMode').setAttribute('aria-pressed',String(panMode));c.style.cursor=panMode?'grab':'crosshair'};
c.addEventListener('pointerdown',e=>{if(!panMode)return;panStart={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};c.setPointerCapture(e.pointerId)});
c.addEventListener('pointermove',e=>{if(!panStart||panStart.id!==e.pointerId)return;viewport.scrollLeft=panStart.left+panStart.x-e.clientX;viewport.scrollTop=panStart.top+panStart.y-e.clientY});
for(const event of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,()=>{panStart=null});
