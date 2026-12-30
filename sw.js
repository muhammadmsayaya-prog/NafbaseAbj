/**
 * NAFBASE SCHOOLS ABJ — Service Worker
 * Public static shell only. Never caches Firebase Auth, Firestore, Storage, or private data.
 * Relative paths support GitHub Pages: https://muhammadmsayaya-prog.github.io/NafbaseAbj/
 */
'use strict';

const CACHE_NAME = 'nafbase-static-v1';

const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png'
];

function isSensitive(url) {
  const u = String(url);
  return (
    /googleapis\.com/i.test(u) ||
    /gstatic\.com/i.test(u) ||
    /firebaseio\.com/i.test(u) ||
    /firebasestorage\.googleapis\.com/i.test(u) ||
    /identitytoolkit\.googleapis\.com/i.test(u) ||
    /securetoken\.googleapis\.com/i.test(u) ||
    /firestore\.googleapis\.com/i.test(u) ||
    /google-analytics\.com/i.test(u) ||
    /googletagmanager\.com/i.test(u)
  );
}

function isSameOrigin(url) {
  try {
    return new URL(url, self.location.href).origin === self.location.origin;
  } catch (e) {
    return false;
  }
}

function isNavigation(request) {
  if (request.mode === 'navigate') return true;
  if (request.method !== 'GET') return false;
  const accept = request.headers.get('accept') || '';
  return accept.indexOf('text/html') !== -1;
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        PRECACHE.map(function (url) {
          return fetch(url, { cache: 'no-cache' })
            .then(function (res) {
              if (res && res.ok) return cache.put(url, res);
            })
            .catch(function () {});
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME && key.indexOf('nafbase-') === 0) {
            return caches.delete(key);
          }
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  if (isSensitive(request.url)) return;

  if (isNavigation(request)) {
    event.respondWith(
      fetch(request)
        .then(function (network) {
          if (network && network.ok) {
            var copy = network.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put('./index.html', copy);
            }).catch(function () {});
          }
          return network;
        })
        .catch(function () {
          return caches.match('./index.html').then(function (cached) {
            if (cached) return cached;
            return caches.match('./').then(function (root) {
              if (root) return root;
              return new Response(
                '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px">' +
                '<h1>NAFBASE SCHOOLS ABJ</h1>' +
                '<p>You are offline. Connect to the internet to sign in and load school data.</p>' +
                '</body></html>',
                { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
              );
            });
          });
        })
    );
    return;
  }

  if (!isSameOrigin(request.url)) return;

  event.respondWith(
    fetch(request)
      .then(function (network) {
        if (network && network.ok) {
          var copy = network.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy);
          }).catch(function () {});
        }
        return network;
      })
      .catch(function () {
        return caches.match(request).then(function (cached) {
          if (cached) return cached;
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
      })
  );
});
