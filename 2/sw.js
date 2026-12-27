// Each release is activated only after all assets, including both camera engines, arrive.
const RELEASE = 'af76b0c4ea164390';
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
