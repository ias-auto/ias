/* IAS — lucrătorul care ține aplicația pornită și fără internet.
   La fiecare versiune nouă se schimbă numele depozitului de mai jos, vechiul
   depozit se șterge, iar telefonul preia noua versiune la următoarea pornire. */
const CACHE = 'ias-v2.72.11.8';
const ASSETS = ['./', './index.html', './manifest.json', './icon.png', './icon-192.png'];

/* Cât așteaptă pornirea după internet, când semnalul e slab, înainte să deschidă
   ce are pe telefon. Versiunea nouă se descarcă mai departe, în fundal. */
const RABDARE = 4000;

/* Ține minte un răspuns, dar numai dacă e bun: o pagină de eroare a site-ului
   (404, 503) nu are voie să ia locul aplicației. */
const tine = (cheie, res) => res.ok
  ? caches.open(CACHE).then((c) => c.put(cheie, res)).catch(() => {})
  : Promise.resolve();

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // Direct de pe site, nu din memoria browserului: acolo pagina veche mai stă
      // până la zece minute și s-ar fi salvat ea sub numele versiunii noi.
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;

  // GSAP, biblioteca de animații, vine de pe un CDN. O ținem minte aici, ca
  // mișcarea să meargă și fără semnal. Dacă n-a apucat să vină niciodată,
  // aplicația pornește oricum — doar fără ea.
  if (req.method === 'GET' && req.url.indexOf('cdnjs.cloudflare.com/ajax/libs/gsap/') !== -1) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        e.waitUntil(tine(req, res.clone()));
        return res;
      }))
    );
    return;
  }

  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Fișierul de licențe se ia mereu proaspăt din rețea, niciodată din memorie —
  // altfel o prelungire făcută de proprietar n-ar ajunge la telefon. Dacă nu e
  // semnal, cererea eșuează și aplicația se descurcă cu ce știe salvat.
  if (new URL(req.url).pathname.endsWith('licente.json')) {
    e.respondWith(fetch(req));
    return;
  }

  // Pagina în sine: încercăm întâi internetul, ca o versiune nouă urcată de tine
  // să fie preluată imediat; fără semnal, cu semnal prea slab sau cu site-ul în
  // eroare, servim ce avem salvat.
  if (req.mode === 'navigate') {
    // Doar aplicația se ține minte ca aplicație. Altă pagină de pe site — cea
    // pe care elevii își aleg programul, de pildă — se cere normal: altfel,
    // dacă o deschideai pe telefonul tău, se salva peste aplicație, iar fără
    // semnal IAS pornea ca pagina elevului.
    const pagina = new URL(req.url).pathname.split('/').pop();
    if (pagina !== '' && pagina !== 'index.html') return;
    const salvata = () => caches.match('./index.html').then((r) => r || caches.match('./'));
    const net = fetch(req);
    e.waitUntil(net.then((res) => tine('./index.html', res.clone())).catch(() => {}));
    const rabdare = new Promise((gata) => setTimeout(gata, RABDARE));
    e.respondWith(
      Promise.race([net.catch(() => null), rabdare]).then((res) => {
        // o mutare a site-ului la altă adresă (opaqueredirect) o urmează browserul
        if (res && (res.ok || res.type === 'opaqueredirect')) return res;
        return salvata().then((r) => r || res || net);
      })
    );
    return;
  }

  // Restul (iconițe, manifest, mașinile): din memorie, rapid, cu împrospătare în
  // fundal. Fișierele cerute cu numărul versiunii în adresă nu se mai schimbă,
  // deci nu se mai descarcă a doua oară.
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit && /[?&]v=/.test(req.url)) return hit;
      const net = fetch(req).then((res) => {
        const copie = res.clone();
        return hit ? tine(req, copie).then(() => res) : (e.waitUntil(tine(req, copie)), res);
      });
      if (!hit) return net;
      e.waitUntil(net.catch(() => {}));
      return hit;
    })
  );
});
