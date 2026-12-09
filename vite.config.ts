import { createHash } from 'node:crypto';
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
export const serviceWorker = (version: string, archivos: readonly string[]): string => {
  const lista = ['./', ...archivos];
  /* El nombre del cache sale del contenido del build y no de la version escrita a
     mano en el package.json (P-75).

     Con un nombre fijo, el `activate` -que borra todo cache que no se llame como el
     actual- no tenia nunca nada que borrar: los archivos del build nuevo se SUMABAN
     a los del viejo, y el cache crecia en cada publicacion, en el dispositivo de la
     persona. Medido sobre el sitio vivo el 09-12-2026: 29 entradas para un build de
     28, con dos `index-*.js` adentro.

     La huella sale de la lista de archivos, que ya lleva la huella de cada uno: si
     cambia cualquier archivo, cambia el nombre del cache. Y es la misma lista para
     el mismo build, asi que compilar dos veces sin tocar nada no obliga a volver a
     bajar la app.

     El orden lo da el ciclo del service worker y es el que importa: `activate` corre
     recien cuando el `addAll` del `install` termino, asi que el cache viejo se borra
     con el nuevo ya completo. Nunca antes, que dejaria a alguien sin la app. */
  const huella = createHash('sha256').update(lista.join('\n')).digest('hex').slice(0, 12);
  return `/* Generado en el build. No editar a mano. */
const CACHE = 'app-v${version}-${huella}';
const ARCHIVOS = ${JSON.stringify(lista, null, 2)};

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
};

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
