const CACHE='retouch-v92',MODEL_CACHE='retouch-model-mediapipe-20250304-v1';
function isModelAsset(url){return /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@0\.10\.22-rc\.20250304\/(vision_bundle\.mjs|wasm\/vision_wasm_(internal|nosimd_internal)\.(js|wasm))$/.test(url)||url==='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'}
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./','./index.html','./app.js','./manifest.webmanifest','./icon.svg']))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>/^retouch-v\d+$/.test(k)&&k!==CACHE).map(k=>caches.delete(k))))));
async function modelResponse(request){let cache;try{cache=await caches.open(MODEL_CACHE);const hit=await cache.match(request);if(hit)return hit}catch(e){}const response=await fetch(request);if(cache&&response.ok){try{await cache.put(request,response.clone())}catch(e){}}return response}
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;if(isModelAsset(e.request.url)){e.respondWith(modelResponse(e.request));return}if(new URL(e.request.url).origin===self.location.origin)e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))});

