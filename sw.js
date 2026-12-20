const CACHE='retouch-v127',MODEL_CACHE='retouch-model-mediapipe-20250304-v1';
const SHELL=['./','./index.html','./app.js','./filter-worker.js','./manifest.webmanifest','./icon.svg'];
const shellUrls=SHELL.map(path=>new URL(path,self.registration.scope).href);
function isModelAsset(url){return /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@0\.10\.22-rc\.20250304\/(vision_bundle\.mjs|wasm\/vision_wasm_(internal|nosimd_internal)\.(js|wasm))$/.test(url)||url==='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'}
function shellRequestKey(request){
 const url=new URL(request.url);
 for(const key of shellUrls){const expected=new URL(key);if(url.origin!==expected.origin||url.pathname!==expected.pathname)continue;
  if(!url.search||(request.mode==='navigate'&&(key===shellUrls[0]||key===shellUrls[1])))return key;
 }return null;
}
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(shellUrls.map(url=>new Request(url,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>/^retouch-v\d+$/.test(k)&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim()})()));
self.addEventListener('message',e=>{if(e.data?.type==='RETOUCH_ACTIVATE_UPDATE')e.waitUntil(self.skipWaiting())});
async function modelResponse(request){let cache;try{cache=await caches.open(MODEL_CACHE);const hit=await cache.match(request);if(hit?.ok)return hit}catch(e){}const response=await fetch(request);if(cache&&response.ok){try{await cache.put(request,response.clone())}catch(e){}}return response}
async function shellResponse(request,key){try{const cache=await caches.open(CACHE),hit=await cache.match(key);if(hit?.ok)return hit}catch(e){}return fetch(request)}
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;if(isModelAsset(e.request.url)){e.respondWith(modelResponse(e.request));return}const key=shellRequestKey(e.request);if(key)e.respondWith(shellResponse(e.request,key))});
