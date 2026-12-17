/**
 * 邾城街鞋店 · 离线秒开缓存脚本 (Service Worker)
 * 核心作用：
 * 1. 首次打开后自动缓存网页本体到手机本地，后续点桌面图标 0.2 秒秒开，绕开 github.io 波动。
 * 2. 采用“本地秒开 + 后台静默更新”策略，联网时自动后台拉取最新版。
 * 3. 严格放行所有 Supabase 数据库与天气接口请求，绝不干扰云端记账和实时同步。
 */

const CACHE_NAME = 'zhucheng-shoe-store-v52';
const APP_SHELL_URLS = ['./', './index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // 跨域请求（Supabase、Open-Meteo 天气接口等）全部直接放行
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const isNav =
        req.mode === 'navigate' ||
        url.pathname.endsWith('/') ||
        url.pathname.endsWith('/index.html');

      let cached = await cache.match(req, { ignoreSearch: true });
      if (!cached && isNav) {
        cached =
          (await cache.match('./index.html', { ignoreSearch: true })) ||
          (await cache.match('./', { ignoreSearch: true }));
      }

      const networkPromise = fetch(req.url, { cache: 'no-cache' })
        .then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            cache.put(req.url, networkRes.clone()).catch(() => {});
            if (isNav) {
              cache.put('./index.html', networkRes.clone()).catch(() => {});
            }
          }
          return networkRes;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const netRes = await networkPromise;
      if (netRes) return netRes;

      return new Response(
        '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:sans-serif;text-align:center;padding:56px 20px;color:#111827;background:#F3F4F6;"><h2>📶 网络暂时不稳定</h2><p style="color:#6B7280;margin:12px 0 24px;">首次打开需要联网缓存页面，请稍等几秒后重试。</p><button onclick="location.reload()" style="padding:12px 26px;font-size:16px;font-weight:800;background:#059669;color:#fff;border:none;border-radius:12px;">🔄 重新加载</button></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    })()
  );
});
