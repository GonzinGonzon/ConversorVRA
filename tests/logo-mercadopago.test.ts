/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El logo de Mercado Pago llega sin editar.

   **Por qué existe esta prueba.** La hoja «LEER ANTES DE USAR» del kit oficial
   dice, de los SVG: «NO DEBE EDITARSE SU CONTENIDO». Y un SVG es texto: entra en
   cualquier limpieza automática sin que nadie lo note. Pasarle un optimizador a
   `assets/`, reemplazar el `<defs>` por atributos sueltos, «arreglarle» el
   `viewBox` o cambiarle un color para que combine son cambios que no rompen nada
   —el logo sigue dibujándose— y que igual violan el permiso con el que el kit se
   publica.

   Por eso lo que se fija es la huella del archivo entero. Si alguien lo toca, esto
   falla y dice por qué. Si Mercado Pago publica un kit nuevo y Gon lo actualiza,
   cambia el archivo y la huella en el mismo commit, que es como tiene que quedar
   asentado.

   Las huellas salen del kit «Logos Mercado Pago 2025», carpeta «Uso digital -
   RGB / SVGs», bajado el 09-12-2026 de mercadopago.com.ar/mp/logo-oficial. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APORTES } from '../src/config/espinal';

const DEL_KIT: Readonly<Record<string, string>> = {
  'MP_RGB_HANDSHAKE_color_horizontal.svg':
    '91eebaceaf93eeddf67b3a157b3fb9e2d0f741f2ca69ff4d8bb131a7e43aa6d4',
  'MP_RGB_HANDSHAKE_pluma_horizontal.svg':
    '5e7dc22254d2c4331328d3c4d17a37195ce53cc9fa11091ebb0592b57005d69d',
};

const leer = (nombre: string): Buffer =>
  readFileSync(new URL(`../assets/mercadopago/${nombre}`, import.meta.url));

describe('los archivos del logo', () => {
  for (const [nombre, huella] of Object.entries(DEL_KIT)) {
    it(`${nombre} es el del kit, sin una coma de diferencia`, () => {
      expect(createHash('sha256').update(leer(nombre)).digest('hex')).toBe(huella);
    });
  }

  it('son los dos, y son distintos entre sí', () => {
    /* Uno es todo blanco y el otro lleva el nombre en azul marino. Copiar el mismo
       archivo dos veces dejaría un tema sin logo visible y nadie lo notaría hasta
       mirar ese tema. */
    const [a, b] = Object.keys(DEL_KIT).map((n) => leer(n).toString('utf8'));
    expect(a).not.toBe(b);
  });

  it('el blanco no trae color y el de color sí', () => {
    const pluma = leer('MP_RGB_HANDSHAKE_pluma_horizontal.svg').toString('utf8');
    const color = leer('MP_RGB_HANDSHAKE_color_horizontal.svg').toString('utf8');
    const colores = (s: string) => [...new Set(s.match(/fill:\s*#[0-9a-fA-F]{3,6}/g) ?? [])];
    expect(colores(pluma)).toEqual(['fill: #fff']);
    expect(colores(color).length).toBeGreaterThan(1);
  });

  it('son los de uso digital, no los de imprenta', () => {
    /* El kit trae los mismos logos en CMYK, para folletería. En una pantalla, un
       CMYK se ve apagado. El propio kit dice cuál va en páginas web. */
    for (const nombre of Object.keys(DEL_KIT)) {
      expect(nombre).toContain('RGB');
      expect(nombre).not.toContain('CMYK');
    }
  });
});

describe('cómo los usa la app', () => {
  it('el botón tiene los dos, uno por tema', () => {
    expect(APORTES.logoMercadoPago.color).toBeTruthy();
    expect(APORTES.logoMercadoPago.pluma).toBeTruthy();
    expect(APORTES.logoMercadoPago.color).not.toBe(APORTES.logoMercadoPago.pluma);
  });

  it('ninguno sale de la red: son archivos del paquete', () => {
    /* Regla 2: nada de pedidos a terceros en tiempo de ejecución. Un `src` que
       empiece con http es el CDN de Mercado Pago, y eso no va. */
    for (const src of Object.values(APORTES.logoMercadoPago)) {
      expect(src).not.toMatch(/^https?:/);
    }
  });
});
