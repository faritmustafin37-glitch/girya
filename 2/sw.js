// Each release is activated only after all assets, including both camera engines, arrive.
const RELEASE = '3183ac46e552289b';
const CACHE = 'girya2-' + RELEASE;
const BASE = self.registration.scope;
const at = name => new URL(name, BASE).href;
const LIST = at('offline-assets.json');
const MODEL = 'mediapipe/pose_landmarker_lite.task';
const wasm = ['internal', 'nosimd_internal'].map(t => 'mediapipe/wasm/vision_wasm_' + t);
async function download(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const response = await fetch(url, {cache:'no-store', signal:ctrl.signal});
    if (response.status !== 200 || response.redirected) throw Error('Download failed');
    if (url !== BASE && /text\/html/.test(response.headers.get('content-type')||'')) throw Error('Asset not found');
    return response;
  } finally { clearTimeout(timer); }
}
async function paths(response) {
  const {version,assets} = await response.json();
  const required = [MODEL,'mediapipe/vision_bundle.js','manifest.webmanifest',...wasm.flatMap(x=>[x+'.js',x+'.wasm'])];
  if (version!==RELEASE || !Array.isArray(assets) || !required.every(x=>assets.includes(x))
    || !assets.some(x=>x.endsWith('.css')) || !assets.some(x=>x.startsWith('assets/') && x.endsWith('.js'))
    || !assets.every(x=>at(x).startsWith(BASE))) throw Error('Incomplete offline bundle');
  return assets.map(at);
}
async function saveShell(cache) {
  const shell=await download(BASE);
  if (!(await shell.clone().text()).includes('content="'+RELEASE+'"')) throw Error('Different version');
  await cache.put(BASE,shell);
}
async function prepare() {
  const cache=await caches.open(CACHE);
  const manifest=await download(LIST);
  const files=await paths(manifest.clone());
  await saveShell(cache);
  // Start the large model and WASM downloads together. A long transfer should
  // not prevent the smaller files from being stored, including on a retry.
  const queue=files.sort((a,b)=>Number(/\.(task|wasm)$/.test(b))-Number(/\.(task|wasm)$/.test(a)));
  async function saveNext() {
    while (queue.length) {
      const url=queue.shift();
      if(!await cache.match(url)) await cache.put(url,await download(url));
    }
  }
  await Promise.all(Array.from({length:4},saveNext));
  await cache.put(LIST,manifest);
}
self.addEventListener('install',event=>event.waitUntil(prepare().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  if (!['CHECK_OFFLINE','REPAIR_OFFLINE'].includes(event.data?.type)) return;
  event.waitUntil((async()=>{
    try {
      if(event.data.type==='REPAIR_OFFLINE') await prepare();
      const cache=await caches.open(CACHE);
      const urls=[BASE,...await paths(await cache.match(LIST))];
      const keys=new Set((await cache.keys()).map(req=>req.url));
      event.ports[0]?.postMessage({ready:urls.every(url=>keys.has(url)),version:RELEASE});
    } catch { event.ports[0]?.postMessage({ready:false,version:RELEASE}); }
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(BASE))return;
  const url=new URL(req.url);
  const shell=req.mode==='navigate' && (url.pathname===new URL(BASE).pathname || url.pathname===new URL('index.html',BASE).pathname);
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(shell ? BASE : req);
    if(cached) return cached;
    // Keep an already-open older tab functional while the new build takes over.
    if(!shell && req.url.startsWith(at('assets/'))) {
      const earlier=await caches.match(req);
      if(earlier) return earlier;
    }
    return fetch(req);
  })());
});

(function(){var e=`girya2-drive-v1`,t=`girya2-drive-v1`;function n(e){let t=/^G2\.(AKfy[A-Za-z0-9_-]{35,140})\.([a-f0-9]{64})$/.exec(e.trim());return t?{deployment:t[1],key:t[2]}:null}var r=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),e=>e.toString(16).padStart(2,`0`)).join(``);function i(){return{outbox:new Map,synced:new Map}}function a(e,n=!0){return new Promise((r,a)=>{let o=indexedDB.open(t,1);o.onupgradeneeded=()=>o.result.createObjectStore(`journal`),o.onerror=()=>a(o.error),o.onsuccess=()=>{let t=o.result,s=t.transaction(`journal`,n?`readwrite`:`readonly`),c=s.objectStore(`journal`),l=c.get(`state`),u;l.onsuccess=()=>{try{let t=l.result||i();u=e(t),n&&c.put(t,`state`)}catch(e){s.abort(),a(e)}},s.oncomplete=()=>{t.close(),r(u)},s.onabort=()=>{t.close(),a(s.error)}}})}function o(e){return{book:e.binding?.book,pending:e.outbox.size,last:e.last,error:e.error}}function s(){return a(o,!1)}async function c(e,t,i){if(!n(`G2.`+e.deployment+`.`+e.key))throw Error(`auth`);let a=new AbortController,o=()=>a.abort();if(i?.aborted)throw Error(`cancel`);i?.addEventListener(`abort`,o);let s=setTimeout(o,3e4);try{let n=r(),i=await fetch(`https://script.google.com/macros/s/`+e.deployment+`/exec`,{method:`POST`,credentials:`omit`,cache:`no-store`,redirect:`follow`,headers:{"Content-Type":`text/plain;charset=UTF-8`},referrerPolicy:`no-referrer`,body:JSON.stringify({v:1,key:e.key,nonce:n,rows:t}),signal:a.signal});if(!i.ok)throw Error(`retry`);let o=await i.json();if(o?.error===`auth`||o?.error===`invalid`)throw Error(o.error);if(o?.ok!==!0||o.v!==1||o.nonce!==n||o.accepted!==t.length||typeof o.book!=`string`||!/^[a-zA-Z0-9_-]{12,160}$/.test(o.book))throw Error(`retry`);return o.book}finally{clearTimeout(s),i?.removeEventListener(`abort`,o)}}async function l(e){for(;!e?.aborted;){let{binding:t,rows:n}=await a(e=>({binding:e.binding,rows:Array.from(e.outbox.values()).slice(0,50)}),!1);if(!t||!n.length)break;let r;try{await c(t,n,e)!==t.book&&(r=`auth`)}catch(e){let t=e.message;r=t===`auth`||t===`invalid`?t:`retry`}if(e?.aborted||!await a(e=>{if(e.binding?.generation!==t.generation||(e.error=r,r))return!1;e.last=Date.now();for(let t of n)e.synced.set(t.id,Math.max(t.rev,e.synced.get(t.id)||0)),e.outbox.get(t.id)?.rev===t.rev&&e.outbox.delete(t.id);return!0}))break}return s()}async function u(t){return navigator.locks?navigator.locks.request(e,()=>l(t)):l(t)}var d=globalThis;d.addEventListener(`sync`,t=>{t.tag===`girya2-drive-v1`&&t.waitUntil((async()=>{let t=await u();for(let t of await d.clients.matchAll({type:`window`}))t.postMessage({type:e});if(t.pending&&t.error===`retry`)throw Error(`Retry Google Drive upload`)})())})})();