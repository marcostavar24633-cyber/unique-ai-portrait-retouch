function isDelayedClick(timestamp,now,origin,maxDelay=900){const t=timestamp>1e12?timestamp-origin:timestamp;return Number.isFinite(t)&&t>0&&now-t>maxDelay&&now-t<600000}
document.addEventListener('click',event=>{const target=event.target?.closest?.('button');if(event.isTrusted&&target&&isDelayedClick(event.timeStamp,performance.now(),performance.timeOrigin)){event.preventDefault();event.stopImmediatePropagation();const out=document.getElementById('status');if(out)out.textContent='Предыдущее нажатие устарело во время расчёта. Нажмите ещё раз.'}},true);
let identitySource=null,identityGuard=null,showIdentity=false,identityMap=null;
const $=id=>document.getElementById(id), c=$('canvas'), ctx=c.getContext('2d',{willReadFrequently:true});let original,mask,base,after,down=false,showBefore=false;let history=[],stroke=null,last=null,erase=false;let showMask=false,showChangeMap=false;let autoReportRequested=false,activeAutoReport=null;let cloneSource=null,cloneOffset=null,pickClone=false;let compare=false;let tone;let layers=[];
let projectLoadEpoch=0,projectLoading=false;
$('file').onchange=()=>{const input=$('file'),f=input.files[0];input.value='';if(f)void openPhoto(f)};
function validImageSize(w,h){return Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>0&&h>0&&Number.isSafeInteger(w*h*4)&&w*h*4<=0xffffffff}
async function decodePhoto(file){
 let bitmap,canvas;
 try{
  bitmap=await createImageBitmap(file);
  if(!validImageSize(bitmap.width,bitmap.height))throw Error('Недопустимый размер фотографии');
  canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
  const target=canvas.getContext('2d',{willReadFrequently:true});if(!target||canvas.width!==bitmap.width||canvas.height!==bitmap.height)throw Error('Недостаточно памяти для фотографии');
  target.drawImage(bitmap,0,0);const image=target.getImageData(0,0,canvas.width,canvas.height);
  return {image,mask:new Float32Array(image.width*image.height),layers:[],cloneSource:null,cloneOffset:null};
 }finally{bitmap?.close();if(canvas){canvas.width=0;canvas.height=0}}
}
async function openPhoto(file){
 if(down)return;if(original&&(layers.length||mask?.some(v=>v>0))&&!confirm('Заменить текущую фотографию? Несохранённые изменения могут быть потеряны.'))return;
 const epoch=++projectLoadEpoch;projectLoading=true;
 $('projectStatus').textContent='Загрузка фотографии…';
 try{
  await saveQueue;if(epoch!==projectLoadEpoch)return;const next=await decodePhoto(file);await saveQueue;
  if(epoch!==projectLoadEpoch)return;if(down)throw Error('Завершите движение кисти и повторите загрузку');
  installProject(next);$('projectStatus').textContent='Фотография загружена';void scanIdentity();
 }catch(e){if(epoch===projectLoadEpoch)$('projectStatus').textContent='Ошибка загрузки: '+(e.message||'неизвестная ошибка')+' · текущий проект сохранён в редакторе'}finally{if(epoch===projectLoadEpoch)projectLoading=false}
}
function render(options){cancelScheduledRender();updateActiveTool();if(!original)return;const started=performance.now();after=null;try{if(!options?.skipAutosave)queueAutosave();$('before').setAttribute('aria-pressed',String(showBefore||compare));$('before').textContent='До / После · '+(compare?'Шторка':showBefore?'Оригинал':'Результат');const prepared=options?.preparedActive;if(prepared&&!auditComposite(original.data,prepared,mask,c.width,c.height,identitySource===original?identityGuard:null).ok)throw Error('Фоновый результат нарушает Pixel Lock');after=new ImageData(prepared||new Uint8ClampedArray(original.data),c.width,c.height);const mode=$('mode').value;const frequencyScale=mode==='frequency'?Number($('frequencyScale').value):100;let frequencyLow=null;const opt_adaptiveWrinkle=$('adaptiveWrinkle').checked;const opt_textureLock=$('textureLock').checked;const opt_naturalLock=$('naturalLock').checked;const opt_autoCircles=$('autoCircles').checked;const opt_autoBlemish=$('autoBlemish').checked;const opt_autoRedness=$('autoRedness').checked;const opt_protectDetails=$('protectDetails').checked;const opt_pigmentLock=$('pigmentLock').checked;const opt_frequencyWrinkles=$('frequencyWrinkles').checked;const val_texture=Number($('texture').value);const val_tone=Number($('tone').value);const val_strength=Number($('strength').value);const val_radius=Number($('radius').value);const weights=Object.fromEntries(['wrinkle','tone','shine','eyes','spots','redness','depth'].map(k=>[k,enhanceWeight(k)]));const needs=retouchBufferNeeds(mode,opt_adaptiveWrinkle,mode==='autoEnhance'&&opt_autoCircles&&enhanceFace?.source===original,val_tone);const activeGuard=identitySource===original?identityGuard:null;if(!prepared)for(let p=0;p<mask.length;p++){if(!(mask[p]>0)||!val_strength)continue;if(activeGuard&&activeGuard(p%c.width,Math.floor(p/c.width)))continue;let i=p*4;if(opt_pigmentLock&&(mode==='frequency'||mode==='wrinkle'||mode==='autoEnhance')&&cachedSkinMetric('pigment',p,pigmentDetail))continue;const toneValue=needs.tone?(tone??=buildTone(original.data,c.width,c.height))[p]:0;if(mode==='frequency'){if(opt_protectDetails&&cachedSkinMetric('details',p,darkDetail))continue;const alpha=retouchEdgeWeight(mask[p])*val_strength/100;if(!alpha)continue;const texture=frequencyNaturalTexture(frequencySelectiveWeight(val_texture/100,opt_textureLock?cachedSkinMetric('texture',p,textureRetention):1,opt_frequencyWrinkles?cachedWrinkleWeight(p):1),opt_naturalLock);const toneDelta=toneValue*val_tone/100;if(texture===1&&!toneDelta)continue;const low=texture===1?null:(frequencyLow??(frequencyLow=getRgbFrequencyLow(frequencyScale)));applyFrequencyPixel(original.data,after.data,p,low,toneDelta,texture,alpha,opt_pigmentLock,opt_naturalLock);continue}const baseValue=needs.base?(base??=buildCorrection(original.data,c.width,c.height))[p]:0;let raw=baseValue*(1-val_texture/200)+toneValue*val_tone/100;if(mode==='dodge'||mode==='burn')raw=localExposure(original.data[i],original.data[i+1],original.data[i+2],mode==='dodge'?1:-1);if(mode==='circles')raw=Math.min(25,baseValue*1.4+5);if(mode==='shine')raw=-Math.max(0,Math.min(24,(Math.max(original.data[i],original.data[i+1],original.data[i+2])-180)*.32));if(mode==='blemish')raw=Math.max(-20,Math.min(20,toneValue*2+baseValue*.5));if(mode==='wrinkle'&&opt_adaptiveWrinkle){const score=cachedWrinkleWeight(p);raw=directionalWrinkleLift(score,cachedWrinkleContrast(p))*(1-val_texture/200)+toneValue*val_tone/100*score}if(mode==='wrinkle'&&opt_textureLock)raw*=cachedSkinMetric('texture',p,textureRetention);if(mode==='wrinkle'&&opt_naturalLock)raw=naturalLimit(raw,original.data,c.width,c.height,p);if(mode==='autoEnhance')raw=enhancementDelta(toneValue,cachedWrinkleWeight(p),cachedWrinkleContrast(p),cachedSkinMetric('texture',p,textureRetention),Math.max(original.data[i],original.data[i+1],original.data[i+2]),original.data,c.width,c.height,p,weights);if(mode==='autoEnhance'&&opt_autoCircles&&enhanceFace?.source===original){const [x,y]=frameCoordinates(enhanceFace.frame,p%c.width,Math.floor(p/c.width));raw=naturalLimit(raw+weights.eyes*underEyeWeight(x,y,enhanceFace.eyeAreas)*Math.min(10,Math.max(0,baseValue*.5+toneValue*.3)),original.data,c.width,c.height,p)}if(mode==='autoEnhance'&&opt_autoBlemish)raw=naturalLimit(raw+weights.spots*cachedSkinMetric('spots',p,spotCorrection)*(1-cachedWrinkleWeight(p)),original.data,c.width,c.height,p);if((mode==='autoEnhance'||mode==='wrinkle')&&opt_protectDetails&&cachedSkinMetric('details',p,darkDetail))continue;const effectiveMask=mode==='autoEnhance'?autoEnhanceMaskWeight(mask[p]):mode==='wrinkle'?retouchEdgeWeight(mask[p]):mask[p];let delta=Math.max(-Math.min(original.data[i],original.data[i+1],original.data[i+2]),Math.min(raw*effectiveMask*val_strength/100,255-Math.max(original.data[i],original.data[i+1],original.data[i+2])));if(mode==='clone'){if(cloneOffset){const x=p%c.width+cloneOffset.x,y=Math.floor(p/c.width)+cloneOffset.y;if(x>=0&&x<c.width&&y>=0&&y<c.height){const q=(y*c.width+x)*4,a=mask[p]*val_strength/100;for(let k=0;k<3;k++)after.data[i+k]=original.data[i+k]*(1-a)+original.data[q+k]*a}}}else if(mode==='heal'){const sample=healSample(original.data,mask,c.width,c.height,p,val_radius);if(sample){const a=mask[p]*val_strength/100;for(let k=0;k<3;k++)after.data[i+k]=original.data[i+k]*(1-a)+sample[k]*a}}else{for(let k=0;k<3;k++)after.data[i+k]+=delta;if(mode==='autoEnhance'&&opt_autoRedness){const correction=weights.redness*cachedSkinMetric('redness',p,rednessCorrection)*effectiveMask*val_strength/100;after.data[i]-=correction;after.data[i+1]+=correction*.35;}}}let report=null;if(typeof autoReportRequested!=='undefined'&&autoReportRequested&&mode==='autoEnhance'){try{report=buildActiveAutoReport(original,after.data,mask,c.width,c.height,activeGuard,val_strength,opt_pigmentLock,opt_protectDetails)}catch(e){if(typeof diagnosticActive!=='undefined'&&diagnosticActive)diagnosticEvent('active-report-error',{message:String(e.message||'error').slice(0,200)})}}const {covered,composed}=composeRetouch(original.data,after.data,mask,layers);if(activeGuard&&composed!==after.data){for(let p=0;p<mask.length;p++)if(covered[p]>0&&activeGuard(p%c.width,Math.floor(p/c.width)))composed.set(original.data.subarray(p*4,p*4+4),p*4)}if(composed!==after.data)after=new ImageData(composed,c.width,c.height);const audit=auditComposite(original.data,after.data,covered,c.width,c.height,identitySource===original?identityGuard:null);const {changed:count,outside,protectedDiff,alphaChanged}=audit;if(typeof diagnosticEvent==='function')diagnosticEvent('audit',{...(diagnosticActive?{impact:maskedImpact(original.data,after.data,mask)}:{}),changed:count,outside,protectedDiff,alphaChanged,compare,mode,strength:val_strength,masked:mask.reduce((n,v)=>n+(v>0?1:0),0),identity:!!activeGuard,erase:typeof erase!=='undefined'&&erase});if(!audit.ok){after=null;$('status').textContent=protectedDiff?'Ошибка защиты черт лица':alphaChanged?'Ошибка защиты прозрачности':'Ошибка Pixel Lock';return false}if(report)activeAutoReport=report;$('maskView').setAttribute('aria-pressed',String(showMask&&!compare&&!showBefore));$('identityView').setAttribute('aria-pressed',String(showIdentity&&!compare&&!showBefore));drawRetouchPreview();if($('qualityPanel').open)updateQuality();$('status').textContent='Изменено пикселей: '+count+' · вне маски: '+outside+(identitySource===original&&identityGuard?' · защищённые изменены: '+protectedDiff:' · защита черт не подтверждена');return true}catch(e){if(typeof diagnosticEvent==='function')diagnosticEvent('render-error',{message:String(e.message||'error').slice(0,200)});after=null;$('status').textContent='Ошибка обработки: '+(e.message||'неизвестная ошибка');return false}finally{recordRenderTime(performance.now()-started)}}

function drawRetouchPreview(){let preview=showBefore?original:after;const copyPreview=()=>{if(preview===original||preview===after)preview=new ImageData(new Uint8ClampedArray(preview.data),c.width,c.height)};if(showMask&&!compare&&!showBefore){copyPreview();for(let p=0;p<mask.length;p++){let a=mask[p]*0.55,i=p*4;preview.data[i]=preview.data[i]*(1-a)+255*a;preview.data[i+1]*=1-a;preview.data[i+2]*=1-a}}if(showMask&&!compare&&!showBefore&&problemPreview?.size){copyPreview();for(const p of problemPreview){const i=p*4;preview.data[i]=Math.round(preview.data[i]*.3);preview.data[i+1]=Math.round(preview.data[i+1]*.3+190*.7);preview.data[i+2]=Math.round(preview.data[i+2]*.3+255*.7)}}if(showIdentity&&!compare&&!showBefore&&identitySource===original&&identityGuard){if(!identityMap){identityMap=new Uint8Array(mask.length);for(let p=0;p<mask.length;p++)identityMap[p]=identityGuard(p%c.width,Math.floor(p/c.width))?1:0}copyPreview();for(let p=0;p<mask.length;p++)if(identityMap[p]){const i=p*4;preview.data[i]=preview.data[i]*.7+45;preview.data[i+1]=preview.data[i+1]*.7+32;preview.data[i+2]=preview.data[i+2]*.7+76}}if($('intensityMap').checked&&!compare&&!showBefore){copyPreview();for(let p=0;p<mask.length;p++){if(!mask[p]||(identitySource===original&&identityGuard&&identityGuard(p%c.width,Math.floor(p/c.width))))continue;const v=mask[p]*Number($('strength').value)/100;const rgb=intensityColor(v),a=.65,i=p*4;for(let k=0;k<3;k++)preview.data[i+k]=preview.data[i+k]*(1-a)+rgb[k]*a}}if(showChangeMap&&!compare&&!showBefore){copyPreview();const q=paintChangeMap(original.data,after.data,preview.data,mask);$('changeMapStatus').textContent='Фактические изменения: '+q.changed+' пикс. · ΔRGB 1–2: '+q.weak+' · ΔRGB ≥3: '+q.visible+' · из них в активной маске: '+q.active+(q.changed?'':' · изменений RGB нет');}else if(showChangeMap)$('changeMapStatus').textContent='Карта скрыта в режиме сравнения или оригинала.';else $('changeMapStatus').textContent='';$('changeMap').setAttribute('aria-pressed',String(showChangeMap&&!compare&&!showBefore));if(compare)refreshCurtain();else ctx.putImageData(preview,0,0);}
function renderViewOnly(){if(!original)return false;updateActiveTool();$('before').setAttribute('aria-pressed',String(showBefore||compare));$('before').textContent='До / После · '+(compare?'Шторка':showBefore?'Оригинал':'Результат');$('maskView').setAttribute('aria-pressed',String(showMask&&!compare&&!showBefore));$('identityView').setAttribute('aria-pressed',String(showIdentity&&!compare&&!showBefore));if(!after){if(!down)scheduleRender();return false}drawRetouchPreview();return true}
function paintChangeMap(before,after,preview,mask){
 const q={changed:0,weak:0,visible:0,active:0};for(let p=0;p<mask.length;p++){const i=p*4,d=Math.max(Math.abs(before[i]-after[i]),Math.abs(before[i+1]-after[i+1]),Math.abs(before[i+2]-after[i+2]));if(!d)continue;q.changed++;if(mask[p]>0)q.active++;if(d<=2)q.weak++;else q.visible++;const rgb=d<=2?[255,185,40]:[35,225,125];for(let k=0;k<3;k++)preview[i+k]=Math.round(preview[i+k]*.35+rgb[k]*.65)}return q;
}
$('changeMap').onclick=()=>{if(!original||down)return;showChangeMap=!showChangeMap;if(showChangeMap){showBefore=false;compare=false;showMask=false;showIdentity=false;$('intensityMap').checked=false;for(const id of ['compare','maskView','identityView'])$(id).setAttribute('aria-pressed','false');$('compareControls').hidden=true}renderViewOnly()};
function dab(x,y,r){for(let j=Math.max(0,Math.floor(y-r));j<Math.min(c.height,y+r);j++)for(let i=Math.max(0,Math.floor(x-r));i<Math.min(c.width,x+r);i++){let a=Math.max(0,1-Math.hypot(i-x,j-y)/r),p=j*c.width+i;if(!a||(!erase&&identitySource===original&&identityGuard&&identityGuard(i,j)))continue;let v=erase?Math.max(0,mask[p]-a):Math.max(mask[p],a);if(v!==mask[p]){if(!stroke.has(p))stroke.set(p,mask[p]);mask[p]=v}}}
function paint(e){if(!down||!original||panMode)return;const b=c.getBoundingClientRect(),x=(e.clientX-b.left)*c.width/b.width,y=(e.clientY-b.top)*c.height/b.height,r=Number($('radius').value);if($('mode').value==='clone'&&!cloneOffset){if(!cloneSource)return;cloneOffset={x:cloneSource.x-Math.round(x),y:cloneSource.y-Math.round(y)}}let from=last||{x,y},n=Math.max(1,Math.ceil(Math.hypot(x-from.x,y-from.y)/Math.max(1,r/3)));for(let i=1;i<=n;i++)dab(from.x+(x-from.x)*i/n,from.y+(y-from.y)*i/n,r);last={x,y};showBefore=false;if(deferStrokeRender(c.width,c.height)||['autoEnhance','wrinkle','frequency'].includes($('mode').value)){if(!strokeRenderDeferred){strokeRenderDeferred=true;cancelScheduledRender();$('status').textContent='Рисование маски · результат после окончания штриха'}if(showMask&&after)scheduleMaskPreview()}else scheduleRender()}
let strokeRenderDeferred=false,maskPreviewFrame=null;
function scheduleMaskPreview(){if(maskPreviewFrame!==null)return;maskPreviewFrame=requestAnimationFrame(()=>{maskPreviewFrame=null;if(down&&showMask&&after)renderViewOnly()})}
function deferStrokeRender(w,h){return w*h>=4000000}
function finish(){if(stroke&&stroke.size)queueAutosave();down=false;last=null;if(stroke&&stroke.size){history.push(stroke);if(history.length>15)history.shift()}stroke=null;if(strokeRenderDeferred){strokeRenderDeferred=false;scheduleRender()}}
c.onpointerdown=e=>{if(!original||down||panMode||compare||e.pointerType==='touch')return;down=true;stroke=new Map();c.setPointerCapture(e.pointerId);paint(e)};c.onpointermove=paint;c.onpointerup=c.onpointercancel=finish;$('undo').onclick=()=>{if(down||!mask)return;const h=history.pop();if(h){for(const [p,v] of h)mask[p]=v;render()}};$('erase').onclick=()=>{erase=!erase;$('erase').textContent=erase?'Ластик активен':'Ластик';$('erase').setAttribute('aria-pressed',String(erase))};$('maskView').onclick=()=>{if(!original||down)return;const wasVisible=showMask&&!compare&&!showBefore;showChangeMap=false;showMask=!wasVisible;compare=false;showBefore=false;$('compareControls').hidden=true;$('compare').setAttribute('aria-pressed','false');$('maskView').setAttribute('aria-pressed',String(showMask));renderViewOnly()};$('strength').oninput=scheduleRender;$('clear').onclick=()=>{if(mask){mask.fill(0);problemPreview=null;history=[];render()}};$('before').onclick=()=>{if(!original)return;finish();if(compare){compare=false;showBefore=true}else if(showBefore){compare=false;showBefore=false}else{compare=true;showBefore=false}$('compare').setAttribute('aria-pressed',String(compare));$('compareControls').hidden=!compare;renderViewOnly()};$('save').onclick=exportRetouched;
const zones={forehead:[[.50,.24,.31,.12]],glabella:[[.50,.39,.07,.07]],eyes:[[.30,.53,.13,.045],[.70,.53,.13,.045]],cheeks:[[.26,.65,.14,.12],[.74,.65,.14,.12]],folds:[[.35,.72,.045,.10],[.65,.72,.045,.10]],chin:[[.50,.88,.17,.055]]};
let autoZoneBusy=false,problemPreview=null;
const problemZoneNames={forehead:'Лоб',glabella:'Межбровье',eyes:'Под глазами',cheeks:'Щёки',folds:'Носогубные складки',chin:'Подбородок'};
function filterProblemCandidates(candidates,w,frame,areas,scoreAt){
 const report={eligible:candidates.size,detected:0,strong:0,faint:0,zones:{}};for(const area of areas)report.zones[area[5]]=0;
 for(const [p] of candidates){const score=scoreAt(p);if(!Number.isFinite(score)||score<.12){candidates.delete(p);continue}report.detected++;if(score>=.35)report.strong++;else report.faint++;const [u,v]=frameCoordinates(frame,p%w,Math.floor(p/w));let best=null,max=0;for(const [cx,cy,rx,ry,weight,zone] of areas){if(!(rx>0&&ry>0))continue;const q=1-Math.hypot((u-cx)/rx,(v-cy)/ry);if(q>max){best=zone;max=q}}if(best!==null)report.zones[best]++}
 return report;
}
function formatProblemReport(r){return 'Кандидаты морщин: '+r.detected+' из '+r.eligible+' безопасных пикселей (слабые: '+r.faint+', выраженные: '+r.strong+'). Добавлено/усилено в маске: '+(r.added??0)+' · в сохранённых слоях: '+(r.excluded??0)+'. '+Object.entries(r.zones).map(([z,n])=>(problemZoneNames[z]||z)+': '+n).join(' · ')+(r.detected?' · Голубой — найденные линии, красный — текущая маска.':' · Не подтверждены: контраст ниже порога или нет безопасных пикселей.');}
function prepareProblemBrush(){if(!['wrinkle','autoEnhance'].includes($('mode').value)||!mask.some(v=>v>0)){$('mode').value='wrinkle';$('adaptiveWrinkle').checked=true;$('naturalLock').checked=true;$('textureLock').checked=true}if(panMode)$('panMode').click();if(erase)$('erase').click();compare=false;showBefore=false;showChangeMap=false;showMask=true;pickClone=false;$('compareControls').hidden=true;$('compare').setAttribute('aria-pressed','false');$('maskView').setAttribute('aria-pressed','true');}
function compatibleProblemMode(){return !mask.some(v=>v>0)||['wrinkle','autoEnhance'].includes($('mode').value)}
$('foreheadRetouch').onclick=async()=>{if(!original||down||autoZoneBusy||projectLoading||$('autoEnhance').disabled||$('oneTouch').disabled)return;const source=original,btn=$('foreheadRetouch');if(btn.disabled)return;if(mask.some(v=>v>0)){$('problemStatus').textContent='Для отдельной ретуши лба сначала зафиксируйте или сбросьте текущую маску. Для усиления текущей маски используйте Глубину.';return}btn.disabled=true;$('autoEnhance').disabled=true;$('oneTouch').disabled=true;$('problemStatus').textContent='Распознавание открытой зоны лба…';try{problemPreview=null;const ok=await $('autoZone').onclick({foreheadOnly:true,excludeRetouched:true,deferRender:true});if(source!==original)return;if(!ok||identitySource!==source||!identityGuard){$('problemStatus').textContent=$('status').textContent;return}$('mode').value='autoEnhance';applyEnhancementPreset();showBefore=false;compare=true;showMask=false;showChangeMap=false;showIdentity=false;$('intensityMap').checked=false;$('compareControls').hidden=false;$('compare').setAttribute('aria-pressed','true');autoMaskSource=source;autoMaskSnapshot=mask.slice();if(await renderAutoEnhancement())$('problemStatus').textContent='Ретушь лба по отдельной маске. Другие зоны не добавлены. Нажмите Маска для проверки.'}finally{btn.disabled=false;$('autoEnhance').disabled=false;$('oneTouch').disabled=false}};
$('findProblems').onclick=async()=>{if(!original||down||autoZoneBusy||projectLoading||$('autoEnhance').disabled||$('oneTouch').disabled)return;if(!compatibleProblemMode()){$('problemStatus').textContent='Сохраните текущий слой перед поиском морщин.';return}const source=original,button=$('findProblems');button.disabled=true;$('problemStatus').textContent='Распознавание лица и поиск контрастных линий…';try{const ok=await $('autoZone').onclick({problemOnly:true,excludeRetouched:true,deferRender:true});if(source!==original)return;if(ok){prepareProblemBrush();render()}else if($('problemStatus').textContent.startsWith('Распознавание'))$('problemStatus').textContent=$('status').textContent;}finally{button.disabled=false}};
$('addProblem').onclick=async()=>{if(!original||down||autoZoneBusy||projectLoading||$('autoEnhance').disabled||$('oneTouch').disabled)return;if(!compatibleProblemMode()){$('problemStatus').textContent='Сохраните текущий слой перед добавлением морщин.';return}const source=original,button=$('addProblem');button.disabled=true;try{if(identitySource!==source||!identityGuard)await scanIdentity();if(original!==source||down||projectLoading)return;if(identitySource!==source||!identityGuard){$('problemStatus').textContent='Кисть не включена: защита черт не подтверждена.';return}prepareProblemBrush();render();$('problemStatus').textContent='Добавление вручную: проведите пальцем или мышью по морщине. Ластик исключает область, Отмена отменяет штрих. Защита черт активна.'}finally{button.disabled=false}};
$('autoZone').onclick=async(options)=>{
 if(!original||down||projectLoading||autoZoneBusy)return false;
 const source=original,selected=options?.foreheadOnly?['forehead']:options?.problemOnly?Object.keys(zones):Array.from(document.querySelectorAll('input[name=autoZone]:checked'),e=>e.value),weights=Object.fromEntries(selected.map(z=>[z,options?.problemOnly||options?.foreheadOnly?1:Number($('zone_'+z).value)/100]));
 if(!selected.length){$('status').textContent='Выберите хотя бы одну зону';return false}
 autoZoneBusy=true;$('autoZone').disabled=true;let input;
 try{
  input=document.createElement('canvas');input.width=source.width;input.height=source.height;input.getContext('2d').putImageData(source,0,0);
  const faces=await detectPortrait(input);if(source!==original||down||projectLoading)return false;
  if(typeof diagnosticEvent==='function')diagnosticEvent('face-detection',{faces:faces.length});if(faces.length!==1){$('status').textContent='Для авторетуши требуется одно распознанное лицо. Найдено: '+faces.length;return false}
  const points=faces[0].points,b=faces[0].boundingBox,frame=faceLocalFrame(points,c.width,c.height,b);
  const protectedPixel=makeProtection(points,c.width,c.height,b),areas=faceZoneAreas(points,c.width,c.height,frame,selected,weights);
  identitySource=source;identityMap=null;identityGuard=protectedPixel;enhanceFace={source,frame,areas,eyeAreas:faceZoneAreas(points,c.width,c.height,frame,['eyes'],{eyes:1})};$('identityStatus').textContent='Защита черт активна';
  const upperContour=[127,162,21,54,103,67,109,10,338,297,332,284,251,389,356].map(i=>[points[i].x*c.width,points[i].y*c.height]);
  const foreheadPolygon=[127,162,21,54,103,67,109,10,338,297,332,284,251,389,356,300,293,334,296,336,107,66,105,63,70].map(i=>[points[i].x*c.width,points[i].y*c.height]);
  const skinProfile=sampleSkinProfile(source.data,c.width,c.height,frame,protectedPixel);
  if(!skinProfile){if(typeof diagnosticEvent==='function')diagnosticEvent('mask-rejected',{reason:'skin-profile'});render({skipAutosave:true});$('status').textContent='Не удалось подтвердить оттенок кожи обеих щёк. Уточните область вручную.';return false}
  const candidates=buildZoneCandidates(source.data,c.width,c.height,options?.problemOnly?null:mask,frame,areas,protectedPixel,skinProfile,upperContour,foreheadPolygon);
  const problemReport=options?.problemOnly?filterProblemCandidates(candidates,c.width,frame,areas,p=>cachedWrinkleWeight(p)):null;if(problemReport)problemPreview=new Set(candidates.keys());
  const excluded=options?.excludeRetouched?excludeRetouchedCandidates(candidates,layers):0;if(typeof diagnosticEvent==='function'&&options?.excludeRetouched)diagnosticEvent('auto-overlap',{excluded,remaining:candidates.size});
  
   const changes=applyZoneCandidates(mask,candidates,c.width,c.height);if(problemReport){problemReport.excluded=excluded;problemReport.added=changes.size;$('problemStatus').textContent=formatProblemReport(problemReport);if(diagnosticActive)diagnosticEvent('problem-zones',problemReport)}if(typeof diagnosticEvent==='function')diagnosticEvent('mask-built',{changed:changes.size,zones:selected});if(!mask.some(v=>v>0)){$('status').textContent='Маска пуста: подходящие безопасные зоны не найдены';return false}
  if(changes.size){history.push(changes);if(history.length>15)history.shift()}
  showBefore=false;showChangeMap=false;showMask=true;$('maskView').setAttribute('aria-pressed','true');if(options?.deferRender){queueAutosave();$('status').textContent='Маска подготовлена · локальная ретушь'}else{render();$('status').textContent+=' · Проверьте приблизительную маску, уточните ластиком.'}return true;
 }catch(e){if(typeof diagnosticEvent==='function')diagnosticEvent('mask-error',{message:String(e.message||'error').slice(0,200)});if(source===original)$('status').textContent='Не удалось построить маску: '+(e.message||'неизвестная ошибка')+'. Повторите попытку.';return false}
 finally{autoZoneBusy=false;$('autoZone').disabled=false;if(input){input.width=0;input.height=0}}
};

let meshPromise;
function withModelTimeout(promise,ms){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Превышено время загрузки модели')),ms)})]).finally(()=>clearTimeout(timer))}
async function detectPortrait(input){
 let mesh;
 for(let attempt=0;attempt<2;attempt++){
 try{
 if(!meshPromise)meshPromise=(async()=>{const {FaceLandmarker,FilesetResolver}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/vision_bundle.mjs');const files=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm');return FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'},runningMode:'IMAGE',numFaces:2})})();
 const pending=meshPromise;try{mesh=await withModelTimeout(pending,20000)}catch(e){if(meshPromise===pending)meshPromise=null;throw e}break;
 }catch(e){if(attempt===1)throw new Error('Модель распознавания недоступна: '+(e.message||'ошибка загрузки'))}
 }
 return mesh.detect(input).faceLandmarks.map(points=>{const xs=points.map(p=>p.x*input.width),ys=points.map(p=>p.y*input.height),x=Math.min(...xs),y=Math.min(...ys);return {boundingBox:{x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y},points}})
}

function makeProtection(points,w,h,b){
 if(!validFaceGeometry(points,w,h,b))throw Error('Недостоверные координаты лица: автоматическая защита не подтверждена');
 const groups=[[33,133,159,145,160,144,158,153],[362,263,386,374,385,380,387,373],[70,63,105,66,107,55,65,52,53,46],[336,296,334,293,300,285,295,282,283,276],[61,291,0,17,13,14,78,308],[1,2,98,327,168,4]];
 const pad=Math.max(2,faceLocalFrame(points,w,h,b).width*.025);
 const contours=[[70,63,105,66,107,55,65,52,53,46],[336,296,334,293,300,276,283,282,295,285],[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],[362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398],[61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185]].map(ids=>ids.map(i=>[points[i].x*w,points[i].y*h]));
 if(contours.some(poly=>poly.some(p=>!p.every(Number.isFinite))))throw Error('Invalid landmarks');
 const boxes=groups.map(ids=>{const p=ids.map(i=>points[i]);return [Math.min(...p.map(v=>v.x*w))-pad,Math.min(...p.map(v=>v.y*h))-pad,Math.max(...p.map(v=>v.x*w))+pad,Math.max(...p.map(v=>v.y*h))+pad]});
 const oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109].map(i=>[points[i].x*w,points[i].y*h]);
 return (x,y)=>{if(contours.some(poly=>protectedContour(poly,x,y,pad)))return true;if(boxes.some(([l,t,r,d])=>x>=l&&x<=r&&y>=t&&y<=d))return true;let inside=false;for(let i=0,j=oval.length-1;i<oval.length;j=i++){const [a,b]=oval[i],[c,d]=oval[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;const dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));if(Math.hypot(x-a-t*dx,y-b-t*dy)<pad)return true}return !inside};
}

$('preset').onchange=()=>{const v=$('preset').value;if(v==='custom')return;$('strength').value=v;$('sv').value=v+'%';render()};$('strength').addEventListener('input',()=>{$('preset').value='custom'});$('allZones').onclick=()=>{const items=Array.from(document.querySelectorAll('input[name=autoZone]'));const next=!items.every(e=>e.checked);items.forEach(e=>e.checked=next)};

function retouchBufferNeeds(mode,adaptive,autoEyes,toneStrength){if(mode==='frequency')return {base:false,tone:toneStrength!==0};if(mode==='autoEnhance')return {base:!!autoEyes,tone:true};if(mode==='blemish')return {base:true,tone:true};if(mode==='circles')return {base:true,tone:false};if(['clone','heal','dodge','burn','shine'].includes(mode))return {base:false,tone:false};return {base:!(mode==='wrinkle'&&adaptive),tone:toneStrength!==0}}
function composeRetouch(original,active,mask,layers){
 if(!layers.some(layer=>layer.visible))return {covered:mask,composed:active};
 const covered=new Uint8Array(mask.length),composed=new Uint8ClampedArray(original);
 for(const layer of layers){if(!layer.visible)continue;for(let j=0;j<layer.indices.length;j++){const p=layer.indices[j],i=p*4;covered[p]=1;for(let k=0;k<3;k++)composed[i+k]+=layer.deltas[j*3+k]*(layer.opacity??1)}}
 for(let p=0;p<mask.length;p++){if(mask[p]>0){covered[p]=1;for(let k=0;k<3;k++)composed[p*4+k]+=active[p*4+k]-original[p*4+k]}}
 return {covered,composed};
}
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
$('mode').onchange=scheduleRender;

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

$('compare').onclick=()=>{if(!original)return;finish();compare=!compare;showBefore=false;$('compare').setAttribute('aria-pressed',String(compare));$('compareControls').hidden=!compare;renderViewOnly()};$('compareRange').oninput=scheduleCurtain;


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
 const label=document.createElement('label'),range=document.createElement('input'),out=document.createElement('output');range.type='range';range.min=0;range.max=100;range.value=Math.round((layer.opacity??1)*100);out.value=range.value+'%';label.append('Интенсивность ',out,range);range.oninput=()=>{layer.opacity=Number(range.value)/100;out.value=range.value+'%';scheduleRender()};row.append(name,controls,label);list.append(row);
 })
}
$('commitLayer').onclick=()=>{if(!original||down||!mask.some(v=>v>0))return;if(layers.length>=10){$('status').textContent='Лимит: 10 слоёв';return}const previous=layers;let draft;try{layers=[];render();draft=after}finally{layers=previous}if(!draft){render();return}const indices=[],deltas=[];for(let p=0;p<mask.length;p++){if(!mask[p])continue;const i=p*4;const d=[0,1,2].map(k=>draft.data[i+k]-original.data[i+k]);if(d.some(v=>v!==0)){indices.push(p);deltas.push(...d)}}if(!indices.length){render();return}layers.push({name:$('mode').selectedOptions[0].textContent,visible:true,opacity:1,indices:Uint32Array.from(indices),deltas:Int16Array.from(deltas)});mask.fill(0);history=[];cloneOffset=null;updateLayers();render()};

function projectDB(){return new Promise((resolve,reject)=>{let blocked=false;const req=indexedDB.open('unique-retouch-projects',1);req.onupgradeneeded=()=>req.result.createObjectStore('projects');req.onblocked=()=>{blocked=true;reject(Error('Хранилище занято другой вкладкой'))};req.onsuccess=()=>{if(blocked)req.result.close();else resolve(req.result)};req.onerror=()=>reject(req.error)})}
const projectFields=['mode','strength','texture','tone','radius','preset','frequencyScale','enhancementPreset','enhance_wrinkle','enhance_tone','enhance_shine','enhance_eyes','enhance_spots','enhance_redness','enhance_depth'];
const projectChecks=['frequencyWrinkles','adaptiveWrinkle','textureLock','naturalLock','autoCircles','autoBlemish','autoRedness','protectDetails','pigmentLock'];
function captureProjectSettings(){return Object.fromEntries([...projectFields.map(k=>[k,$(k).value]),...projectChecks.map(k=>[k,$(k).checked])])}
function restoreProjectSettings(settings){
 for(const k of projectFields){const v=settings?.[k],el=$(k);if(v==null)continue;if(el.tagName==='SELECT'&&!Array.from(el.options).some(o=>o.value===String(v)))continue;if(el.type==='range'&&(!Number.isFinite(Number(v))||v===''))continue;el.value=v;if(k.startsWith('enhance_'))el.previousElementSibling.textContent=el.value+'%'}
 for(const k of projectChecks)if(typeof settings?.[k]==='boolean')$(k).checked=settings[k];
}
function validateSavedProject(data){
 if(!data||data.version!==1||!validImageSize(data.w,data.h))throw Error('Повреждённый проект: размер');
 const n=data.w*data.h;
 if(!(data.original instanceof Uint8ClampedArray)||data.original.length!==n*4||!(data.mask instanceof Float32Array)||data.mask.length!==n)throw Error('Повреждённый проект: пиксели или маска');
 for(const v of data.mask)if(!Number.isFinite(v)||v<0||v>1)throw Error('Повреждённый проект: значения маски');
 const savedLayers=data.layers??[];
 if(!Array.isArray(savedLayers)||savedLayers.length>10)throw Error('Повреждённый проект: слои');
 for(const layer of savedLayers){
  if(!layer||typeof layer.name!=='string'||typeof layer.visible!=='boolean'||(layer.opacity!==undefined&&(!Number.isFinite(layer.opacity)||layer.opacity<0||layer.opacity>1))||!(layer.indices instanceof Uint32Array)||!(layer.deltas instanceof Int16Array)||layer.deltas.length!==layer.indices.length*3)throw Error('Повреждённый проект: слой');
  let previous=-1;for(const p of layer.indices){if(p>=n||p<=previous)throw Error('Повреждённый проект: координаты слоя');previous=p}
  for(const d of layer.deltas)if(d< -255||d>255)throw Error('Повреждённый проект: поправка цвета');
 }
 const source=data.cloneSource,offset=data.cloneOffset;
 if(source!=null&&(!Number.isInteger(source.x)||!Number.isInteger(source.y)||source.x<0||source.y<0||source.x>=data.w||source.y>=data.h))throw Error('Повреждённый проект: источник клонирования');
 if(offset!=null&&(!Number.isInteger(offset.x)||!Number.isInteger(offset.y)||Math.abs(offset.x)>=data.w||Math.abs(offset.y)>=data.h))throw Error('Повреждённый проект: сдвиг клонирования');
 return {image:new ImageData(data.original,data.w,data.h),mask:data.mask,layers:savedLayers,cloneSource:source??null,cloneOffset:offset??null,settings:data.settings};
}
function installProject(next,autosave=true){
 const prior=original;
 try{c.width=next.image.width;c.height=next.image.height;if(c.width!==next.image.width||c.height!==next.image.height)throw Error('Размер изображения не поддерживается')}
 catch(e){if(prior){c.width=prior.width;c.height=prior.height;render()}throw e}
 clearTimeout(autoTimer);finish();clearTimeout(autoTimer);original=next.image;mask=next.mask;layers=next.layers;cloneSource=next.cloneSource;cloneOffset=next.cloneOffset;after=null;resetImageCaches();
 history=[];stroke=null;last=null;pickClone=false;showBefore=false;compare=false;showMask=false;showChangeMap=false;showIdentity=false;erase=false;
 $('compareControls').hidden=true;for(const id of ['compare','maskView','identityView','erase','before'])$(id).setAttribute('aria-pressed','false');$('erase').textContent='Ластик';
 $('identityStatus').textContent='Защита черт: требуется распознавание';
 if(next.settings)restoreProjectSettings(next.settings);
 for(const [id,key,suffix] of [['sv','strength','%'],['tv','texture','%'],['tonev','tone','%'],['rv','radius',' px']])$(id).value=$(key).value+suffix;
 const previousSuspension=autosaveSuspended;autosaveSuspended=!autosave;try{updateLayers();render()}finally{autosaveSuspended=previousSuspension}
}
function writeProjectRecord(db,slot,data){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects');
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('Ошибка записи'));tx.onabort=()=>reject(tx.error||Error('Запись отменена'));
  const put=previous=>{try{if(previous!==undefined)store.put(previous,'previous');store.put(data,slot)}catch(e){try{tx.abort()}catch(_){}reject(e)}};
  if(slot==='latest'){const req=store.get('latest');req.onsuccess=()=>put(req.result)}else put(undefined);
 });
}
let saveQueue=Promise.resolve();
function saveProject(slot='latest',snapshotForUpdate=false){
 if(!original||down)return Promise.resolve(false);
 const source=original;
 const job=async()=>{if(original!==source)return false;if(down){$('projectStatus').textContent='Завершите движение кисти и повторите сохранение';return false}let db;try{
  const data={version:1,w:source.width,h:source.height,original:new Uint8ClampedArray(source.data),mask:new Float32Array(mask),layers:structuredClone(layers),cloneSource:cloneSource?{...cloneSource}:null,cloneOffset:cloneOffset?{...cloneOffset}:null,settings:captureProjectSettings()};
  db=await projectDB();await writeProjectRecord(db,slot,data);
  if(original===source)$('projectStatus').textContent=slot==='backup'?'Резервная копия сохранена':'Проект сохранён на устройстве';if(slot==='latest')recordSavedSession(source);return snapshotForUpdate?{source,mask:data.mask,layers:data.layers,settings:data.settings,cloneSource:data.cloneSource,cloneOffset:data.cloneOffset}:true;
 }catch(e){if(original===source)$('projectStatus').textContent='Ошибка сохранения: '+(e.message||'неизвестная ошибка')+' · предыдущая запись не заменена';return false}finally{db?.close()}};
 saveQueue=saveQueue.then(job,job);return saveQueue;
}
async function readRecoverableProject(read,slot){
 let failure=null;
 for(const key of slot==='latest'?['latest','previous','backup']:[slot]){
  const data=await read(key);if(!data)continue;
  try{return {next:validateSavedProject(data),slot:key}}catch(e){failure=e}
 }
 if(failure)throw failure;return null;
}
async function restoreProject(slot='latest'){
 if(down)return;if(original&&!confirm('Заменить текущий проект сохранённым?'))return;
 const epoch=++projectLoadEpoch;projectLoading=true;let db;
 try{await saveQueue;if(epoch!==projectLoadEpoch)return;db=await projectDB();
  const read=key=>new Promise((resolve,reject)=>{const req=db.transaction('projects','readonly').objectStore('projects').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  const recovered=await readRecoverableProject(read,slot);if(epoch!==projectLoadEpoch)return;if(!recovered){$('projectStatus').textContent='Нет сохранённого проекта';return}
  await saveQueue;if(epoch!==projectLoadEpoch)return;if(down)throw Error('Завершите движение кисти и повторите восстановление');
  installProject(recovered.next,false);void scanIdentity();$('projectStatus').textContent=recovered.slot===slot?'Проект восстановлен':'Восстановлена резервная версия ('+recovered.slot+'). Проверьте изменения перед сохранением.';

 }catch(e){if(epoch===projectLoadEpoch)$('projectStatus').textContent='Ошибка восстановления: '+(e.message||'неизвестная ошибка')}finally{db?.close();if(epoch===projectLoadEpoch)projectLoading=false}
}
$('projectSave').onclick=()=>saveProject();$('projectRestore').onclick=()=>restoreProject();

let autoTimer=null,autosaveSuspended=false;
function queueAutosave(){if(autosaveSuspended||!original||!$('autoSave')?.checked)return;const source=original;clearTimeout(autoTimer);autoTimer=setTimeout(()=>{if(original!==source)return;if(down){queueAutosave();return}saveProject()},1500)}
$('autoSave').onchange=()=>{try{localStorage.setItem('retouch-autosave-v1',String($('autoSave').checked))}catch(e){}clearTimeout(autoTimer);if($('autoSave').checked)queueAutosave();else $('projectStatus').textContent='Автосохранение отключено'};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&original&&$('autoSave').checked&&!down){clearTimeout(autoTimer);saveProject()}});

$('backupSave').onclick=()=>{if(original&&confirm('Записать текущий проект в резервную копию?'))saveProject('backup')};$('backupRestore').onclick=()=>restoreProject('backup');$('previousRestore').onclick=()=>restoreProject('previous');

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
  for(const k of [1,2,3,4,6,8]){
   const r=k*scale,center=ridge(x,y,dx,dy,r);
   let continuity=0;
   if(center>0){
    const tangent=Math.min(r,4*scale),left=ridge(x-dy*tangent,y+dx*tangent,dx,dy,r),right=ridge(x+dy*tangent,y-dx*tangent,dx,dy,r);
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
function wrinkleScore(d,w,h,x,y){return wrinkleConfidence(wrinkleContrast(d,w,h,x,y))}
function directionalWrinkleLift(score,depth=3+18*score){const s=adaptiveWrinkleWeight(score);const d=Number.isFinite(depth)?Math.max(0,depth):0;const linear=d*1.15;return Math.sqrt(s)*(linear<=16?linear:16+8*(-Math.expm1(-(linear-16)/8)))}
function autoEnhanceMaskWeight(value){const a=Math.max(0,Math.min(1,value));return a*(1+.5*a*(1-a))}
function retouchEdgeWeight(value){const a=Math.max(0,Math.min(1,value));if(a>=.25)return a;const t=a/.25;return a*t*(2-t)}

$('detectWrinkles').onclick=()=>{if(!original||down||!mask.some(v=>v>0))return;const old=new Map(),depths={none:0,fine:0,medium:0,deep:0};let count=0;for(let p=0;p<mask.length;p++){if(!mask[p])continue;const contrast=cachedWrinkleContrast(p),score=wrinkleConfidence(contrast);depths[wrinkleDepthBand(contrast)]++;const v=mask[p]*score;if(v!==mask[p]){old.set(p,mask[p]);mask[p]=v}if(v>0)count++}if(old.size){history.push(old);if(history.length>15)history.shift()}render();if(typeof diagnosticEvent==='function')diagnosticEvent('wrinkle-analysis',{candidates:count,depths});$('status').textContent+=' · кандидаты морщин: '+count+' · мелкие: '+depths.fine+' · средние: '+depths.medium+' · глубокие: '+depths.deep};

function runQualityRetry(okRender){if(okRender&&after&&typeof diagnosticActive!=='undefined'&&diagnosticActive){const measure=()=>({...measureWrinkleEffect(original.data,after.data,mask,c.width,c.height),texture:measureTextureEffect(original.data,after.data,mask,c.width,c.height)}),first=measure(),initial=Number($('strength').value),next=suggestQualityStrength(initial,first);if(next<initial){$('strength').value=next;$('sv').value=next+'%';const retryOk=render(),accepted=!!(retryOk&&after&&acceptQualityRetry(first,measure()));if(!accepted){$('strength').value=initial;$('sv').value=initial+'%';okRender=render()}diagnosticEvent('quality-retry',{initial,next,accepted,ok:!!okRender})}}return okRender}
function acceptQualityRetry(first,retry){if(![first?.sampled,retry?.sampled,first?.texture?.sampled,retry?.texture?.sampled].every(v=>Number.isInteger(v)&&v>=30))return false;const a=first.reduction,b=retry.reduction,t=first.texture?.retention,u=retry.texture?.retention;if(![a,b,t,u].every(Number.isFinite))return false;return b>=Math.max(0,a-5)&&u>=t&&((u-t>=5&&t<65)||(a<0&&b>=0))}
function suggestQualityStrength(strength,effect){const warnings=retouchQualityWarnings(effect);if(!Number.isFinite(strength)||strength<=0)return 0;const current=Math.min(60,Math.round(strength));if(warnings.includes('low-local-detail')||warnings.includes('wrinkle-contrast-increased'))return Math.max(0,Math.floor(current*.8));return current}
function retouchQualityWarnings(effect){const warnings=[];if(effect.sampled>=30&&Number.isFinite(effect.reduction)){if(effect.reduction<0)warnings.push('wrinkle-contrast-increased');else if(effect.reduction<5)warnings.push('low-wrinkle-reduction')}if(effect.texture?.sampled>=30&&Number.isFinite(effect.texture.retention)&&effect.texture.retention<65)warnings.push('low-local-detail');return warnings}
function sampledMaskIndices(mask,limit=2048){let count=0;for(let p=0;p<mask.length;p++)if(mask[p]>0)count++;const size=Math.min(count,limit),indices=[];if(!size)return indices;let rank=0,next=Math.floor(count/(2*size));for(let p=0;p<mask.length&&indices.length<size;p++){if(!(mask[p]>0))continue;if(rank===next){indices.push(p);next=Math.floor((indices.length+.5)*count/size)}rank++}return indices}
function measureTextureEffect(before,after,mask,w,h){let count=0,initial=0,final=0;const lum=(d,p)=>.299*d[p*4]+.587*d[p*4+1]+.114*d[p*4+2];for(const p of sampledMaskIndices(mask)){const x=p%w,y=Math.floor(p/w);if(!(mask[p]>0)||x<1||x>=w-1||y<1||y>=h-1)continue;const detail=d=>Math.abs(lum(d,p)-(lum(d,p-1)+lum(d,p+1)+lum(d,p-w)+lum(d,p+w))/4);initial+=detail(before);final+=detail(after);count++}return {sampled:count,retention:initial>0?Math.round(1000*final/initial)/10:null}}
function measureWrinkleEffect(before,after,mask,w,h,limit=2048){let count=0,improved=0,worsened=0,initial=0,final=0;for(const p of sampledMaskIndices(mask,limit)){if(!(mask[p]>0))continue;const x=p%w,y=Math.floor(p/w),a=wrinkleContrast(before,w,h,x,y);if(!(a>3))continue;const b=wrinkleContrast(after,w,h,x,y);count++;initial+=a;final+=b;if(a-b>.5)improved++;else if(b-a>.5)worsened++}return {sampled:count,improved,worsened,reduction:initial?Math.round(1000*(initial-final)/initial)/10:null}}
function wrinkleDepthBand(contrast){return !Number.isFinite(contrast)||contrast<=3?'none':contrast<9?'fine':contrast<18?'medium':'deep'}
function adaptiveAutoStrength(scores){let n=0,sum=0,deep=0,fine=0;for(const raw of scores){if(!Number.isFinite(raw)||raw<=0)continue;const v=Math.min(1,raw);n++;sum+=v;if(v>=.75)deep++;if(v<.25)fine++}if(!n)return 0;return Math.max(20,Math.min(60,Math.round(25+35*sum/n+5*deep/n-5*fine/n)))}
function recommendedStrength(scores){let sum=0,n=0;for(const v of scores){if(Number.isFinite(v)&&v>0){sum+=Math.min(1,v);n++}}return n?Math.round(25+35*sum/n):0}
$('smartStrength').onclick=()=>{if(!original||down)return;let sum=0,n=0;for(let p=0;p<mask.length;p++){if(mask[p]<=0)continue;const score=cachedWrinkleWeight(p);if(score>0){sum+=score;n++}}const strength=recommendedStrength(n?[sum/n]:[]);if(!strength){$('status').textContent='Выраженные линии в маске не обнаружены';return}$('mode').value='wrinkle';$('strength').value=strength;$('sv').value=strength+'%';render();$('status').textContent+=' · рекомендовано '+strength+'%'};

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

function syncSystemFull(){const active=Boolean(document.fullscreenElement);$('systemFull').setAttribute('aria-pressed',String(active));$('systemFull').textContent=active?'Выйти из экрана':'На весь экран'}
$('systemFull').onclick=async()=>{if(document.fullscreenElement){try{await document.exitFullscreen()}catch(e){$('status').textContent='Не удалось выйти из полноэкранного режима'}return}if(document.body.classList.contains('focusPhoto')&&!document.fullscreenEnabled){setPhotoFocus(false);return}setPhotoFocus(true);try{if(document.fullscreenEnabled&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else $('status').textContent='Расширенный режим: полноэкранный режим недоступен'}catch(e){$('status').textContent='Расширенный режим: браузер отклонил полноэкранный режим'}syncSystemFull()};document.addEventListener('fullscreenchange',syncSystemFull);syncSystemFull();


async function scanIdentity(){if(!original||down)return;const source=original;let input;$('identityStatus').textContent='Распознавание черт…';try{input=document.createElement('canvas');input.width=source.width;input.height=source.height;input.getContext('2d').putImageData(source,0,0);const faces=await detectPortrait(input);if(source!==original)return;if(faces.length!==1||faces[0].points?.length<468)throw Error('face');identityGuard=makeProtection(faces[0].points,source.width,source.height,faces[0].boundingBox);identitySource=source;identityMap=null;$('identityStatus').textContent='Защита черт активна';render({skipAutosave:true})}catch(e){if(source===original)$('identityStatus').textContent='Не удалось включить защиту черт: '+(e.message||'лицо не найдено')+'; доступна только защита маски'}finally{if(input){input.width=0;input.height=0}}}
$('identityScan').onclick=scanIdentity;

$('identityView').onclick=()=>{if(!original||down)return;const wasVisible=showIdentity&&!compare&&!showBefore;showChangeMap=false;showIdentity=!wasVisible;compare=false;showBefore=false;$('compareControls').hidden=true;$('compare').setAttribute('aria-pressed','false');$('identityView').setAttribute('aria-pressed',String(showIdentity));renderViewOnly()};

function adaptiveWrinkleWeight(score){return Math.max(0,Math.min(1,Number.isFinite(score)?score:0))}
$('adaptiveWrinkle').onchange=render;

let wrinkleCacheSource=null,wrinkleCache=null;
function cachedWrinkleContrast(p){
 if(wrinkleCacheSource!==original){wrinkleCacheSource=original;wrinkleCache=new Map()}
 const size=4096,page=Math.floor(p/size),offset=p%size;
 let values=wrinkleCache.get(page);
 if(!values){values=new Float32Array(Math.min(size,original.width*original.height-page*size));values.fill(-1);wrinkleCache.set(page,values)}
 if(values[offset]<0)values[offset]=wrinkleContrast(original.data,original.width,original.height,p%original.width,Math.floor(p/original.width));
 return values[offset];
}
function cachedWrinkleWeight(p){return wrinkleConfidence(cachedWrinkleContrast(p))}

function textureRetention(d,w,h,p){const x=p%w,y=Math.floor(p/w),lum=(a,b)=>{const i=(Math.max(0,Math.min(h-1,b))*w+Math.max(0,Math.min(w-1,a)))*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),horizontal=Math.abs(lum(x-1,y)+lum(x+1,y)-2*center),vertical=Math.abs(lum(x,y-1)+lum(x,y+1)-2*center),diagonalA=Math.abs(lum(x-1,y-1)+lum(x+1,y+1)-2*center),diagonalB=Math.abs(lum(x-1,y+1)+lum(x+1,y-1)-2*center);return 1-.65*Math.min(1,Math.min(horizontal,vertical,diagonalA,diagonalB)/24)}
$('textureLock').onchange=scheduleRender;

function naturalBounds(d,w,h,p){const x=p%w,y=Math.floor(p/w),lum=(a,b)=>{const i=(Math.max(0,Math.min(h-1,b))*w+Math.max(0,Math.min(w-1,a)))*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y);let high=center,low=center;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const v=lum(x+i,y+j);high=Math.max(high,v);low=Math.min(low,v)}const scale=Math.max(1,Math.min(4,Math.round(Math.min(w,h)/600)));for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]])for(const k of [1,2,3,4,6,8]){const r=k*scale;if(x-Math.abs(dx*r)<0||x+Math.abs(dx*r)>=w||y-Math.abs(dy*r)<0||y+Math.abs(dy*r)>=h)continue;high=Math.max(high,Math.min(lum(x-dx*r,y-dy*r),lum(x+dx*r,y+dy*r)))}return [-Math.min(12,(center-low)*.65),Math.min(18,(high-center)*.65)]}
function naturalLimit(raw,d,w,h,p){const bounds=original&&d===original.data&&w===original.width&&h===original.height?cachedSkinMetric('natural',p,naturalBounds):naturalBounds(d,w,h,p);return Math.max(bounds[0],Math.min(raw,bounds[1]))}
$('naturalLock').onchange=scheduleRender;

function auditComposite(a,b,covered,w,h,guard){
 if(!a||!b||!covered||a.length!==b.length||a.length!==w*h*4||covered.length!==w*h)return {ok:false,changed:0,outside:0,protectedDiff:0,alphaChanged:0};
 let changed=0,outside=0,protectedDiff=0,alphaChanged=0;
 for(let p=0;p<covered.length;p++){
  const i=p*4,rgb=a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2],alpha=a[i+3]!==b[i+3];
  if(alpha)alphaChanged++;if(rgb)changed++;if(!rgb&&!alpha)continue;
  if(!(covered[p]>0))outside++;if(covered[p]>0&&guard&&guard(p%w,Math.floor(p/w)))protectedDiff++;
 }
 return {ok:!outside&&!protectedDiff&&!alphaChanged,changed,outside,protectedDiff,alphaChanged};
}
function equalPixels(a,b){if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true}
async function prepareExportFrame(){
 const job=pixelJob;
 if(job&&pixelJobCurrent(job,interactivePixelConfig())){
  if(!await job.promise||down||!pixelJobCurrent(job,interactivePixelConfig())||!after)return false;
  return true;
 }
 return render()===true&&!!after;
}
async function exportRetouched(){
 const button=$('save');if(!original||down||button.disabled)return;
 const source=original;button.disabled=true;let canvas;
 try{
  if(!await prepareExportFrame()||original!==source||down){if(original===source)$('status').textContent='Экспорт остановлен: результат изменился или не готов';return}
  const result=after;
  canvas=document.createElement('canvas');canvas.width=result.width;canvas.height=result.height;
  const context=canvas.getContext('2d',{willReadFrequently:true});context.putImageData(result,0,0);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG не создан')),'image/png'));
  const bitmap=await createImageBitmap(blob);
  try{
   if(bitmap.width!==result.width||bitmap.height!==result.height)throw Error('Размер PNG изменился');
   context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0);
   if(!equalPixels(result.data,context.getImageData(0,0,canvas.width,canvas.height).data))throw Error('Декодированные пиксели PNG отличаются от проверенного результата');
  }finally{bitmap.close()}
  if(original!==source)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='retouched.png';
  try{a.click()}finally{const url=a.href;setTimeout(()=>URL.revokeObjectURL(url),1000)}
  if(after===result)$('status').textContent+=' · PNG проверен';
 }catch(e){if(original===source)$('status').textContent='Экспорт остановлен: '+(e.message||'неизвестная ошибка')}
 finally{if(canvas){canvas.width=0;canvas.height=0}button.disabled=false}
}

function maskedImpact(a,b,mask){
 let masked=0,changed=0,sum=0,max=0;
 for(let p=0;p<mask.length;p++){if(!(mask[p]>0))continue;masked++;const i=p*4;const d=(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3;if(d>0)changed++;sum+=d;max=Math.max(max,d)}
 return {masked,changed,meanRGB:masked?sum/masked:0,meanChangedRGB:changed?sum/changed:0,maxRGB:max,weak:masked>0&&sum/masked<1};
}
function qualityWarnings(q){
 const warnings=[];
 if(q.alphaChanged)warnings.push('Изменена прозрачность');
 if(q.newClip)warnings.push('Появились предельные значения RGB');
 if(q.detailSamples>=16&&q.detailRatio!==null){
  if(q.detailRatio<40)warnings.push('Сильное снижение локального контраста');
  if(q.detailRatio>160)warnings.push('Сильное усиление локального контраста');
 }
 return warnings;
}
function qualityMetrics(a,b,w=0,h=0){
 let changed=0,sum=0,max=0,colorChanged=0,newClip=0,alphaChanged=0,detailBefore=0,detailAfter=0,detailSamples=0;
 const validSize=w*h*4===a.length&&w>2&&h>2;
 const lum=(d,i)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
 for(let i=0;i<a.length;i+=4){
  if(a[i+3]!==b[i+3])alphaChanged++;
  if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2])continue;
  changed++;const dr=b[i]-a[i],dg=b[i+1]-a[i+1],db=b[i+2]-a[i+2],delta=Math.abs(.299*dr+.587*dg+.114*db);sum+=delta;max=Math.max(max,delta);
  if(dr!==dg||db!==dg)colorChanged++;
  if([0,1,2].some(k=>(b[i+k]===0||b[i+k]===255)&&a[i+k]!==b[i+k]))newClip++;
  if(validSize){const p=i/4,x=p%w,y=Math.floor(p/w);if(x>0&&x<w-1&&y>0&&y<h-1&&a[i+3]===255&&b[i+3]===255){
   const q=[i-4,i+4,i-4*w,i+4*w];if(q.every(j=>a[j+3]===255&&b[j+3]===255)){
    const before=Math.abs(4*lum(a,i)-q.reduce((s,j)=>s+lum(a,j),0));
    if(before>=1){detailBefore+=before;detailAfter+=Math.abs(4*lum(b,i)-q.reduce((s,j)=>s+lum(b,j),0));detailSamples++}
   }
  }}
 }
 return {changed,mean:changed?sum/changed:0,max,percent:a.length?400*changed/a.length:0,colorChanged,newClip,alphaChanged,detailRatio:detailSamples?100*detailAfter/detailBefore:null,detailSamples};
}
function updateQuality(){if(!original||!after){$('qualityResult').textContent='Нет результата';$('qualityWarnings').textContent='';return}const q=qualityMetrics(original.data,after.data,original.width,original.height),impact=maskedImpact(original.data,after.data,mask);$('qualityResult').textContent='Средняя ΔRGB в маске: '+impact.meanRGB.toFixed(2)+' · Максимальная ΔRGB: '+impact.maxRGB.toFixed(2)+' · '+(impact.weak?'Слабое воздействие · ':'')+'Изменено: '+q.percent.toFixed(2)+'% · Средняя ΔY: '+q.mean.toFixed(2)+' · Максимальная ΔY: '+q.max.toFixed(2)+' (0–255) · Изменённые разности RGB: '+q.colorChanged+' px · Новые предельные значения RGB: '+q.newClip+' px · Изменения альфа: '+q.alphaChanged+' px · Относительный локальный контраст изменённых пикселей: '+(q.detailRatio===null?'нет данных':q.detailRatio.toFixed(1)+'% ('+q.detailSamples+' проб)');const warnings=qualityWarnings(q);$('qualityWarnings').textContent=warnings.length?'Требует визуальной проверки: '+warnings.join('; '):'Автоматические пороги не превышены. Это не оценка естественности лица.'};

$('qualityPanel').addEventListener('toggle',()=>{if($('qualityPanel').open)updateQuality()});

function preserveMaskForAuto(action){if(!mask.some(v=>v>0))return true;if(layers.length>=10){$('status').textContent='Авторетушь остановлена: достигнут лимит слоёв';if(typeof diagnosticEvent==='function')diagnosticEvent('auto-blocked',{action,reason:'layer-limit'});return false}const before=layers.length;$('commitLayer').onclick();const ok=layers.length===before+1&&!mask.some(v=>v>0);if(typeof diagnosticEvent==='function')diagnosticEvent(ok?'auto-mask-preserved':'auto-blocked',{action,reason:ok?'saved-layer':'mask-not-saved'});if(!ok)$('status').textContent='Авторетушь остановлена: текущая маска не сохранена. Изменения не сброшены.';return ok}
$('oneTouch').onclick=async()=>{if(!original||down)return;const source=original,button=$('oneTouch');if(mask.some(v=>v>0)&&!preserveMaskForAuto('oneTouch'))return;if(erase)$('erase').click();button.disabled=true;try{const ok=await $('autoZone').onclick({excludeRetouched:true});if(!ok||source!==original||down||identitySource!==source||!identityGuard)return;if(!mask.some(v=>v>0)){$('status').textContent='Подходящие зоны не найдены';return}const scores=[];for(const p of sampledMaskIndices(mask)){const v=cachedWrinkleWeight(p);if(v>0)scores.push(v)}const n=scores.length,strength=adaptiveAutoStrength(scores);$('mode').value='wrinkle';$('strength').value=Math.min(60,strength);$('sv').value=$('strength').value+'%';$('tone').value=0;$('tonev').value='0%';for(const id of ['adaptiveWrinkle','textureLock','naturalLock'])$(id).checked=true;showMask=false;showIdentity=false;showBefore=false;compare=false;for(const id of ['maskView','identityView','compare'])$(id).setAttribute('aria-pressed','false');$('compareControls').hidden=true;let okRender=render();okRender=runQualityRetry(okRender);if(typeof diagnosticEvent==='function')diagnosticEvent('auto-result',{action:'oneTouch',ok:!!okRender,strength:Number($('strength').value),sampledWrinklePixels:n});if(okRender&&after&&typeof diagnosticActive!=='undefined'&&diagnosticActive){const effect={...measureWrinkleEffect(original.data,after.data,mask,c.width,c.height),texture:measureTextureEffect(original.data,after.data,mask,c.width,c.height)},warnings=retouchQualityWarnings(effect);const currentStrength=Number($('strength').value),suggestedStrength=suggestQualityStrength(currentStrength,effect);diagnosticEvent('wrinkle-effect',{...effect,warnings,currentStrength,suggestedStrength});if(suggestedStrength<currentStrength)$('status').textContent+=' · Рекомендуемая интенсивность: '+suggestedStrength+'%';if(warnings.length)$('status').textContent+=' · Проверьте естественность результата: '+warnings.map(v=>({'wrinkle-contrast-increased':'контраст морщин вырос','low-wrinkle-reduction':'слабое сглаживание','low-local-detail':'снижение локальной детализации'})[v]).join(', ')}if(okRender)$('status').textContent+=strength?' · Автокоррекция завершена':' · Выраженные морщины не найдены'}finally{button.disabled=false}};

function parseRetouchCommand(value){let t=value.toLowerCase().replace(/ё/g,'е').trim();t=t.replace(/[,.;]?\s*(?:а\s+)?(?:все\s+)?остальное\s+не\s+(?:трогать|менять|обрабатывать)[.!]?\s*$/,'');if(!/морщин|складк/.test(t)||/не\s+(трог|меня|обрабаты|убира|сглаж)|кроме|без\s+ретуш|исключ|не\s+надо|не\s+нужно/.test(t))return null;const zones=[];for(const [id,re] of [['forehead',/лоб|лбу|лба/],['glabella',/межбров|между\s+бров/],['eyes',/под\s+глаз/],['cheeks',/щек/],['folds',/носогуб/],['chin',/подбород/]])if(re.test(t))zones.push(id);if(!zones.length)return null;return {zones,strength:/слегка|легк|немного|деликат/.test(t)?25:/сильн|глубок/.test(t)?45:35}}
$('textApply').onclick=async()=>{if(!original||down||$('oneTouch').disabled)return;const cmd=parseRetouchCommand($('textCommand').value);if(!cmd){$('textStatus').textContent='Укажите морщины и конкретную зону без исключений';return}if(mask.some(v=>v>0)||layers.length){$('textStatus').textContent='Требуется чистый проект';return}const source=original;document.querySelectorAll('input[name=autoZone]').forEach(e=>e.checked=cmd.zones.includes(e.value));$('textStatus').textContent='Обработка…';await $('oneTouch').onclick();if(source!==original)return;if(identitySource===source&&mask.some(v=>v>0)){ $('strength').value=Math.min(Number($('strength').value),cmd.strength);$('sv').value=$('strength').value+'%';render();$('textStatus').textContent='Команда применена: '+$('strength').value+'%'}else $('textStatus').textContent='Обработка не выполнена'};

let voiceRecognition=null;
$('voiceInput').onclick=()=>{const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Speech){$('voiceStatus').textContent='Голосовой ввод недоступен в этом браузере';return}if(voiceRecognition){voiceRecognition.abort();return}const recognition=new Speech();voiceRecognition=recognition;recognition.lang='ru-RU';recognition.continuous=false;recognition.interimResults=false;recognition.onstart=()=>{$('voiceInput').textContent='Остановить запись';$('voiceStatus').textContent='Слушаю…'};recognition.onresult=e=>{const transcript=e.results[0]?.[0]?.transcript;if(transcript){$('textCommand').value=transcript;updateCommandPreview();$('voiceStatus').textContent='Проверьте текст перед выполнением'}};recognition.onerror=e=>{$('voiceStatus').textContent='Ошибка голосового ввода: '+e.error};recognition.onend=()=>{if(voiceRecognition===recognition)voiceRecognition=null;$('voiceInput').textContent='Голосовая команда'};try{recognition.start()}catch(e){voiceRecognition=null;$('voiceStatus').textContent='Не удалось запустить микрофон'}};

function commandPreview(value){const cmd=parseRetouchCommand(value);if(!cmd)return null;const names={forehead:'Лоб',glabella:'Межбровье',eyes:'Под глазами',cheeks:'Щёки',folds:'Носогубные складки',chin:'Подбородок'};return {zones:cmd.zones.map(z=>names[z]),strength:cmd.strength}}
function updateCommandPreview(){const value=$('textCommand').value,q=commandPreview(value);$('textPreview').textContent=q?'Зоны: '+q.zones.join(', ')+' · максимум '+q.strength+'% · защита черт обязательна':value.trim()?'Команда не распознана или содержит неподдерживаемое ограничение':'Введите команду';$('textApply').disabled=!q}
$('textCommand').addEventListener('input',updateCommandPreview);updateCommandPreview();

function zoneMaskWeight(t,weight){return Math.max(0,Math.min(1,t*2))*Math.max(0,Math.min(1,weight))}

function intensityColor(v){v=Math.max(0,Math.min(1,v));return [Math.round(255*Math.min(1,v*2)),Math.round(255*Math.min(1,2-2*v)),Math.round(255*Math.max(0,1-v*2))]}
$('intensityMap').onchange=()=>{showChangeMap=false;renderViewOnly()};

function wrinkleComponents(scores,w,h,minSize=4){const seen=new Uint8Array(scores.length),groups=[];for(let p=0;p<scores.length;p++){if(seen[p]||scores[p]<.35)continue;const q=[p];seen[p]=1;let minX=w,minY=h,maxX=0,maxY=0;for(let j=0;j<q.length;j++){const v=q[j],x=v%w,y=Math.floor(v/w);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const a=x+dx,b=y+dy;if(a<0||a>=w||b<0||b>=h)continue;const k=b*w+a;if(!seen[k]&&scores[k]>=.35){seen[k]=1;q.push(k)}}}if(q.length>=minSize)groups.push({indices:Uint32Array.from(q),minX,minY,maxX,maxY})}return groups}
$('wrinkleObjects').onclick=()=>{if(!original||down||!mask.some(v=>v>0))return;const scores=new Float32Array(mask.length);for(let p=0;p<mask.length;p++)if(mask[p]>0&&!(identitySource===original&&identityGuard&&identityGuard(p%c.width,Math.floor(p/c.width))))scores[p]=cachedWrinkleWeight(p);const groups=wrinkleComponents(scores,c.width,c.height);$('wrinkleObjectsStatus').textContent='Кандидаты отдельных линий: '+groups.length+' · пикселей: '+groups.reduce((n,g)=>n+g.indices.length,0)};

function enhancementDelta(tone,score,depth,texture,peak,d,w,h,p,weights){const factor=score>=.12&&Number.isFinite(weights.depth)?Math.max(1,Math.min(1.8,weights.depth)):1;const wrinkle=directionalWrinkleLift(score,depth)*(.4+.6*texture)*weights.wrinkle*(1+.25*adaptiveWrinkleWeight(score))*factor,even=tone*.45*weights.tone,shine=-Math.max(0,peak-205)*.08*weights.shine;const combined=wrinkle+even+shine;return naturalLimit(factor>1&&wrinkle>0?Math.max(wrinkle*.65,combined):combined,d,w,h,p)}
$('autoEnhance').onclick=async()=>{if(!original||down||$('oneTouch').disabled||$('autoEnhance').disabled)return;if(mask.some(v=>v>0)){if($('mode').value==='autoEnhance'&&identitySource===original&&identityGuard){showMask=false;showChangeMap=false;showIdentity=false;showBefore=false;$('intensityMap').checked=false;compare=true;$('compareControls').hidden=false;$('compare').setAttribute('aria-pressed','true');$('autoEnhance').disabled=true;try{if(await renderAutoEnhancement())$('status').textContent+=' · Пересчитано по текущей маске';if(typeof diagnosticActive!=='undefined'&&diagnosticActive)diagnosticEvent('auto-mask-reused',{masked:mask.reduce((n,v)=>n+(v>0?1:0),0)})}finally{$('autoEnhance').disabled=false}return}if(!preserveMaskForAuto('autoEnhance'))return}if(erase)$('erase').click();const source=original,btn=$('autoEnhance'),checks=[...document.querySelectorAll('input[name=autoZone]')],old=checks.map(e=>e.checked),weights=checks.map(e=>$('zone_'+e.value)),values=weights.map(e=>e.value);btn.disabled=true;try{checks.forEach(e=>e.checked=true);weights.forEach(e=>e.value=100);const ok=await $('autoZone').onclick({deferRender:true,excludeRetouched:true});if(!ok||source!==original||identitySource!==source||!identityGuard||!mask.some(v=>v>0))return;$('mode').value='autoEnhance';applyEnhancementPreset();showMask=false;showChangeMap=false;showIdentity=false;showBefore=false;$('intensityMap').checked=false;compare=true;$('compareRange').value=50;$('compareControls').hidden=false;for(const id of ['maskView','identityView'])$(id).setAttribute('aria-pressed','false');$('compare').setAttribute('aria-pressed','true');autoMaskSource=original;autoMaskSnapshot=mask.slice();if(await renderAutoEnhancement())$('status').textContent+=' · Автоулучшение завершено'}finally{checks.forEach((e,i)=>e.checked=old[i]);weights.forEach((e,i)=>e.value=values[i]);btn.disabled=false}};
function curtainPercent(x,left,width){return Math.max(0,Math.min(100,100*(x-left)/Math.max(1,width)))}
function drawCurtain(){const x=c.width*Number($('compareRange').value)/100,b=c.getBoundingClientRect(),scale=c.width/Math.max(1,b.width),y=c.height/2;ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2*scale;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,c.height);ctx.stroke();ctx.fillStyle='#c5a36a';ctx.beginPath();ctx.arc(x,y,15*scale,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#171717';ctx.beginPath();ctx.moveTo(x-7*scale,y);ctx.lineTo(x+7*scale,y);ctx.stroke();ctx.restore()}
let curtainPointer=null;
for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>{if(type==='pointerdown'){if(!compare||e.target!==c||!original)return;curtainPointer=e.pointerId;c.setPointerCapture(e.pointerId)}else if(curtainPointer!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();if(type==='pointerup'||type==='pointercancel'){curtainPointer=null;return}const b=c.getBoundingClientRect();$('compareRange').value=curtainPercent(e.clientX,b.left,b.width);scheduleCurtain()},true);

let enhanceFace=null;
function underEyeWeight(x,y,areas=zones.eyes){let best=0;for(const [cx,cy,rx,ry] of areas)best=Math.max(best,1-Math.hypot((x-cx)/rx,(y-cy)/ry));return best}
$('autoCircles').onchange=scheduleRender;

function spotCorrection(d,w,h,p){const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(5,Math.round(Math.min(w,h)/400)));if(x<r||y<r||x>=w-r||y>=h-r)return 0;const lum=(a,b)=>{const i=(b*w+a)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),ring=[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]].map(([a,b])=>lum(x+a,y+b));const mean=ring.reduce((a,b)=>a+b,0)/8,delta=mean-center;if(Math.max(...ring)-Math.min(...ring)>12||Math.abs(delta)<8||Math.abs(delta)>45)return 0;return Math.max(-8,Math.min(8,delta*.35))}
$('autoBlemish').onchange=scheduleRender;

function rednessCorrection(d,w,h,p){const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(8,Math.round(Math.min(w,h)/300)));if(x<r||y<r||x>=w-r||y>=h-r)return 0;const chroma=(a,b)=>{const i=(b*w+a)*4;return d[i]-d[i+1]};const ring=[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]].map(([a,b])=>chroma(x+a,y+b));if(Math.max(...ring)-Math.min(...ring)>15)return 0;const excess=chroma(x,y)-ring.reduce((a,b)=>a+b,0)/8;return Math.max(0,Math.min(8,(excess-5)*.4))}
$('autoRedness').onchange=scheduleRender;

function darkDetail(d,w,h,p){const x=p%w,y=Math.floor(p/w),r=Math.max(2,Math.min(5,Math.round(Math.min(w,h)/400)));if(x<r||y<r||x>=w-r||y>=h-r)return false;const lum=(a,b)=>{const i=(b*w+a)*4;return .299*d[i]+.587*d[i+1]+.114*d[i+2]};const center=lum(x,y),ring=[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]].map(([a,b])=>lum(x+a,y+b));return Math.min(...ring)-center>=14&&Math.max(...ring)-Math.min(...ring)<=18}
$('protectDetails').onchange=scheduleRender;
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
$('pigmentLock').onchange=scheduleRender;

function refreshCurtain(){if(!compare||!original||!after)return;const split=Math.max(0,Math.min(c.width,Math.round(c.width*Number($('compareRange').value)/100)));if(split>0)ctx.putImageData(original,0,0,0,0,split,c.height);if(split<c.width)ctx.putImageData(after,0,0,split,0,c.width-split,c.height);drawCurtain()}
const runEnhancement=$('autoEnhance').onclick;$('autoEnhance').onclick=async()=>{if($('autoEnhance').disabled)return;const progress=$('autoProgress');if(!original){progress.textContent='Сначала откройте фотографию';return}progress.textContent='Распознавание лица и подготовка ретуши…';await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));try{await runEnhancement();progress.textContent=$('status').textContent||'Обработка не завершена'}catch(e){progress.textContent='Ошибка автоулучшения: '+(e.message||'неизвестная ошибка')}};

let autoMaskSource=null,autoMaskSnapshot=null;
function sameAutoMask(a,b){if(!a||!b||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true}

function enhancementPreset(value){return ({light:35,natural:65,strong:85})[value]??65}
function applyEnhancementPreset(){const strength=enhancementPreset($('enhancementPreset').value);$('strength').value=strength;$('sv').value=strength+'%';syncQuickControls()}
$('enhancementPreset').onchange=()=>{if(original&&$('mode').value==='autoEnhance'&&autoMaskSource===original&&sameAutoMask(mask,autoMaskSnapshot)){applyEnhancementPreset();render()}};

function normalizedEnhanceWeight(value){const n=Number(value);return Number.isFinite(n)?Math.max(0,Math.min(1,n/100)):1}
function enhanceWeight(key){return key==='depth'?Math.max(1,Math.min(1.8,Number($('enhance_depth')?.value)/100||1)):normalizedEnhanceWeight($('enhance_'+key).value)}
for(const key of ['wrinkle','tone','shine','eyes','spots','redness','depth'])$('enhance_'+key).onchange=scheduleRender;

const enhancementSettingsKey='unique-retouch-enhancement-v1';
const enhancementRanges=['enhance_wrinkle','enhance_tone','enhance_shine','enhance_eyes','enhance_spots','enhance_redness','enhance_depth'];
const enhancementChecks=['autoCircles','autoBlemish','autoRedness','protectDetails','adaptiveWrinkle','textureLock','naturalLock','pigmentLock'];
function validEnhancementSettings(data){const out={};if(!data||typeof data!=='object')return out;if(['light','natural','strong'].includes(data.enhancementPreset))out.enhancementPreset=data.enhancementPreset;for(const id of enhancementRanges){const v=data[id];if(typeof v==='number'&&Number.isFinite(v))out[id]=Math.round(id==='enhance_depth'?Math.max(100,Math.min(180,v)):Math.max(0,Math.min(100,v)))}for(const id of enhancementChecks)if(typeof data[id]==='boolean')out[id]=data[id];return out}
function saveEnhancementSettings(){try{const data={enhancementPreset:$('enhancementPreset').value};for(const id of enhancementRanges)data[id]=Number($(id).value);for(const id of enhancementChecks)data[id]=$(id).checked;localStorage.setItem(enhancementSettingsKey,JSON.stringify(data));$('enhancementSettingsStatus').textContent='Настройки сохранены на устройстве'}catch(e){$('enhancementSettingsStatus').textContent='Не удалось сохранить настройки'}}
function restoreEnhancementSettings(){try{const data=validEnhancementSettings(JSON.parse(localStorage.getItem(enhancementSettingsKey)||'null'));for(const [id,value] of Object.entries(data)){const el=$(id);if(typeof value==='boolean')el.checked=value;else{el.value=value;if(enhancementRanges.includes(id))el.previousElementSibling.textContent=value+'%'}}}catch(e){$('enhancementSettingsStatus').textContent='Сохранённые настройки недоступны'}}
restoreEnhancementSettings();
for(const id of ['enhancementPreset',...enhancementRanges,...enhancementChecks])$(id).addEventListener('change',saveEnhancementSettings);
$('resetEnhancementSettings').onclick=()=>{$('enhancementPreset').value='natural';for(const id of enhancementRanges){$(id).value=id==='enhance_depth'?160:100;$(id).previousElementSibling.textContent=$(id).value+'%'}for(const id of enhancementChecks)$(id).checked=true;saveEnhancementSettings();if(original&&$('mode').value==='autoEnhance'){applyEnhancementPreset();render()}};

let skinMetricSource=null,skinMetricCache=new Map();
function cachedSkinMetric(key,p,calculate){if(skinMetricSource!==original){skinMetricSource=original;skinMetricCache.clear()}let cache=skinMetricCache.get(key);if(!cache){cache=new Map();skinMetricCache.set(key,cache)}if(cache.has(p))return cache.get(p);const value=calculate(original.data,original.width,original.height,p);storeBoundedMetric(cache,p,value,skinMetricLimit());return value}

let renderStats=[],renderStatsSource=null;
function summarizeRenderTimes(values){if(!values.length)return {last:0,mean:0,max:0};return {last:values[values.length-1],mean:values.reduce((a,b)=>a+b,0)/values.length,max:Math.max(...values)}}
function recordRenderTime(ms){if(renderStatsSource!==original){renderStatsSource=original;renderStats=[]}renderStats.push(ms);if(renderStats.length>10)renderStats.shift();if($('performancePanel').open)updatePerformancePanel()}
function updatePerformancePanel(){if(!original)return;const t=summarizeRenderTimes(renderStats);let entries=0;for(const cache of skinMetricCache.values())entries+=cache.size;$('performanceResult').textContent=c.width+' × '+c.height+' · '+(c.width*c.height/1000000).toFixed(2)+' Мп · последняя обработка '+t.last.toFixed(1)+' мс · среднее '+t.mean.toFixed(1)+' мс · максимум '+t.max.toFixed(1)+' мс · записей кеша кожи '+entries}
$('performancePanel').addEventListener('toggle',()=>{if($('performancePanel').open)updatePerformancePanel()});

function skinMetricLimit(){const memory=Number(navigator.deviceMemory)||4;return memory<=2?25000:memory<=4?50000:100000}
function storeBoundedMetric(cache,key,value,limit){if(!cache.has(key)&&cache.size>=limit){const remove=Math.max(1,Math.ceil(limit/10));for(let i=0;i<remove&&cache.size;i++)cache.delete(cache.keys().next().value)}cache.set(key,value)}

const offlineBase='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/';
const offlineModel='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const offlineAssets=[offlineBase+'vision_bundle.mjs',offlineModel,...['internal','nosimd_internal'].flatMap(k=>['js','wasm'].map(ext=>offlineBase+'wasm/vision_wasm_'+k+'.'+ext))];
function offlineAssetsReady(flags){return flags.length===6&&flags.every(v=>v===true)}
async function checkOfflineModel(){const status=$('offlineModelStatus');try{const cache=await caches.open('retouch-model-mediapipe-20250304-v1');const flags=await Promise.all(offlineAssets.map(async u=>!!(await cache.match(u))?.ok));const ready=offlineAssetsReady(flags);status.textContent=ready?'Все 6 компонентов модели сохранены.':'Сохранено '+flags.filter(Boolean).length+' из 6 компонентов';return ready}catch(e){status.textContent='Кеш модели недоступен';return false}}
$('offlinePrepare').onclick=async()=>{const button=$('offlinePrepare'),status=$('offlineModelStatus');button.disabled=true;try{const cache=await caches.open('retouch-model-mediapipe-20250304-v1');let done=0;for(const url of offlineAssets){if(!(await cache.match(url))?.ok){const response=await fetch(url,{mode:'cors',credentials:'omit'});if(!response.ok)throw Error('HTTP '+response.status);await cache.put(url,response)}status.textContent='Загружено '+(++done)+' из 6 компонентов'}await checkOfflineModel()}catch(e){status.textContent='Подготовка не завершена: '+e.message}finally{button.disabled=false}};
$('offlineCheck').onclick=checkOfflineModel;

$('offlineTest').onclick=async()=>{const button=$('offlineTest'),status=$('offlineModelStatus');button.disabled=true;try{if(!await checkOfflineModel())return;if(!navigator.serviceWorker?.controller){status.textContent='Перезапустите PWA для активации кеша';return}const input=document.createElement('canvas');input.width=128;input.height=128;input.getContext('2d').fillRect(0,0,128,128);status.textContent='Проверка запуска модели…';const faces=await detectPortrait(input);if(!Array.isArray(faces))throw Error('Некорректный результат');status.textContent=navigator.onLine?'Модель запущена. Для проверки офлайн отключите интернет и перезапустите PWA.':'Модель выполнила тест при отключённой сети.'}catch(e){status.textContent='Ошибка запуска модели: '+e.message}finally{button.disabled=false}};

// A worker may compute the active layer only. Composition, identity audit,
 // preview and export remain on the main thread.
let pixelJob=null,pixelWorkerFailed=false;
function interactivePixelConfig(){
 if(!original||!mask||!Number($('strength').value))return null;
 const n=original.width*original.height,memory=Number(navigator.deviceMemory)||4,mode=$('mode').value;
 const limit=mode==='frequency'?(memory<=2?1000000:memory<=4?4000000:8000000):(memory<=2?2000000:memory<=4?6000000:12000000);
 const minPixels=(mode==='autoEnhance'||mode==='wrinkle')?64000:1000000;if(n<minPixels||n>limit||!mask.some(v=>v>0))return null;
 if(!['wrinkle','dodge','burn','shine','frequency','autoEnhance','clone','heal','circles','blemish'].includes(mode))return null;
 const cfg={mode,strength:Number($('strength').value),texture:Number($('texture').value),tone:Number($('tone').value),textureLock:$('textureLock').checked,naturalLock:$('naturalLock').checked,protectDetails:$('protectDetails').checked,pigmentLock:$('pigmentLock').checked};
 if(mode==='wrinkle')cfg.adaptive=$('adaptiveWrinkle').checked;
 if(mode==='clone')cfg.offset=cloneOffset?{x:cloneOffset.x,y:cloneOffset.y}:null;
 if(mode==='heal')cfg.radius=Number($('radius').value);
 if(mode==='frequency'){cfg.radius=frequencyRadius(original.width,original.height,Number($('frequencyScale').value));cfg.frequencyWrinkles=$('frequencyWrinkles').checked}
 if(mode==='autoEnhance'){
  cfg.weights=Object.fromEntries(['wrinkle','tone','shine','eyes','spots','redness','depth'].map(k=>[k,enhanceWeight(k)]));
  cfg.spots=$('autoBlemish').checked;cfg.redness=$('autoRedness').checked;
  cfg.face=$('autoCircles').checked&&enhanceFace?.source===original?{frame:{...enhanceFace.frame},eyeAreas:enhanceFace.eyeAreas.map(a=>a.slice())}:null;
 }
 return cfg;
}
function activeIdentityGuard(){return identitySource===original?identityGuard:null}
function pixelJobCurrent(job,config){return job.source===original&&job.guard===activeIdentityGuard()&&JSON.stringify(job.config)===JSON.stringify(config)&&equalPixels(job.snapshot,mask)}
function cancelPixelJob(){const job=pixelJob;pixelJob=null;if(!job)return;clearTimeout(job.timer);job.worker.terminate();job.resolve?.(false)}
function failPixelJob(job){if(pixelJob!==job)return;const source=job.source,resolve=job.resolve;job.resolve=null;cancelPixelJob();pixelWorkerFailed=true;let ok=false;if(source===original){ok=render()===true;$('status').textContent+=' · фоновая ретушь недоступна'}resolve?.(ok);return ok}
function pixelBufferNeeds(config){return retouchBufferNeeds(config.mode,config.adaptive!==false,!!config.face,config.tone)}
function makeWorkerMask(snapshot,guard,width){
 const n=snapshot.length;let count=0;
 for(let p=0;p<n;p++)if(snapshot[p]>0)count++;
 // Sparse only when even the worst-case payload is at most half the dense size.
 if(count<=n/4){
  const indices=new Uint32Array(count),weights=new Float32Array(count);let j=0;
  for(let p=0;p<n;p++)if(snapshot[p]>0&&(!guard||!guard(p%width,Math.floor(p/width)))){indices[j]=p;weights[j++]=snapshot[p]}
  return {allowed:null,indices:indices.subarray(0,j),weights:weights.subarray(0,j)};
 }
 const allowed=snapshot.slice();
 if(guard)for(let p=0;p<n;p++)if(allowed[p]>0&&guard(p%width,Math.floor(p/width)))allowed[p]=0;
 return {allowed,indices:null,weights:null};
}
function validPixelResult(r,config,n,reused={}){
 const valid=(data,count)=>data instanceof Float32Array&&data.length===count,needs=pixelBufferNeeds(config);
 return r?.type==='pixels'&&r.active instanceof Uint8ClampedArray&&r.active.length===n*4&&(needs.tone&&!reused.tone?valid(r.tone,n):r.tone===undefined)&&(needs.base&&!reused.base?valid(r.base,n):r.base===undefined)&&(r.frequency===undefined||!reused.frequency&&config.mode==='frequency'&&valid(r.frequency,n*3));
}
function renderPixelsInteractive(config){
 if(pixelJob&&pixelJobCurrent(pixelJob,config))return pixelJob.promise;
 cancelPixelJob();cancelFilterJob();
 const source=original,guard=activeIdentityGuard();let job;
 try{
  const snapshot=mask.slice(),{allowed,indices,weights}=makeWorkerMask(snapshot,guard,source.width);
  const worker=new Worker('./filter-worker.js');job={worker,source,guard,config,snapshot,timer:null};job.promise=new Promise(resolve=>job.resolve=resolve);pixelJob=job;
  worker.onmessage=e=>{
   if(pixelJob!==job)return;
   if(!pixelJobCurrent(job,interactivePixelConfig())){cancelPixelJob();if(original===source&&!down)renderInteractive();return}
   const r=e.data,n=source.width*source.height;
   if(!validPixelResult(r,config,n,job.reused)){failPixelJob(job);return}
   const resolve=job.resolve;job.resolve=null;cancelPixelJob();let ok=false;
   if(!down||!deferStrokeRender(source.width,source.height)){
    ok=render({preparedActive:r.active})===true;
    if(!ok){pixelWorkerFailed=true;ok=render()===true;$('status').textContent+=' · фоновая ретушь отклонена'}
    else{if(r.tone&&!tone)tone=r.tone;if(r.base&&!base)base=r.base;if(r.frequency&&(!rgbFrequencyLow||rgbFrequencyRadius!==config.radius||rgbFrequencySource!==source)){rgbFrequencyLow=r.frequency;rgbFrequencyRadius=config.radius;rgbFrequencySource=source}}
   }
   resolve(ok);
  };
  worker.onerror=()=>failPixelJob(job);worker.onmessageerror=()=>failPixelJob(job);job.timer=setTimeout(()=>failPixelJob(job),45000);
  const pixels=new Uint8ClampedArray(source.data),needs=pixelBufferNeeds(config),toneCopy=needs.tone&&tone?tone.slice():null,baseCopy=needs.base&&base?base.slice():null;
  const frequencyCopy=config.mode==='frequency'&&config.texture<100&&rgbFrequencySource===source&&rgbFrequencyRadius===config.radius&&rgbFrequencyLow?rgbFrequencyLow.slice():null;
  job.reused={tone:!!toneCopy,base:!!baseCopy,frequency:!!frequencyCopy};
  const transfer=[pixels.buffer];for(const buffer of [allowed,indices,weights,toneCopy,baseCopy,frequencyCopy])if(buffer)transfer.push(buffer.buffer);
  worker.postMessage({kind:'pixels',pixels,width:source.width,height:source.height,allowed,indices,weights,omitInputCaches:true,config,tone:toneCopy,base:baseCopy,frequency:frequencyCopy,sampleMask:config.mode==='heal'?snapshot:null},transfer);
  queueAutosave();$('status').textContent='Локальная ретушь в фоне…';return job.promise;
 }catch(e){if(job){failPixelJob(job);return job.promise}else{pixelWorkerFailed=true;return render()}}
}
function zoneResultStats(a,b,mask,w,frame,areas){
 const stats={};for(const area of areas)stats[area[5]]={masked:0,changed:0};
 for(let p=0;p<mask.length;p++){if(!(mask[p]>0))continue;const [u,v]=frameCoordinates(frame,p%w,Math.floor(p/w));let best=null,score=0;for(const [cx,cy,rx,ry,weight,zone] of areas){if(!(rx>0&&ry>0))continue;const t=1-Math.hypot((u-cx)/rx,(v-cy)/ry);if(t>score){score=t;best=zone}}if(best===null)best='other';const q=stats[best]??(stats[best]={masked:0,changed:0}),i=p*4;q.masked++;if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])q.changed++}
 return stats;
}
function unchangedSampleSignals(before,after,mask,indices,w,guard,scoreAt,pigmentAt,detailAt,strength){
 const q={sampled:0,unchanged:0,protected:0,pigment:0,detail:0,zeroStrength:0,lowConfidence:0,softMask:0,other:0};
 for(const p of indices){if(!(mask[p]>0))continue;q.sampled++;const i=p*4;if(before[i]!==after[i]||before[i+1]!==after[i+1]||before[i+2]!==after[i+2])continue;q.unchanged++;
  if(guard&&guard(p%w,Math.floor(p/w)))q.protected++;else if(!strength)q.zeroStrength++;else if(pigmentAt(p))q.pigment++;else if(detailAt(p))q.detail++;else if(scoreAt(p)<.12)q.lowConfidence++;else if(mask[p]<.25)q.softMask++;else q.other++;
 }return q;
}
function buildActiveAutoReport(source,active,mask,w,h,guard,strength,pigment,detail){
 const face=enhanceFace,impact=maskedImpact(source.data,active,mask),zones=face?.source===source&&face.areas?zoneResultStats(source.data,active,mask,w,face.frame,face.areas):null;
 const effect={...measureWrinkleEffect(source.data,active,mask,w,h,768),texture:measureTextureEffect(source.data,active,mask,w,h)};
 const signals=unchangedSampleSignals(source.data,active,mask,sampledMaskIndices(mask,192),w,guard,p=>cachedWrinkleWeight(p),p=>pigment&&cachedSkinMetric('pigment',p,pigmentDetail),p=>detail&&cachedSkinMetric('details',p,darkDetail),strength);
 return {source,impact,zones,effect,signals};
}
function activeReportText(report){
 const i=report.impact,s=report.signals,ratio=i.masked?(100*i.changed/i.masked).toFixed(1):'0.0';
 return 'Последний расчёт авто без сохранённых слоёв: '+i.changed+' / '+i.masked+' пикс. ('+ratio+'%) · средняя ΔRGB: '+i.meanRGB.toFixed(2)+(i.weak?' · слабое воздействие':'')+'; выборка без изменений: '+s.unchanged+' из '+s.sampled+' · слабый сигнал морщины: '+s.lowConfidence+' · защита/детали: '+(s.protected+s.pigment+s.detail)+' · слабая маска: '+s.softMask+' · нулевая сила: '+s.zeroStrength+' · прочее: '+s.other+'.';
}
async function renderAutoEnhancement(){
 const source=original,cfg=!pixelWorkerFailed&&typeof Worker==='function'?interactivePixelConfig():null;
 $('zoneResult').textContent='Обработка выбранных зон лица…';$('activeEffect').textContent='Анализ текущей операции…';
 autoReportRequested=true;activeAutoReport=null;let ok=false;
 try{ok=await (cfg?.mode==='autoEnhance'?renderPixelsInteractive(cfg):render())}finally{autoReportRequested=false}
 if(source!==original)return ok;
 const report=ok&&after&&activeAutoReport?.source===source?activeAutoReport:null;
 if(!report){$('zoneResult').textContent=ok?'Нет данных о зонах':'Обработка не завершена';$('activeEffect').textContent='Нет подтверждённого отчёта';return ok}
 $('activeEffect').textContent=activeReportText(report);
 const names={forehead:'Лоб',glabella:'Межбровье',eyes:'Вокруг глаз',cheeks:'Щёки',folds:'Носогубные складки',chin:'Подбородок',other:'Вне выделенных зон'};
 $('zoneResult').textContent=report.zones?'Последний расчёт: '+Object.entries(report.zones).map(([z,q])=>(names[z]||z)+': '+q.changed+' / '+q.masked+' пикс.').join(' · '):'Разметка зон недоступна';
 if(!down&&$('mode').value==='autoEnhance'&&typeof diagnosticActive!=='undefined'&&diagnosticActive){
  if(report.zones)diagnosticEvent('zone-result',report.zones);
  const {effect,impact,signals}=report,compositeImpact=maskedImpact(source.data,after.data,mask);let total=0,effective=0,soft=0,guarded=0;for(let p=0;p<mask.length;p++){const v=mask[p];if(!(v>0))continue;total+=v;effective+=autoEnhanceMaskWeight(v);if(v<.25)soft++;if(identitySource===source&&identityGuard&&identityGuard(p%c.width,Math.floor(p/c.width)))guarded++}const warnings=retouchQualityWarnings(effect);if(impact.weak)warnings.push('weak-pixel-impact');if(effect.sampled<30)warnings.push('insufficient-wrinkle-samples');diagnosticEvent('auto-enhance-effect',{...effect,impact,compositeImpact,signals,maskStats:{meanWeight:impact.masked?total/impact.masked:0,meanEffectiveWeight:impact.masked?effective/impact.masked:0,soft,guarded},warnings,strength:Number($('strength').value),depth:enhanceWeight('depth')});
 }
 return ok;
}


// A single short-lived worker prepares immutable source-dependent buffers.
let filterJob=null,filterWorkerFailed=false;
function interactiveFilterPlan(){
 if(!original||!mask||!Number($('strength').value))return null;
 const n=original.width*original.height,memory=Number(navigator.deviceMemory)||4;
 const limit=memory<=2?4000000:memory<=4?12000000:24000000;
 if(n<1000000||n>limit||!mask.some(v=>v>0))return null;
 const mode=$('mode').value,needs=retouchBufferNeeds(mode,$('adaptiveWrinkle').checked,mode==='autoEnhance'&&$('autoCircles').checked&&enhanceFace?.source===original,Number($('tone').value));
 const radius=mode==='frequency'&&Number($('texture').value)<100?frequencyRadius(original.width,original.height,Number($('frequencyScale').value)):0;
 const plan={base:!!needs.base&&!base,tone:!!needs.tone&&!tone,radius:radius&&(!rgbFrequencyLow||rgbFrequencySource!==original||rgbFrequencyRadius!==radius)?radius:0};
 return plan.base||plan.tone||plan.radius?plan:null;
}
function sameFilterPlan(a,b){return !!a&&!!b&&a.base===b.base&&a.tone===b.tone&&a.radius===b.radius}
function validFilterResult(result,plan,n){
 const valid=(data,count)=>data instanceof Float32Array&&data.length===count;
 return result?.type==='filters'&&(!plan.base||valid(result.base,n))&&(!plan.tone||valid(result.tone,n))&&(!plan.radius||valid(result.frequency,n*3));
}
function cancelFilterJob(){const job=filterJob;filterJob=null;if(!job)return;clearTimeout(job.timer);job.worker.terminate()}
function failFilterJob(job){if(filterJob!==job)return;const source=job.source;cancelFilterJob();filterWorkerFailed=true;if(source===original){render();$('status').textContent+=' · фоновая подготовка недоступна'}}
function renderInteractive(){
 if(original&&!pixelWorkerFailed&&typeof Worker==='function'){const config=interactivePixelConfig();if(config)return renderPixelsInteractive(config)}
 cancelPixelJob();
 if(!original||filterWorkerFailed||typeof Worker!=='function')return render();
 const plan=interactiveFilterPlan();if(!plan)return render();
 const source=original;
 if(filterJob?.source===source&&sameFilterPlan(filterJob.plan,plan))return;
 cancelFilterJob();
 let job;
 try{
  const worker=new Worker('./filter-worker.js');
  job={worker,source,plan,timer:null};filterJob=job;
  if(plan.radius&&rgbFrequencyRadius!==plan.radius){rgbFrequencyLow=null;rgbFrequencySource=null;rgbFrequencyRadius=0}
  worker.onmessage=e=>{
   if(filterJob!==job)return;
   if(original!==source){cancelFilterJob();return}
   const result=e.data;
   if(!validFilterResult(result,plan,source.width*source.height)){failFilterJob(job);return}
   cancelFilterJob();
   if(plan.base&&!base)base=result.base;
   if(plan.tone&&!tone)tone=result.tone;
   if(plan.radius){rgbFrequencyLow=result.frequency;rgbFrequencySource=source;rgbFrequencyRadius=plan.radius}
   if(!down||!deferStrokeRender(source.width,source.height))renderInteractive();
  };
  worker.onerror=()=>failFilterJob(job);
  worker.onmessageerror=()=>failFilterJob(job);
  job.timer=setTimeout(()=>failFilterJob(job),45000);
  const pixels=new Uint8ClampedArray(source.data);
  worker.postMessage({pixels,width:source.width,height:source.height,plan},[pixels.buffer]);
  queueAutosave();$('status').textContent='Подготовка фильтров в фоне…';
 }catch(e){if(job)failFilterJob(job);else{filterWorkerFailed=true;render()}}
}

let scheduledRender=null,scheduledCurtain=null;
function makeRenderScheduler(request,cancel,run){
 let pending=null,epoch=0;
 return {
  schedule(){if(pending!==null)return;const ticket=++epoch;pending=request(()=>{if(ticket!==epoch)return;pending=null;run()})},
  cancel(){epoch++;if(pending!==null){cancel(pending);pending=null}},
  pending(){return pending!==null}
 };
}
function scheduleRender(){if(scheduledCurtain)scheduledCurtain.cancel();if(!scheduledRender)scheduledRender=makeRenderScheduler(requestAnimationFrame,cancelAnimationFrame,renderInteractive);scheduledRender.schedule()}
function scheduleCurtain(){if(scheduledRender?.pending())return;if(!scheduledCurtain)scheduledCurtain=makeRenderScheduler(requestAnimationFrame,cancelAnimationFrame,refreshCurtain);scheduledCurtain.schedule()}
function cancelScheduledRender(){if(scheduledRender)scheduledRender.cancel();if(scheduledCurtain)scheduledCurtain.cancel();cancelFilterJob();cancelPixelJob()}

function analyzeExposure(data,stride=1){let dark=0,bright=0,sum=0,n=0;for(let p=0;p<data.length/4;p+=stride){const i=p*4;if(data[i+3]===0)continue;const l=.299*data[i]+.587*data[i+1]+.114*data[i+2];sum+=l;n++;if(l<=16)dark++;if(l>=239)bright++}return {mean:n?sum/n:0,dark:n?100*dark/n:0,bright:n?100*bright/n:0,samples:n}}
$('analyzePortrait').onclick=()=>{if(!original){$('portraitDiagnosis').textContent='Загрузите фотографию';return}const v=analyzeExposure(original.data,Math.max(1,Math.floor(original.data.length/4/200000)));$('portraitDiagnosis').textContent='Яркость: '+v.mean.toFixed(1)+' / 255 · глубокие тени: '+v.dark.toFixed(1)+'% · яркие участки: '+v.bright.toFixed(1)+'% · выборка: '+v.samples+' пикс. · анализ всего кадра, без изменения фото.'};

function analyzeDetail(data,w,h,step=1){let n=0,edge=0,contrast=0,clipped=0;const lum=i=>.299*data[i]+.587*data[i+1]+.114*data[i+2];for(let y=1;y<h-1;y+=step)for(let x=1;x<w-1;x+=step){const i=(y*w+x)*4,neighbors=[i-4,i+4,i-w*4,i+w*4];if(!data[i+3]||neighbors.some(j=>!data[j+3]))continue;const l=lum(i),v=neighbors.map(lum);edge+=Math.abs(4*l-v.reduce((a,b)=>a+b,0));contrast+=Math.max(l,...v)-Math.min(l,...v);if(Math.max(data[i],data[i+1],data[i+2])===255)clipped++;n++}return {samples:n,detail:n?edge/n:0,contrast:n?contrast/n:0,clipped:n?100*clipped/n:0}}
$('analyzeDetail').onclick=()=>{const out=$('detailDiagnosis');if(!original){out.textContent='Загрузите фотографию';return}const v=analyzeDetail(original.data,original.width,original.height,Math.max(1,Math.ceil(Math.sqrt(original.width*original.height/200000))));out.textContent='Индекс локальных деталей: '+v.detail.toFixed(2)+' · локальный контраст: '+v.contrast.toFixed(2)+' · пиксели с каналом 255: '+v.clipped.toFixed(1)+'% · выборка: '+v.samples+' · показатели всего кадра, не оценка качества лица.'};

function analyzeColorNoise(d,w,h,step=1){let n=0,r=0,g=0,b=0,flat=0,residual=0;const lum=i=>.299*d[i]+.587*d[i+1]+.114*d[i+2];for(let y=1;y<h-1;y+=step)for(let x=1;x<w-1;x+=step){const i=(y*w+x)*4;if(d[i+3]!==255)continue;r+=d[i];g+=d[i+1];b+=d[i+2];n++;const q=[i-4,i+4,i-w*4,i+w*4];if(q.some(j=>d[j+3]!==255))continue;const v=q.map(lum);if(Math.max(...v)-Math.min(...v)>8)continue;const avg=v.reduce((a,b)=>a+b,0)/4;if(avg<24||avg>231)continue;residual+=Math.abs(lum(i)-avg);flat++}return {samples:n,r:n?r/n:0,g:n?g/n:0,b:n?b/n:0,flat,noiseProxy:flat?residual/flat:null}}
$('analyzeColorNoise').onclick=()=>{const out=$('colorNoiseDiagnosis');if(!original){out.textContent='Загрузите фотографию';return}const v=analyzeColorNoise(original.data,original.width,original.height,Math.max(1,Math.ceil(Math.sqrt(original.width*original.height/200000))));out.textContent='Средние RGB: '+[v.r,v.g,v.b].map(x=>x.toFixed(1)).join(' / ')+' · индекс высокочастотных отклонений: '+(v.noiseProxy===null?'недостаточно данных':v.noiseProxy.toFixed(2))+' · однородных проб: '+v.flat+' · не является точной оценкой шума или баланса белого.'};

function protectedContour(poly,x,y,pad){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [a,b]=poly[i],[c,d]=poly[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;const dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));if((x-a-t*dx)**2+(y-b-t*dy)**2<=pad*pad)return true}return inside}

function validFaceGeometry(points,w,h,b){if(!Array.isArray(points)||points.length<468||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||!b)return false;if(![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.width<48||b.height<48||b.x<0||b.y<0||b.x+b.width>w+0.001||b.y+b.height>h+0.001)return false;for(const p of points.slice(0,468)){if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)return false}const distance=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h);return distance(33,263)>=b.width*.15&&distance(10,152)>=b.height*.5}

function skinChroma(r,g,b){const sum=r+g+b;return sum>0?[r/sum,g/sum]:null}
function sampleSkinProfileStrict(data,w,h,frame,guard){const samples=[],sides=[[],[]];for(const cx of [.27,.73])for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const [px,py]=framePoint(frame,cx+dx*.018,.65+dy*.018),x=Math.round(px),y=Math.round(py);if(x<0||x>=w||y<0||y>=h||guard(x,y))continue;const i=(y*w+x)*4,r=data[i],g=data[i+1],blue=data[i+2];if(data[i+3]!==255||Math.max(r,g,blue)<25||Math.max(r,g,blue)>248)continue;const c=skinChroma(r,g,blue);if(c){samples.push(c);sides[cx<.5?0:1].push(c)}}if(samples.length<12||sides.some(side=>side.length<6))return null;const median=a=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)]};const center=a=>[median(a.map(c=>c[0])),median(a.map(c=>c[1]))];const left=center(sides[0]),right=center(sides[1]),mid=center(samples);if(Math.hypot(left[0]-right[0],left[1]-right[1])>.045)return null;const spread=median(samples.map(c=>Math.hypot(c[0]-mid[0],c[1]-mid[1])));if(spread>.025)return null;return {r:mid[0],g:mid[1]}}
function sampleSkinProfileWide(data,w,h,frame,guard){const samples=[],sides=[[],[]];for(const cx of [.27,.73])for(let dy=-4;dy<=4;dy++)for(let dx=-3;dx<=3;dx++){const [px,py]=framePoint(frame,cx+dx*.018,.60+dy*.025),x=Math.round(px),y=Math.round(py);if(x<0||x>=w||y<0||y>=h||guard(x,y))continue;const i=(y*w+x)*4,r=data[i],g=data[i+1],blue=data[i+2];if(data[i+3]!==255||Math.max(r,g,blue)<25||Math.max(r,g,blue)>248)continue;const c=skinChroma(r,g,blue);if(c){samples.push(c);sides[cx<.5?0:1].push(c)}}if(samples.length<12||sides.some(side=>side.length<6))return null;const median=a=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)]};const center=a=>[median(a.map(c=>c[0])),median(a.map(c=>c[1]))];const left=center(sides[0]),right=center(sides[1]),mid=center(samples);if(Math.hypot(left[0]-right[0],left[1]-right[1])>.045)return null;const spread=median(samples.map(c=>Math.hypot(c[0]-mid[0],c[1]-mid[1])));if(spread>.025)return null;return {r:mid[0],g:mid[1]}}
function sampleSkinProfile(data,w,h,frame,guard){return sampleSkinProfileStrict(data,w,h,frame,guard)||sampleSkinProfileWide(data,w,h,frame,guard)}
function matchesSkinProfile(r,g,b,profile){if(!profile)return r>=45&&r>=g*.95&&r>=b*.95&&Math.max(r,g,b)-Math.min(r,g,b)>=8;const c=skinChroma(r,g,b);return !!c&&Math.max(r,g,b)>=25&&Math.hypot(c[0]-profile.r,c[1]-profile.g)<=.055}

function skinMaskConfidence(r,g,b,profile){if(!profile||Math.max(r,g,b)<25)return 0;const c=skinChroma(r,g,b);if(!c)return 0;const distance=Math.hypot(c[0]-profile.r,c[1]-profile.g);const t=Math.max(0,Math.min(1,(.055-distance)/.025));return t*t*(3-2*t)}

function upperFaceWeight(poly,x,y,width){let distance=Infinity;for(let i=1;i<poly.length;i++){const [a,b]=poly[i-1],[c,d]=poly[i],dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));distance=Math.min(distance,Math.hypot(x-a-t*dx,y-b-t*dy))}const t=Math.max(0,Math.min(1,(distance-width*.035)/Math.max(1,width*.035)));return t*t*(3-2*t)}

function insideForehead(poly,x,y){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [a,b]=poly[i],[c,d]=poly[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside}return inside}

function faceLocalFrame(points,w,h,b){
 if(!validFaceGeometry(points,w,h,b))throw Error('Недостоверные координаты лица');
 const p=i=>[points[i].x*w,points[i].y*h],a=p(33),z=p(263),dx=z[0]-a[0],dy=z[1]-a[1],distance=Math.hypot(dx,dy);
 const ux=dx/distance,uy=dy/distance,vx=-uy,vy=ux,ox=(a[0]+z[0])/2,oy=(a[1]+z[1])/2;
 const top=p(10),chin=p(152),heightAxis=(chin[0]-top[0])*vx+(chin[1]-top[1])*vy;
 if(!Number.isFinite(heightAxis)||heightAxis<b.height*.35)throw Error('Ориентация лица не подтверждена');
 let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
 for(let i=0;i<468;i++){const [x,y]=p(i),u=(x-ox)*ux+(y-oy)*uy,v=(x-ox)*vx+(y-oy)*vy;minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v)}
 const width=maxU-minU,height=maxV-minV;if(width<48||height<48||distance<width*.15||distance>width*.95)throw Error('Недостоверный размер лица');
 return {ox,oy,ux,uy,vx,vy,minU,minV,width,height};
}
function framePoint(f,x,y){const u=f.minU+x*f.width,v=f.minV+y*f.height;return [f.ox+f.ux*u+f.vx*v,f.oy+f.uy*u+f.vy*v]}
function frameCoordinates(f,x,y){const dx=x-f.ox,dy=y-f.oy;return [(dx*f.ux+dy*f.uy-f.minU)/f.width,(dx*f.vx+dy*f.vy-f.minV)/f.height]}
function faceZoneAreas(points,w,h,frame,selected,weights){
 const local=i=>frameCoordinates(frame,points[i].x*w,points[i].y*h),out=[];
 for(const zone of selected){const weight=Number(weights[zone]);if(!Number.isFinite(weight)||weight<=0)continue;
  if(zone==='eyes'){for(const [outer,inner,lower] of [[33,133,145],[362,263,374]]){
   const a=local(outer),b=local(inner),l=local(lower),width=Math.abs(a[0]-b[0]),cx=(a[0]+b[0])/2,cy=l[1]+.06;
   if(width>=.07&&width<=.35&&cx>.08&&cx<.92&&cy>.25&&cy<.72)out.push([cx,cy,Math.max(.08,Math.min(.15,width*.65)),.045,Math.min(1,weight),zone]);
  }}else if(zone==='forehead'){
   const top=local(10),a=local(107),b=local(336),brow=(a[1]+b[1])/2,span=brow-top[1];
   if(span>.14&&span<.55)out.push([(a[0]+b[0])/2,top[1]+span*.53,.42,Math.min(.19,span*.44),Math.min(1,weight),zone]);
  }else for(const area of zones[zone]||[])out.push([...area,Math.min(1,weight),zone]);
 }return out;
}
function zonePixelBounds(f,cx,cy,rx,ry,w,h){const [x,y]=framePoint(f,cx,cy),a=rx*f.width,b=ry*f.height,dx=Math.hypot(a*f.ux,b*f.vx),dy=Math.hypot(a*f.uy,b*f.vy);return [Math.max(0,Math.floor(x-dx)),Math.max(0,Math.floor(y-dy)),Math.min(w,Math.ceil(x+dx)),Math.min(h,Math.ceil(y+dy))]}
function buildZoneCandidates(data,w,h,mask,frame,areas,guard,profile,upper,forehead){
 const candidates=new Map();
 for(const [cx,cy,rx,ry,weight,zone] of areas){if(!(rx>0&&ry>0))continue;const [left,top,right,bottom]=zonePixelBounds(frame,cx,cy,rx,ry,w,h);
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){if(zone==='forehead'&&!insideForehead(forehead,x,y))continue;
   const [u,v]=frameCoordinates(frame,x,y),t=Math.max(0,1-Math.hypot((u-cx)/rx,(v-cy)/ry));if(!t)continue;
   const p=y*w+x,i=p*4;if(data[i+3]!==255)continue;const confidence=skinMaskConfidence(data[i],data[i+1],data[i+2],profile);if(!confidence||guard(x,y))continue;
   const next=zoneMaskWeight(t,weight)*confidence*upperFaceWeight(upper,x,y,frame.width);
   if(next>(mask?.[p]||0)&&next>(candidates.get(p)||0))candidates.set(p,next);
  }
 }return candidates;
}
function excludeRetouchedCandidates(candidates,layers){let excluded=0;for(const layer of layers){if(!layer.visible||!(Number(layer.opacity??1)>0))continue;for(const p of layer.indices)if(candidates.delete(p))excluded++}return excluded}
function applyZoneCandidates(mask,candidates,w,h){
 const updates=new Map(),history=new Map();
 for(const [p,value] of candidates){const old=mask[p],x=p%w,y=Math.floor(p/w);let sum=0,n=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;const q=yy*w+xx;sum+=candidates.has(q)?Math.max(0,candidates.get(q)-mask[q]):0;n++}
  const next=Math.fround(Math.max(old,Math.min(value,old+sum/n)));if(next>old){history.set(p,old);updates.set(p,next)}
 }
 for(const [p,value] of updates)mask[p]=value;return history;
}

let rgbFrequencySource=null,rgbFrequencyLow=null;let rgbFrequencyRadius=0;
function resetImageCaches(){
 base=null;tone=null;
 rgbFrequencySource=null;rgbFrequencyLow=null;rgbFrequencyRadius=0;
 wrinkleCacheSource=null;wrinkleCache=null;skinMetricSource=null;skinMetricCache.clear();
 identitySource=null;identityGuard=null;identityMap=null;enhanceFace=null;
 $('zoneResult').textContent='';$('activeEffect').textContent='';$('problemStatus').textContent='';problemPreview=null;activeAutoReport=null;autoMaskSource=null;autoMaskSnapshot=null;renderStatsSource=null;renderStats=[];
}
function getRgbFrequencyLow(scale){const radius=frequencyRadius(original.width,original.height,scale);if(!rgbFrequencyLow||rgbFrequencySource!==original||rgbFrequencyRadius!==radius){rgbFrequencyLow=null;rgbFrequencyLow=buildRgbFrequencyLow(original.data,original.width,original.height,radius);rgbFrequencySource=original;rgbFrequencyRadius=radius}return rgbFrequencyLow}
function buildRgbFrequencyLow(d,w,h,radius=frequencyRadius(w,h,100)){
 const n=w*h,out=new Float32Array(n*3),column=new Float32Array(h),r=radius,span=2*r+1;
 for(let k=0;k<3;k++){
  for(let y=0;y<h;y++){let sum=0;const row=y*w;for(let j=-r;j<=r;j++)sum+=d[(row+Math.max(0,Math.min(w-1,j)))*4+k];for(let x=0;x<w;x++){out[(row+x)*3+k]=sum/span;sum+=d[(row+Math.min(w-1,x+r+1))*4+k]-d[(row+Math.max(0,x-r))*4+k]}}
  // Keep the horizontal pass in the final array; one column of scratch
  // is sufficient before overwriting it with the vertical pass.
  for(let x=0;x<w;x++){for(let y=0;y<h;y++)column[y]=out[(y*w+x)*3+k];let sum=0;for(let j=-r;j<=r;j++)sum+=column[Math.max(0,Math.min(h-1,j))];for(let y=0;y<h;y++){out[(y*w+x)*3+k]=sum/span;sum+=column[Math.min(h-1,y+r+1)]-column[Math.max(0,y-r)]}}
 }return out;
}
function frequencyChannelDelta(value,low,tone,texture){return tone-(value-low)*(1-Math.max(0,Math.min(1,texture)))}
function frequencyNaturalTexture(texture,enabled){return enabled?Math.max(.5,texture):texture}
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

function frequencyRadius(w,h,scale){return Math.max(2,Math.min(48,Math.round(Math.min(w,h)/120*Math.max(.5,Math.min(2,Number.isFinite(scale)?scale/100:1)))))}
$('frequencyScale').onchange=()=>{if(original&&$('mode').value==='frequency')scheduleRender();else queueAutosave()};

function frequencyTextureWeight(texture,retention){const t=Math.max(0,Math.min(1,texture)),r=Math.max(0,Math.min(1,retention));return 1-(1-t)*r}

function frequencySelectiveWeight(texture,retention,score){return frequencyTextureWeight(texture,retention*Math.max(0,Math.min(1,score)))}
$('frequencyWrinkles').onchange=()=>{if(original&&$('mode').value==='frequency')scheduleRender();else queueAutosave()};


const APP_CACHE='retouch-v128',APP_SHELL=['./','./index.html','./app.js','./filter-worker.js','./manifest.webmanifest','./icon.svg'];
let pwaRegistration=null,pwaUpdating=false,pwaActivated=false,pwaActivationRequested=false,pwaUpdateSnapshot=null,pwaActivateTimer=null;
function recordSavedSession(source){try{localStorage.setItem('retouch-session-v1',JSON.stringify({w:source.width,h:source.height,savedAt:Date.now()}))}catch(e){}}
function readSessionMarker(){try{const m=JSON.parse(localStorage.getItem('retouch-session-v1')||'null');return m&&validImageSize(m.w,m.h)&&Number.isFinite(m.savedAt)?m:null}catch(e){return null}}
function matchesUpdateSnapshot(snapshot,current){
 if(!snapshot)return !current.source;
 if(snapshot.source!==current.source||!equalPixels(snapshot.mask,current.mask)||snapshot.layers.length!==current.layers.length)return false;
 const samePoint=(a,b)=>a==null?b==null:!!b&&a.x===b.x&&a.y===b.y;
 if(!samePoint(snapshot.cloneSource,current.cloneSource)||!samePoint(snapshot.cloneOffset,current.cloneOffset))return false;
 if(Object.keys(snapshot.settings).some(k=>snapshot.settings[k]!==current.settings[k]))return false;
 return snapshot.layers.every((a,i)=>{const b=current.layers[i];return a.name===b.name&&a.visible===b.visible&&(a.opacity??1)===(b.opacity??1)&&equalPixels(a.indices,b.indices)&&equalPixels(a.deltas,b.deltas)});
}
function currentUpdateState(){return {source:original,mask,layers,cloneSource,cloneOffset,settings:captureProjectSettings()}}
function pwaStatus(message){$('pwaStatus').textContent=message;if(typeof diagnosticEvent==='function')diagnosticEvent('pwa-update',{message})}
function refreshUpdateButton(){const available=!!pwaRegistration?.waiting||pwaActivated;$('pwaApply').disabled=pwaUpdating||!available;$('pwaApply').hidden=!available}
function finishPwaUpdate(message){clearTimeout(pwaActivateTimer);pwaActivateTimer=null;pwaUpdating=false;pwaActivationRequested=false;pwaUpdateSnapshot=null;document.body.inert=false;refreshUpdateButton();if(message)pwaStatus(message)}
function reloadUpdatedApp(){
 if(!matchesUpdateSnapshot(pwaUpdateSnapshot,currentUpdateState())){finishPwaUpdate('Проект изменился во время обновления. Сохраните изменения и перезапустите приложение кнопкой.');return}
 try{if(pwaUpdateSnapshot)sessionStorage.setItem('retouch-restore-after-update','1');else sessionStorage.removeItem('retouch-restore-after-update');location.reload()}
 catch(e){finishPwaUpdate('Не удалось подготовить перезапуск. Проект сохранён; можно перезапустить вручную.')}
}
async function applyPwaUpdate(){
 if(pwaUpdating||(!pwaRegistration?.waiting&&!pwaActivated))return;if(down||projectLoading||autoZoneBusy||$('save').disabled){pwaStatus('Завершите загрузку или текущую операцию перед обновлением.');return}
 pwaUpdating=true;refreshUpdateButton();document.body.inert=true;pwaStatus('Подготовка безопасного обновления…');
 try{
  const snapshot=original?await saveProject('latest',true):null;
  if(snapshot===false||!matchesUpdateSnapshot(snapshot,currentUpdateState())){finishPwaUpdate('Обновление остановлено: текущий проект не подтверждён как сохранённый.');return}
  pwaUpdateSnapshot=snapshot;
  if(pwaActivated){reloadUpdatedApp();return}
  const waiting=pwaRegistration.waiting;if(!waiting){finishPwaUpdate('Обновление пока недоступно. Проверьте ещё раз.');return}
  pwaActivateTimer=setTimeout(()=>finishPwaUpdate('Активация обновления не подтверждена. Повторите проверку.'),15000);
  pwaActivationRequested=true;waiting.postMessage({type:'RETOUCH_ACTIVATE_UPDATE'});
 }catch(e){finishPwaUpdate('Ошибка обновления: '+(e.message||'неизвестная ошибка'))}
}
let pwaChecking=false;
async function autoPwaUpdate(){if(document.hidden||pwaUpdating||pwaChecking||!pwaRegistration||!navigator.onLine)return;if(!pwaRegistration.waiting&&!pwaActivated){pwaChecking=true;try{await pwaRegistration.update()}catch(e){pwaStatus('Автопроверка недоступна')}finally{pwaChecking=false}}if((pwaRegistration.waiting||pwaActivated)&&!down&&!projectLoading&&!autoZoneBusy&&!pixelJob&&!$('save').disabled&&!$('autoEnhance').disabled&&!$('oneTouch').disabled)await applyPwaUpdate()}
async function checkPwaUpdate(){
 if(!pwaRegistration){pwaStatus('Обновление недоступно: Service Worker ещё не зарегистрирован.');return}
 try{pwaStatus('Проверка обновлений…');await pwaRegistration.update();refreshUpdateButton();pwaStatus(pwaRegistration.waiting||pwaActivated?'Новая версия готова к безопасному перезапуску.':pwaRegistration.installing?'Новая версия загружается…':'Ожидающего обновления нет.')}
 catch(e){pwaStatus('Не удалось проверить обновление: '+(e.message||'сеть недоступна'))}
}
async function checkPwaDiagnostics(){
 const status=$('pwaDiagnostics');const parts=[navigator.onLine?'Сеть: доступна':'Сеть: офлайн',navigator.serviceWorker?.controller?'Service Worker: активен':'Service Worker: не управляет страницей'];
 try{const cache=await caches.open(APP_CACHE);let ready=0;for(const path of APP_SHELL){if((await cache.match(new URL(path,location.href).href))?.ok)ready++}parts.push('Кеш приложения: '+ready+'/'+APP_SHELL.length)}catch(e){parts.push('Кеш приложения недоступен')}
 try{const estimate=await navigator.storage?.estimate();if(Number.isFinite(estimate?.usage)&&Number.isFinite(estimate?.quota))parts.push('Хранилище: '+(estimate.usage/1048576).toFixed(1)+' / '+(estimate.quota/1048576).toFixed(1)+' МБ')}catch(e){}
 const marker=readSessionMarker();if(marker)parts.push('Последняя отметка сохранения: '+marker.w+'×'+marker.h+' · '+new Date(marker.savedAt).toLocaleString());
 status.textContent=parts.join(' · ');
}
function watchPwaWorker(worker){if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller){refreshUpdateButton();pwaStatus('Новая версия загружена. Ожидается безопасное обновление.');void autoPwaUpdate()}else if(worker.state==='redundant')pwaStatus('Установка обновления не завершена. Повторите проверку.')})}
async function initPwa(){
 $('autoSave').checked=true;try{$('autoSave').checked=localStorage.getItem('retouch-autosave-v1')!=='false'}catch(e){}
 const marker=readSessionMarker();if(marker)$('projectStatus').textContent='Есть отметка предыдущей сессии. Нажмите «Восстановить».';
 let restoreAfterUpdate=false;try{restoreAfterUpdate=sessionStorage.getItem('retouch-restore-after-update')==='1';sessionStorage.removeItem('retouch-restore-after-update')}catch(e){}
 if(!original&&(restoreAfterUpdate||(marker&&$('autoSave').checked)))await restoreProject('latest');
 $('pwaApply').onclick=applyPwaUpdate;$('pwaCheck').onclick=checkPwaUpdate;$('pwaDiagnose').onclick=checkPwaDiagnostics;
 window.addEventListener('online',()=>void checkPwaDiagnostics());window.addEventListener('offline',()=>void checkPwaDiagnostics());
 if(!('serviceWorker'in navigator)){pwaStatus('Service Worker не поддерживается.');return}
 let hadController=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{const wasControlled=hadController;hadController=!!navigator.serviceWorker.controller;if(wasControlled&&hadController){pwaActivated=true;if(pwaUpdating&&pwaActivationRequested)reloadUpdatedApp();else{refreshUpdateButton();pwaStatus('Новая версия активна. Перезапустите приложение после сохранения.')}}});
 try{pwaRegistration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});pwaRegistration.addEventListener('updatefound',()=>watchPwaWorker(pwaRegistration.installing));watchPwaWorker(pwaRegistration.installing);refreshUpdateButton();pwaStatus(pwaRegistration.waiting?'Новая версия готова.':'Обновления проверяются браузером.');setInterval(()=>void autoPwaUpdate(),60000);document.addEventListener('visibilitychange',()=>void autoPwaUpdate());window.addEventListener('online',()=>void autoPwaUpdate());void autoPwaUpdate()}
 catch(e){pwaStatus('Регистрация Service Worker не удалась: '+(e.message||'неизвестная ошибка'))}
}
void initPwa();

const diagnosticKey='retouch-diagnostics-v1';let diagnosticEvents=[],diagnosticActive=false;
try{diagnosticEvents=JSON.parse(localStorage.getItem(diagnosticKey)||'[]');if(!Array.isArray(diagnosticEvents))diagnosticEvents=[]}catch(e){}
function diagnosticEvent(type,details={}){if(!diagnosticActive)return;const previous=diagnosticEvents.at(-1);if(type==='audit'&&previous?.type==='audit'&&Object.keys(details).every(k=>previous[k]===details[k]))return;diagnosticEvents.push({time:new Date().toISOString(),type,...details});diagnosticEvents=diagnosticEvents.slice(-500);try{localStorage.setItem(diagnosticKey,JSON.stringify(diagnosticEvents))}catch(e){}const out=document.getElementById('diagCount');if(out)out.textContent='Событий: '+diagnosticEvents.length}
function diagnosticReport(){return JSON.stringify({version:'0.1.128',events:diagnosticEvents},null,2)}
function initDiagnostic(){const el=id=>document.getElementById(id);el('diagStart').onclick=()=>{diagnosticEvents=[];diagnosticActive=true;diagnosticEvent('start',{layout:document.documentElement.dataset.layout||'auto',controlled:!!navigator.serviceWorker?.controller});el('diagState').textContent='Запись включена'};el('diagStop').onclick=()=>{diagnosticEvent('stop');diagnosticActive=false;el('diagState').textContent='Запись остановлена'};el('diagCopy').onclick=async()=>{try{await navigator.clipboard.writeText(diagnosticReport());el('diagState').textContent='Отчёт скопирован'}catch(e){el('diagState').textContent='Используйте скачивание'}};el('diagDownload').onclick=()=>{const url=URL.createObjectURL(new Blob([diagnosticReport()],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='retouch-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};el('diagCount').textContent='Событий: '+diagnosticEvents.length;document.addEventListener('click',e=>{const target=e.target.closest('button');if(target?.id&&!target.id.startsWith('diag'))diagnosticEvent('click',{id:target.id})},true);window.addEventListener('error',e=>diagnosticEvent('error',{message:String(e.message||'resource error').slice(0,200)}));window.addEventListener('unhandledrejection',e=>diagnosticEvent('rejection',{name:e.reason?.name||'Error'}))}
initDiagnostic();
