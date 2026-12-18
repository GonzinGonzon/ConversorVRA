/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué fija esta prueba: que cada build estrene caché, y que dos builds iguales
   compartan el suyo.

   El error que le da origen (P-75). El nombre del caché era `app-v${version}`, con
   la versión del `package.json`, que no se toca en cada publicación. El `activate`
   borra todo caché cuyo nombre no sea el actual, así que con un nombre fijo no
   borraba nunca nada: los archivos del build nuevo se sumaban a los del viejo. No
   se notaba —la app seguía andando— y se medía solo mirando el caché de alguien que
   ya la tenía: 29 entradas para un build de 28, con dos `index-*.js` adentro.

   Las dos mitades importan igual. Si el nombre no cambia cuando cambia un archivo,
   vuelve la fuga. Y si cambia cuando no cambió nada, cada compilación obliga a
   bajar la app entera de nuevo, que es peor para quien la usa en el lote. */
import { describe, expect, it } from 'vitest';
import { serviceWorker } from '../vite.config';

const BUILD = [
  'assets/index-AAAAAAAA.js',
  'assets/index-BBBBBBBB.css',
  'icono-192.png',
  'manifest.webmanifest',
];

const nombreDelCache = (fuente: string): string => {
  const m = /const CACHE = '([^']+)'/.exec(fuente);
  if (!m) throw new Error('el service worker no declara un nombre de caché');
  return m[1] as string;
};

describe('el nombre del caché sale del contenido del build', () => {
  it('el mismo build da el mismo nombre: compilar dos veces no hace bajar la app', () => {
    expect(nombreDelCache(serviceWorker('0.0.1', BUILD))).toBe(
      nombreDelCache(serviceWorker('0.0.1', BUILD)),
    );
  });

  it('un archivo con otra huella da otro nombre, que es lo que borra el build viejo', () => {
    const otro = [...BUILD.slice(1), 'assets/index-CCCCCCCC.js'];
    expect(nombreDelCache(serviceWorker('0.0.1', otro))).not.toBe(
      nombreDelCache(serviceWorker('0.0.1', BUILD)),
    );
  });

  it('un archivo de más también lo cambia', () => {
    expect(nombreDelCache(serviceWorker('0.0.1', [...BUILD, 'nuevo.png']))).not.toBe(
      nombreDelCache(serviceWorker('0.0.1', BUILD)),
    );
  });

  it('no alcanza con la versión del package.json: esa es la que no cambiaba', () => {
    /* Si alguien vuelve a `app-v${version}`, esto falla. */
    expect(nombreDelCache(serviceWorker('0.0.1', BUILD))).not.toBe('app-v0.0.1');
    expect(nombreDelCache(serviceWorker('0.0.1', BUILD))).toMatch(/^app-v0\.0\.1-[0-9a-f]{12}$/);
  });

  it('la versión sigue a la vista, para saber qué hay guardado', () => {
    expect(nombreDelCache(serviceWorker('9.9.9', BUILD))).toContain('9.9.9');
  });
});

describe('lo que el service worker guarda', () => {
  it('la portada y todos los archivos del build, sin repetir', () => {
    const fuente = serviceWorker('0.0.1', BUILD);
    const lista = JSON.parse(
      /const ARCHIVOS = (\[[\s\S]*?\]);/.exec(fuente)?.[1] ?? '[]',
    ) as string[];
    expect(lista[0]).toBe('./');
    expect(lista).toEqual(['./', ...BUILD]);
    expect(new Set(lista).size).toBe(lista.length);
  });

  it('borra los demás cachés al activarse, que es lo que cierra la fuga', () => {
    /* El `activate` corre recién cuando el `addAll` del `install` terminó: el viejo
       se borra con el nuevo ya completo. Si alguien saca este filtro, el nombre
       nuevo por build deja de servir para nada. */
    const fuente = serviceWorker('0.0.1', BUILD);
    expect(fuente).toContain('k !== CACHE');
    expect(fuente).toContain('caches.delete(k)');
    expect(fuente.indexOf('addEventListener(\'install\'')).toBeLessThan(
      fuente.indexOf('addEventListener(\'activate\''),
    );
  });
});

/* ==================== el relevo lo decide la persona ==================== */

describe('la version nueva espera en vez de tomar el control sola', () => {
  /* **Por que hace falta esta prueba** (D-207). El `install` llamaba a
     `skipWaiting()`, asi que el service worker nuevo entraba de una: borraba el
     cache viejo y dejaba a la pagina abierta corriendo codigo cuyos trozos que se
     cargan solos —pdf-lib para el informe, el diccionario del idioma— ya no estaban
     ni en el cache ni en el servidor. Medido el 17-12-2026 con dos builds: publicada
     una version nueva, el `index-*.js` de la anterior da 404.

     Quien tocara «descargar el informe» justo despues de una publicacion se quedaba
     sin informe. Si alguien vuelve a poner `skipWaiting()` en el `install`, vuelve
     eso, y es de los errores que no se ven probando: hace falta publicar dos veces
     con alguien usandola en el medio. */
  const fuente = serviceWorker('0.0.1', BUILD);

  it('el install no toma el control: baja la version y espera', () => {
    const install = fuente.slice(
      fuente.indexOf("addEventListener('install'"),
      fuente.indexOf("addEventListener('message'"),
    );
    expect(install).toContain('addAll(ARCHIVOS)');
    expect(install).not.toContain('skipWaiting');
  });

  it('solo toma el control cuando la app se lo pide', () => {
    expect(fuente).toContain("addEventListener('message'");
    expect(fuente).toContain('TOMA_EL_CONTROL');
    expect(fuente).toContain('self.skipWaiting()');
    /* el unico skipWaiting del archivo es el del mensaje */
    expect(fuente.split('skipWaiting').length - 1).toBe(1);
  });

  it('navegar se sigue respondiendo desde el cache: esto se usa sin señal', () => {
    expect(fuente).toContain("caches.match('./')");
  });
});
