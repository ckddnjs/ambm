const CACHE = 'ambm-v135';
const STATIC = [
  '/',
  '/index.html',
  '/app.css',
  '/core.js',
  '/dashboard.js',
  '/feed.js',
  '/register.js',
  '/analysis.js',
  '/skillgrade.js',
  '/skillgrade-data.js',
  '/admin.js',
  '/community.js',
  '/tournament.js',
  '/balance.js',
  '/settings.js',
  '/utils.js',
  '/stockmarket.js',
  '/craft.js',
  '/logo.js',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/header-logo.png'
];

/* stale-while-revalidate: 캐시 있으면 즉시 반환(빠른 실행) + 백그라운드에서 최신본 갱신.
   오프라인이면 캐시 사용, 캐시도 없으면 fallback. */
function staleWhileRevalidate(request, fallbackPath){
  return caches.open(CACHE).then(cache =>
    cache.match(request).then(cached => {
      const network = fetch(request).then(res => {
        if (res && res.ok) cache.put(request, res.clone());
        return res;
      }).catch(() => cached || (fallbackPath ? cache.match(fallbackPath) : Response.error()));
      return cached || network;
    })
  );
}
const API_CACHE = 'ambm-api-v1';

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(STATIC.map(u => new Request(u, {cache:'reload'}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE && k !== API_CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const isLocal = url.hostname === location.hostname;
  const isSupabase = url.hostname.includes('supabase.co');
  const isNavigation = e.request.mode === 'navigate';

  // OAuth 승인 화면은 인증 요청 상태를 포함하므로 앱 셸 캐시를 사용하지 않는다.
  if (isLocal && url.pathname.startsWith('/oauth/')) {
    e.respondWith(fetch(e.request));
    return;
  }

  // ⚠️ Supabase auth 요청은 절대 캐시하지 않음 (로그아웃 방지)
  if (isSupabase && (url.pathname.includes('/auth/') || url.pathname.includes('/token'))) {
    e.respondWith(fetch(e.request));
    return;
  }

  // 후생동TV 안에 끼워 넣은 화면(?embed=hsdtv)은 최신본 우선 — 저장본을 먼저 쓰면 업데이트가 한 박자 늦게 보인다.
  // 오프라인이면 저장본으로 대체 (2026-10-05)
  if (isNavigation && url.searchParams.get('embed') === 'hsdtv') {
    e.respondWith(fetch(e.request).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('/index.html', copy)); }   // 복제는 응답을 넘기기 전에
      return res;
    }).catch(() => caches.match('/index.html')));
    return;
  }

  // 앱 셸(navigation) — 캐시 즉시 표시 후 백그라운드 갱신 (검정화면 최소화)
  if (isNavigation || (isLocal && (url.pathname === '/' || url.pathname.endsWith('.html')))) {
    e.respondWith(staleWhileRevalidate(e.request, '/index.html'));
    return;
  }

  // 로컬 JS/CSS — 캐시 즉시 표시 후 백그라운드 갱신
  if (isLocal && (url.pathname.endsWith('.js') || url.pathname.endsWith('.css'))) {
    e.respondWith(staleWhileRevalidate(e.request));
    return;
  }

  // 이미지
  const isImg = isLocal && /\.(png|webp|jpg|jpeg|gif|svg)$/.test(url.pathname);
  const isExternalImg = isSupabase && url.pathname.includes('/storage/');
  if (isImg || isExternalImg) {
    e.respondWith(
      caches.match(e.request).then(cached => {
        if (cached) return cached;
        return fetch(e.request).then(res => {
          if (res.ok) { const clone=res.clone(); caches.open(CACHE).then(c=>c.put(e.request,clone)); }
          return res;
        }).catch(() => new Response('', {status:404}));
      })
    );
    return;
  }

  // Supabase API (auth 제외한 GET만 캐시)
  if (isSupabase && e.request.method === 'GET') {
    e.respondWith(
      fetch(e.request)
        .then(res => { if(res.ok){const clone=res.clone();caches.open(API_CACHE).then(c=>c.put(e.request,clone));} return res; })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  e.respondWith(fetch(e.request).catch(() => new Response('', {status:503})));
});
