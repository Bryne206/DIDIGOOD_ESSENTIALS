/* Lets the shop open without a connection.
   Pages, styles and scripts come from the network whenever there is one, so a new version shows at once.
   Prices, stock, orders, sign-in and the dashboard are never kept here. */
const CACHE = 'didigood-1';
const SHELL = [
    '/', '/products.html', '/account.html', '/didigood.css',
    '/didigood.js', '/products.js', '/account.js', '/shop.js', '/ui.js', '/app.js', '/launch.js', '/suds.js',
    '/app.webmanifest',
    '/assets/fonts/montserrat-latin-wght-normal.woff2', '/assets/fonts/montserrat-latin-ext-wght-normal.woff2',
    '/assets/fonts/hanken-grotesk-latin-wght-normal.woff2', '/assets/fonts/hanken-grotesk-latin-ext-wght-normal.woff2',
    '/assets/images/logo.webp', '/assets/images/drop.webp', '/assets/images/icon.png',
    '/assets/images/hand-sanitizer.webp', '/assets/images/concentrated-bleach.webp', '/assets/images/toilet-cleaner.webp',
];

addEventListener('install', e => {
    skipWaiting();
    e.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })))));
});

addEventListener('activate', e => e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await clients.claim();
})()));

addEventListener('fetch', e => {
    const { pathname, origin } = new URL(e.request.url);
    if (e.request.method !== 'GET' || origin !== location.origin || /^\/(api\/|admin)/.test(pathname)) return;
    const key = pathname === '/index.html' ? '/' : pathname; // ?category= and the like open the same page

    const fresh = fetch(e.request).then(async res => {
        if (res.status === 200 && !res.redirected) {
            const copy = res.clone();
            await caches.open(CACHE).then(cache => cache.put(key, copy)).catch(() => { /* storage is full */ });
        }
        return res;
    });
    const kept = () => caches.match(key);

    if (pathname.startsWith('/assets/')) {
        // Pictures and fonts: show the kept one now, refresh it for next time
        e.waitUntil(fresh.catch(() => {}));
        e.respondWith(kept().then(found => found ?? fresh));
    } else {
        e.respondWith(fresh.catch(async err => {
            const found = await kept();
            if (found) return found;
            throw err;
        }));
    }
});
