import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

/* La version sale del package.json y no de una constante escrita a mano: el informe
   la declara y tiene que ser la de verdad (docs/01 9). */
const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

/* Politica de seguridad de contenido estricta (regla 2 de CLAUDE.md: ningun pedido
   a terceros en tiempo de ejecucion). Se inyecta solo en el build: el servidor de
   desarrollo necesita estilos en linea y un websocket para recargar.

   El <meta> es lo unico que viaja con los archivos. Las cabeceras HTTP las pone
   quien aloja: en espinal.com.ar las pone el portal, y quien publique su propia
   copia tiene que ponerlas el (SECURITY.md dice cuales). Por eso el <meta> lleva
   la politica entera aunque el navegador le ignore frame-ancestors: si nadie puso
   la cabecera, es lo unico que queda. */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/* El service worker: guarda la app en el dispositivo para que abra sin conexión.

   La lista de archivos se arma en el build y no a mano: los nombres llevan huella
   («index-CwuRmCMb.js») y una lista escrita a mano quedaría vieja en el primer
   cambio. Guarda la APP, nunca los archivos de la persona: no hay a dónde
   mandarlos (regla 1 de CLAUDE.md).

   Solo responde pedidos GET del mismo origen. Un pedido a otro dominio ni se mira,
   que es lo que corresponde a una app que no habla con nadie (regla 2). */
const serviceWorker = (version: string, archivos: readonly string[]): string => `/* Generado en el build. No editar a mano. */
const CACHE = 'app-v${version}';
const ARCHIVOS = ${JSON.stringify(['./', ...archivos], null, 2)};

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ARCHIVOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  if (pedido.method !== 'GET') return;
  if (new URL(pedido.url).origin !== self.location.origin) return;
  /* Navegar siempre devuelve la portada guardada: la app es de una sola página y
     así abre sin conexión aunque el enlace traiga cualquier ruta. */
  if (pedido.mode === 'navigate') {
    e.respondWith(caches.match('./').then((r) => r || fetch(pedido)));
    return;
  }
  e.respondWith(caches.match(pedido).then((r) => r || fetch(pedido)));
});
`;

/** Los archivos de `public/`, que se copian al build sin pasar por el paquete. */
function archivosPublicos(dir = 'public', prefijo = ''): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivosPublicos(ruta, `${prefijo}${nombre}/`);
    return [`${prefijo}${nombre}`];
  });
}

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  build: {
    target: 'es2022',
    sourcemap: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        /* pdf-lib en su propio archivo y con su propio nombre. Se carga sola, con
           un import dinamico, recien cuando alguien pide el informe: pesa mas que
           toda la app junta. Sin esto el trozo sale llamado «es», por el nombre
           interno del paquete, y se confunde con el diccionario «es-AR». */
        manualChunks: (id: string) =>
          id.includes('node_modules/pdf-lib') ? 'pdf-lib' : undefined,
      },
    },
  },
  plugins: [
    {
      name: 'service-worker',
      apply: 'build',
      writeBundle(opciones, paquete) {
        const dir = opciones.dir ?? 'dist';
        const delPaquete = Object.keys(paquete).filter((n) => !n.endsWith('.map'));
        const archivos = [...delPaquete, ...archivosPublicos()].sort();
        writeFileSync(join(dir, 'sw.js'), serviceWorker(version, archivos), 'utf8');
      },
    },
    {
      name: 'csp-en-el-build',
      apply: 'build',
      transformIndexHtml(html) {
        return {
          html,
          tags: [
            {
              tag: 'meta',
              attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
              injectTo: 'head-prepend',
            },
          ],
        };
      },
    },
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
