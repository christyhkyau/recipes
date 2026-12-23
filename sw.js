// Offline copies of this site's files (see scripts/build_site.py).
// URLs with ?v= never change content (a new build uses a new v), so they come
// from the copy first. Everything else (the page, key.json) tries the network
// for up to 4 seconds, then falls back to the copy.
const CACHE = atob('Y29va2lkb28tYXJjaGl2ZQ==');   // the cache name this site has always used
const SCOPE = self.registration.scope;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// A redirected response can't answer a page load; hand back a plain copy.
const plain = res => res.redirected
  ? new Response(res.body, {status: res.status, statusText: res.statusText, headers: res.headers})
  : res;

async function copyFirst(req){
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req.url, res.clone()).catch(() => {});
  return res;
}

async function networkFirst(req){
  const cache = await caches.open(CACHE);
  const copy = async () => {
    const hit = (await cache.match(req.url)) ||
      (req.mode === 'navigate' ? await cache.match(SCOPE) : undefined);
    return hit && req.mode === 'navigate' ? plain(hit) : hit;
  };
  return new Promise(resolve => {
    let done = false;
    const finish = res => { if (res && !done) { done = true; resolve(res); } };
    const slow = setTimeout(() => copy().then(finish), 4000);
    fetch(req).then(async res => {
      clearTimeout(slow);
      if (res.ok) await cache.put(req.url, res.clone()).catch(() => {});
      finish(plain(res));
    }).catch(async () => {
      clearTimeout(slow);
      finish((await copy()) || Response.error());
    });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return;
  e.respondWith(new URL(req.url).searchParams.has('v') ? copyFirst(req) : networkFirst(req));
});
