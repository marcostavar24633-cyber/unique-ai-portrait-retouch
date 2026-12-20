const $=id=>document.getElementById(id), c=$('canvas'), ctx=c.getContext('2d',{willReadFrequently:true});let original,mask,base,after,down=false,showBefore=false;let history=[],stroke=null,last=null,erase=false;let showMask=false;let cloneSource=null,cloneOffset=null,pickClone=false;let compare=false;let tone,frequencyLow;let layers=[];
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;const b=await createImageBitmap(f);c.width=b.width;c.height=b.height;ctx.drawImage(b,0,0);b.close();original=ctx.getImageData(0,0,c.width,c.height);layers=[];updateLayers();history=[];stroke=null;last=null;cloneSource=null;cloneOffset=null;pickClone=false;mask=new Float32Array(c.width*c.height);base=new Float32Array(mask.length);const w=c.width,h=c.height,d=original.data;base=buildCorrection(d,w,h);tone=buildTone(d,w,h);frequencyLow=frequencyBlur(d,w,h);render()};
function render(){updateActiveTool();if(!original)return;queueAutosave();$('before').setAttribute('aria-pressed',String(showBefore));after=new ImageData(new Uint8ClampedArray(original.data),c.width,c.height);let count=0;for(let p=0;p<mask.length;p++){if(!mask[p])continue;let i=p*4;let raw=base[p]*(1-Number($('texture').value)/200)+tone[p]*Number($('tone').value)/100;const mode=$('mode').value;if(mode==='frequency'){const l=.299*original.data[i]+.587*original.data[i+1]+.114*original.data[i+2];raw=tone[p]*Number($('tone').value)/100-(l-frequencyLow[p])*(1-Number($('texture').value)/100)}if(mode==='dodge'||mode==='burn')raw=localExposure(original.data[i],original.data[i+1],original.data[i+2],mode==='dodge'?1:-1);if(mode==='circles')raw=Math.min(25,base[p]*1.4+5);if(mode==='shine')raw=-Math.max(0,Math.min(24,(Math.max(original.data[i],original.data[i+1],original.data[i+2])-180)*.32));if(mode==='blemish')raw=Math.max(-20,Math.min(20,tone[p]*2+base[p]*.5));let delta=Math.max(-Math.min(...original.data.subarray(i,i+3)),Math.min(raw*mask[p]*Number($('strength').value)/100,255-Math.max(...original.data.subarray(i,i+3))));if(mode==='clone'){if(cloneOffset){const x=p%c.width+cloneOffset.x,y=Math.floor(p/c.width)+cloneOffset.y;if(x>=0&&x<c.width&&y>=0&&y<c.height){const q=(y*c.width+x)*4,a=mask[p]*Number($('strength').value)/100;for(let k=0;k<3;k++)after.data[i+k]=original.data[i+k]*(1-a)+original.data[q+k]*a}}}else if(mode==='heal'){const sample=healSample(original.data,mask,c.width,c.height,p,Number($('radius').value));if(sample){const a=mask[p]*Number($('strength').value)/100;for(let k=0;k<3;k++)after.data[i+k]=original.data[i+k]*(1-a)+sample[k]*a}}else{for(let k=0;k<3;k++)after.data[i+k]+=delta;}if(after.data[i]!==original.data[i]||after.data[i+1]!==original.data[i+1]||after.data[i+2]!==original.data[i+2])count++}const covered=new Uint8Array(mask.length);const composed=new Uint8ClampedArray(original.data);for(const layer of layers){if(!layer.visible)continue;for(let j=0;j<layer.indices.length;j++){const p=layer.indices[j],i=p*4;covered[p]=1;for(let k=0;k<3;k++)composed[i+k]+=layer.deltas[j*3+k]*(layer.opacity??1)}}for(let p=0;p<mask.length;p++){if(mask[p]>0){covered[p]=1;for(let k=0;k<3;k++)composed[p*4+k]+=after.data[p*4+k]-original.data[p*4+k]}}after=new ImageData(composed,c.width,c.height);count=0;for(let p=0;p<mask.length;p++){if([0,1,2].some(k=>after.data[p*4+k]!==original.data[p*4+k]))count++}let outside=0;for(let p=0;p<mask.length;p++){if(!covered[p]){for(let k=0;k<4;k++)if(after.data[p*4+k]!==original.data[p*4+k]){outside++;break}}}if(outside){after=null;$('status').textContent='Ошибка Pixel Lock';return}let preview=showBefore?original:after;if(compare){preview=new ImageData(new Uint8ClampedArray(after.data),c.width,c.height);const split=Math.round(c.width*Number($('compareRange').value)/100);for(let y=0;y<c.height;y++){const start=y*c.width*4;preview.data.set(original.data.subarray(start,start+split*4),start)}}if(showMask&&!compare){preview=new ImageData(new Uint8ClampedArray(preview.data),c.width,c.height);for(let p=0;p<mask.length;p++){let a=mask[p]*0.55,i=p*4;preview.data[i]=preview.data[i]*(1-a)+255*a;preview.data[i+1]*=1-a;preview.data[i+2]*=1-a}}ctx.putImageData(preview,0,0);$('status').textContent='Изменено пикселей: '+count+' · вне маски: '+outside;}
function dab(x,y,r){for(let j=Math.max(0,Math.floor(y-r));j<Math.min(c.height,y+r);j++)for(let i=Math.max(0,Math.floor(x-r));i<Math.min(c.width,x+r);i++){let a=Math.max(0,1-Math.hypot(i-x,j-y)/r),p=j*c.width+i;if(!a)continue;let v=erase?Math.max(0,mask[p]-a):Math.max(mask[p],a);if(v!==mask[p]){if(!stroke.has(p))stroke.set(p,mask[p]);mask[p]=v}}}
function paint(e){if(!down||!original||panMode)return;const b=c.getBoundingClientRect(),x=(e.clientX-b.left)*c.width/b.width,y=(e.clientY-b.top)*c.height/b.height,r=Number($('radius').value);if($('mode').value==='clone'&&!cloneOffset){if(!cloneSource)return;cloneOffset={x:cloneSource.x-Math.round(x),y:cloneSource.y-Math.round(y)}}let from=last||{x,y},n=Math.max(1,Math.ceil(Math.hypot(x-from.x,y-from.y)/Math.max(1,r/3)));for(let i=1;i<=n;i++)dab(from.x+(x-from.x)*i/n,from.y+(y-from.y)*i/n,r);last={x,y};showBefore=false;render()}
function finish(){if(stroke&&stroke.size)queueAutosave();down=false;last=null;if(stroke&&stroke.size){history.push(stroke);if(history.length>15)history.shift()}stroke=null}
c.onpointerdown=e=>{if(!original||down||panMode||compare||e.pointerType==='touch')return;down=true;stroke=new Map();c.setPointerCapture(e.pointerId);paint(e)};c.onpointermove=paint;c.onpointerup=c.onpointercancel=finish;$('undo').onclick=()=>{if(down||!mask)return;const h=history.pop();if(h){for(const [p,v] of h)mask[p]=v;render()}};$('erase').onclick=()=>{erase=!erase;$('erase').textContent=erase?'Ластик активен':'Ластик';$('erase').setAttribute('aria-pressed',String(erase))};$('maskView').onclick=()=>{showMask=!showMask;$('maskView').setAttribute('aria-pressed',String(showMask));render()};$('strength').oninput=render;$('clear').onclick=()=>{if(mask){mask.fill(0);history=[];render()}};$('before').onclick=()=>{compare=false;$('compare').setAttribute('aria-pressed','false');$('compareControls').hidden=true;showBefore=!showBefore;render()};$('save').onclick=()=>{if(!after)return;const exportCanvas=document.createElement('canvas');exportCanvas.width=c.width;exportCanvas.height=c.height;exportCanvas.getContext('2d').putImageData(after,0,0);exportCanvas.toBlob(b=>{if(!b)return;let a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='retouched.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)},'image/png');};if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.error);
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
c.addEventListener('pointerdown',e=>{if(!panMode||gestureBlocked)return;panStart={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};c.setPointerCapture(e.pointerId)});
c.addEventListener('pointermove',e=>{if(gestureBlocked||!panStart||panStart.id!==e.pointerId)return;viewport.scrollLeft=panStart.left+panStart.x-e.clientX;viewport.scrollTop=panStart.top+panStart.y-e.clientY});
for(const event of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,()=>{panStart=null});

$('clonePick').onclick=()=>{if(!original)return;finish();pickClone=true;$('status').textContent='Коснитесь чистого участка кожи';};
c.addEventListener('pointerdown',e=>{if(!pickClone||!original)return;e.stopImmediatePropagation();const b=c.getBoundingClientRect();cloneSource={x:Math.min(c.width-1,Math.max(0,Math.floor((e.clientX-b.left)*c.width/b.width))),y:Math.min(c.height-1,Math.max(0,Math.floor((e.clientY-b.top)*c.height/b.height)))};cloneOffset=null;pickClone=false;$('mode').value='clone';$('status').textContent='Источник выбран. Выделите дефект.'},true);

const touches=new Map();let pinch=null,pendingTouch=null,touchPaint=false,gestureBlocked=false;
function touchDistance(){const [a,b]=Array.from(touches.values());return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
function cancelTouchPaint(){if(touchPaint&&stroke){for(const [p,v] of stroke)mask[p]=v;stroke=null;finish();render()}touchPaint=false;pendingTouch=null}
c.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'||!original)return;touches.set(e.pointerId,e);c.setPointerCapture(e.pointerId);if(touches.size===2){cancelTouchPaint();gestureBlocked=true;panStart=null;pinch={distance:Math.max(1,touchDistance()),zoom};return}if(touches.size===1&&!panMode&&!compare&&!gestureBlocked)pendingTouch=e},true);
c.addEventListener('pointermove',e=>{if(!touches.has(e.pointerId))return;touches.set(e.pointerId,e);if(pinch&&touches.size===2){setZoom(pinch.zoom*touchDistance()/pinch.distance);return}if(gestureBlocked||panMode)return;if(pendingTouch&&!touchPaint&&Math.hypot(e.clientX-pendingTouch.clientX,e.clientY-pendingTouch.clientY)>5){down=true;stroke=new Map();touchPaint=true;paint(pendingTouch);pendingTouch=null}if(touchPaint)paint(e)},true);
function endTouch(e){if(!touches.has(e.pointerId))return;if(e.type==='pointerup'&&pendingTouch&&!gestureBlocked&&!panMode){down=true;stroke=new Map();paint(pendingTouch);finish()}if(touchPaint){if(e.type==='pointercancel')cancelTouchPaint();else finish()}touchPaint=false;pendingTouch=null;touches.delete(e.pointerId);if(touches.size<2)pinch=null;if(!touches.size)gestureBlocked=false}
for(const event of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,endTouch,true);

$('compare').onclick=()=>{if(!original)return;finish();compare=!compare;showBefore=false;$('compare').setAttribute('aria-pressed',String(compare));$('compareControls').hidden=!compare;render()};$('compareRange').oninput=render;


function updateLayers(){queueAutosave();
 const list=$('layerList');list.replaceChildren();
 layers.forEach((layer,index)=>{
 const row=document.createElement('div');row.className='layerRow';
 const name=document.createElement('input');name.type='text';name.value=layer.name;name.maxLength=80;name.setAttribute('aria-label','Название слоя');name.onchange=()=>{layer.name=name.value.trim()||'Слой';name.value=layer.name;queueAutosave()};
 const controls=document.createElement('div');controls.className='layerButtons';
 function button(label,action,disabled=false){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.onclick=action;controls.append(b)}
 button(layer.visible?'Скрыть':'Показать',()=>{layer.visible=!layer.visible;updateLayers();render()});
 button('↑',()=>{[layers[index-1],layers[index]]=[layers[index],layers[index-1]];updateLayers();render()},index===0);
 button('↓',()=>{[layers[index+1],layers[index]]=[layers[index],layers[index+1]];updateLayers();render()},index===layers.length-1);
 button('Копия',()=>{if(layers.length>=10)return;layers.splice(index+1,0,{...layer,name:layer.name+' (копия)'});updateLayers();render()},layers.length>=10);
 button('Удалить',()=>{layers.splice(index,1);updateLayers();render()});
 const label=document.createElement('label'),range=document.createElement('input'),out=document.createElement('output');range.type='range';range.min=0;range.max=100;range.value=Math.round((layer.opacity??1)*100);out.value=range.value+'%';label.append('Интенсивность ',out,range);range.oninput=()=>{layer.opacity=Number(range.value)/100;out.value=range.value+'%';render()};row.append(name,controls,label);list.append(row);
 })
}
$('commitLayer').onclick=()=>{if(!original||down||!mask.some(v=>v>0))return;if(layers.length>=10){$('status').textContent='Лимит: 10 слоёв';return}const previous=layers;let draft;try{layers=[];render();draft=after}finally{layers=previous}if(!draft){render();return}const indices=[],deltas=[];for(let p=0;p<mask.length;p++){if(!mask[p])continue;const i=p*4;const d=[0,1,2].map(k=>draft.data[i+k]-original.data[i+k]);if(d.some(v=>v!==0)){indices.push(p);deltas.push(...d)}}if(!indices.length){render();return}layers.push({name:$('mode').selectedOptions[0].textContent,visible:true,opacity:1,indices:Uint32Array.from(indices),deltas:Int16Array.from(deltas)});mask.fill(0);history=[];cloneOffset=null;updateLayers();render()};

function projectDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open('unique-retouch-projects',1);req.onupgradeneeded=()=>req.result.createObjectStore('projects');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
const projectFields=['mode','strength','texture','tone','radius','preset'];
async function saveProject(slot='latest'){if(!original||down)return;const data={version:1,w:c.width,h:c.height,original:new Uint8ClampedArray(original.data),mask:new Float32Array(mask),layers:structuredClone(layers),cloneSource,cloneOffset,settings:Object.fromEntries(projectFields.map(k=>[k,$(k).value]))};let db;try{db=await projectDB();await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(data,slot);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});$('projectStatus').textContent=slot==='backup'?'Резервная копия сохранена':'Проект сохранён на устройстве'}catch(e){$('projectStatus').textContent='Ошибка сохранения: '+e.message}finally{db?.close()}}
async function restoreProject(slot='latest'){if(down)return;if(original&&!confirm('Заменить текущий проект сохранённым?'))return;let db;try{db=await projectDB();const data=await new Promise((resolve,reject)=>{const req=db.transaction('projects','readonly').objectStore('projects').get(slot);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});if(!data){$('projectStatus').textContent='Нет сохранённого проекта';return}if(data.version!==1||!Number.isInteger(data.w)||!Number.isInteger(data.h)||data.w<1||data.h<1||data.original.length!==data.w*data.h*4||data.mask.length!==data.w*data.h)throw Error('Повреждённый проект');const restored=new ImageData(data.original,data.w,data.h),nextBase=buildCorrection(restored.data,data.w,data.h),nextTone=buildTone(restored.data,data.w,data.h);finish();c.width=data.w;c.height=data.h;original=restored;mask=data.mask;base=nextBase;tone=nextTone;frequencyLow=frequencyBlur(restored.data,data.w,data.h);layers=data.layers||[];cloneSource=data.cloneSource;cloneOffset=data.cloneOffset;history=[];showBefore=false;for(const k of projectFields)if(data.settings?.[k]!=null)$(k).value=data.settings[k];for(const [id,key,suffix] of [['sv','strength','%'],['tv','texture','%'],['tonev','tone','%'],['rv','radius',' px']])$(id).value=$(key).value+suffix;updateLayers();render();$('projectStatus').textContent='Проект восстановлен'}catch(e){$('projectStatus').textContent='Ошибка восстановления: '+e.message}finally{db?.close()}}
$('projectSave').onclick=()=>saveProject();$('projectRestore').onclick=()=>restoreProject();

let autoTimer=null;
function queueAutosave(){if(!original||!$('autoSave')?.checked)return;clearTimeout(autoTimer);autoTimer=setTimeout(()=>{if(down){queueAutosave();return}saveProject()},1500)}
$('autoSave').onchange=()=>{clearTimeout(autoTimer);if($('autoSave').checked)queueAutosave();else $('projectStatus').textContent='Автосохранение отключено'};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&original&&$('autoSave').checked&&!down){clearTimeout(autoTimer);saveProject()}});

$('backupSave').onclick=()=>{if(original&&confirm('Записать текущий проект в резервную копию?'))saveProject('backup')};$('backupRestore').onclick=()=>restoreProject('backup');

function localExposure(r,g,b,direction){const l=(.2126*r+.7152*g+.0722*b)/255;return direction*32*Math.sqrt(Math.max(0,4*l*(1-l)))}

function frequencyBlur(d,w,h){const n=w*h,t=new Float32Array(n),out=new Float32Array(n),r=Math.max(2,Math.min(24,Math.round(Math.min(w,h)/120))),lum=p=>.299*d[p*4]+.587*d[p*4+1]+.114*d[p*4+2];for(let y=0;y<h;y++){let sum=0;for(let j=-r;j<=r;j++)sum+=lum(y*w+Math.max(0,Math.min(w-1,j)));for(let x=0;x<w;x++){t[y*w+x]=sum/(2*r+1);sum+=lum(y*w+Math.min(w-1,x+r+1))-lum(y*w+Math.max(0,x-r))}}for(let x=0;x<w;x++){let sum=0;for(let j=-r;j<=r;j++)sum+=t[Math.max(0,Math.min(h-1,j))*w+x];for(let y=0;y<h;y++){out[y*w+x]=sum/(2*r+1);sum+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x]}}return out}

function wrinkleScore(d,w,h,x,y){
 const lum=(a,b)=>{const i=(Math.max(0,Math.min(h-1,b))*w+Math.max(0,Math.min(w-1,a)))*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};
 const ridge=(x,y,dx,dy,r)=>Math.max(0,Math.min(lum(x-dx*r,y-dy*r),lum(x+dx*r,y+dy*r))-lum(x,y));
 let best=0;const scale=Math.max(1,Math.min(4,Math.round(Math.min(w,h)/600)));
 for(const [dx,dy] of [[0,1],[1,0],[1,1],[1,-1]])for(const r of [scale,2*scale,3*scale]){
 const center=ridge(x,y,dx,dy,r),left=ridge(x-dy*r,y+dx*r,dx,dy,r),right=ridge(x+dy*r,y-dx*r,dx,dy,r);
 const continuity=Math.min(center,Math.max(left,right), (left+right)/2);
 best=Math.max(best,continuity);
 }return Math.max(0,Math.min(1,(best-3)/18))
}
$('detectWrinkles').onclick=()=>{if(!original||down||!mask.some(v=>v>0))return;const old=new Map();let count=0;for(let p=0;p<mask.length;p++){if(!mask[p])continue;const score=wrinkleScore(original.data,c.width,c.height,p%c.width,Math.floor(p/c.width));const v=mask[p]*score;if(v!==mask[p]){old.set(p,mask[p]);mask[p]=v}if(v>0)count++}if(old.size){history.push(old);if(history.length>15)history.shift()}render();$('status').textContent+=' · кандидаты морщин: '+count};

function recommendedStrength(scores){let sum=0,n=0;for(const v of scores){if(Number.isFinite(v)&&v>0){sum+=Math.min(1,v);n++}}return n?Math.round(25+35*sum/n):0}
$('smartStrength').onclick=()=>{if(!original||down)return;let sum=0,n=0;for(let p=0;p<mask.length;p++){if(mask[p]<=0)continue;const score=wrinkleScore(original.data,c.width,c.height,p%c.width,Math.floor(p/c.width));if(score>0){sum+=score;n++}}const strength=recommendedStrength(n?[sum/n]:[]);if(!strength){$('status').textContent='Выраженные линии в маске не обнаружены';return}$('mode').value='wrinkle';$('strength').value=strength;$('sv').value=strength+'%';render();$('status').textContent+=' · рекомендовано '+strength+'%'};

function updateActiveTool(){if($('quickMode'))$('quickMode').value=$('mode').value;if($('quick_strength'))syncQuickControls();const el=$('activeTool');if(!el)return;const params=$('activeParams');if(params)params.textContent=panMode||compare?'Режим просмотра':pickClone?'Коснитесь источника':(erase?'':'Сила '+$('strength').value+'% · ')+'Кисть '+$('radius').value+' px';const mode=$('mode');el.textContent=pickClone?'Выбор источника клонирования':compare?'Сравнение до / после':panMode?'Перемещение':erase?'Ластик':mode.selectedOptions[0]?.textContent||'Кисть'}
document.addEventListener('click',()=>queueMicrotask(updateActiveTool));document.addEventListener('change',()=>queueMicrotask(updateActiveTool));document.addEventListener('input',()=>queueMicrotask(updateActiveTool));c.addEventListener('pointerdown',()=>queueMicrotask(updateActiveTool),true);updateActiveTool();

const brushOutline=$('brushOutline');let outlinePoint=null;
function hideBrushOutline(){outlinePoint=null;brushOutline.hidden=true}
function drawBrushOutline(){if(!outlinePoint||!original||panMode||compare||pickClone||touches.size>1){brushOutline.hidden=true;return}const b=c.getBoundingClientRect(),{x,y}=outlinePoint;if(x<b.left||x>b.right||y<b.top||y>b.bottom){brushOutline.hidden=true;return}const diameter=2*Number($('radius').value)*b.width/c.width;brushOutline.style.width=diameter+'px';brushOutline.style.height=diameter+'px';brushOutline.style.left=x+'px';brushOutline.style.top=y+'px';brushOutline.style.borderColor=erase?'#ff8080':'#e5c38b';brushOutline.hidden=false}
for(const event of ['pointermove','pointerdown'])c.addEventListener(event,e=>{outlinePoint={x:e.clientX,y:e.clientY};drawBrushOutline()});
for(const event of ['pointerleave','pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,hideBrushOutline);
document.addEventListener('input',drawBrushOutline);document.addEventListener('click',drawBrushOutline);viewport.addEventListener('scroll',hideBrushOutline);window.addEventListener('resize',hideBrushOutline);

function syncQuickControls(){for(const key of ['strength','radius']){const source=$(key),quick=$('quick_'+key);quick.value=source.value;$('quickValue_'+key).textContent=source.value+(key==='strength'?'%':' px')}}
for(const key of ['strength','radius']){const source=$(key),quick=$('quick_'+key);for(const attr of ['min','max','step'])if(source.hasAttribute(attr))quick.setAttribute(attr,source.getAttribute(attr));quick.oninput=()=>{source.value=quick.value;source.dispatchEvent(new Event('input',{bubbles:true}));syncQuickControls();updateActiveTool();drawBrushOutline()}}
document.addEventListener('input',syncQuickControls);document.addEventListener('click',()=>queueMicrotask(syncQuickControls));document.addEventListener('change',()=>queueMicrotask(syncQuickControls));syncQuickControls();

$('quickMode').onchange=()=>{$('mode').value=$('quickMode').value;$('mode').dispatchEvent(new Event('change',{bubbles:true}));updateActiveTool();render()};

function setPhotoFocus(active){document.body.classList.toggle('focusPhoto',active);const button=$('focusPhoto');button.setAttribute('aria-pressed',String(active));button.textContent=active?'Вернуть настройки':'Развернуть фото';hideBrushOutline()}
$('focusPhoto').onclick=()=>setPhotoFocus(!document.body.classList.contains('focusPhoto'));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('focusPhoto'))setPhotoFocus(false)});
