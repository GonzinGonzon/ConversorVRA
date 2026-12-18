/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* M7: lo que hace falta para publicar, verificado desde el repositorio.

   Son pruebas de archivos, no de funciones: un manifiesto roto, un ícono que no
   está o unos términos que existen en un solo idioma no los agarra ningún tipo. */

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parsear } from '../src/app/guia';
import { NOMBRE } from '../src/config/app';

const leer = (f: string): string => readFileSync(f, 'utf8');

describe('el manifiesto de la app instalable', () => {
  const manifiesto = JSON.parse(leer('public/manifest.webmanifest')) as Record<string, unknown>;

  /* El nombre vive en `src/config/app.ts` y de ahí lo toman la cabecera, el
     informe y la bitácora. El manifiesto y el título del HTML son archivos y no
     pueden importarlo, así que lo que los ata es esta prueba: si el nombre cambia
     en un lado y no en el otro, falla acá (D-144). */
  it('se llama como la app, en el manifiesto y en el título del HTML', () => {
    expect(manifiesto.name).toBe(NOMBRE);
    expect(leer('index.html')).toContain(`<title>${NOMBRE}</title>`);
    // el nombre corto entra en el ícono del escritorio: va la primera palabra
    expect(manifiesto.short_name).toBe(NOMBRE.split(' ')[0]);
  });

  it('tiene lo que pide el navegador para ofrecer instalarla', () => {
    expect(manifiesto.name).toBeTruthy();
    expect(manifiesto.start_url).toBe('./');
    expect(manifiesto.scope).toBe('./');
    expect(manifiesto.display).toBe('standalone');
  });

  it('declara íconos de 192 y 512, y los archivos están', () => {
    const iconos = manifiesto.icons as { src: string; sizes: string; purpose?: string }[];
    const tamanios = new Set(iconos.map((i) => i.sizes));
    expect(tamanios.has('192x192')).toBe(true);
    expect(tamanios.has('512x512')).toBe(true);
    // uno maskable: sin eso Android recorta el ícono como puede
    expect(iconos.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const i of iconos) {
      expect(existsSync(`public/${i.src.replace('./', '')}`), `falta ${i.src}`).toBe(true);
    }
  });

  it('los íconos son PNG del tamaño que dicen', () => {
    for (const [archivo, lado] of [
      ['public/icono-192.png', 192],
      ['public/icono-512.png', 512],
      // el maskable es su propio archivo: el escudo va al 78 % sobre el papel de
      // la marca, porque la mascara circular de Android le comeria la palabra
      ['public/icono-512-mask.png', 512],
    ] as const) {
      const b = readFileSync(archivo);
      expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(b.readUInt32BE(16)).toBe(lado); // ancho, dentro del IHDR
      expect(b.readUInt32BE(20)).toBe(lado); // alto
    }
  });

  it('el html enlaza el manifiesto y el ícono', () => {
    const html = leer('index.html');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('manifest.webmanifest');
    expect(html).toContain('icono-192.png');
  });
});

describe('los términos de uso', () => {
  const idiomas = ['es-AR', 'en', 'pt-BR'] as const;
  const secciones = (i: (typeof idiomas)[number]) => parsear(leer(`content/legal/${i}.md`));

  it('las mismas secciones, en el mismo orden, en los tres idiomas', () => {
    const base = secciones('es-AR').map((s) => s.id);
    expect(base.length).toBeGreaterThan(5);
    for (const i of idiomas) {
      expect(secciones(i).map((s) => s.id), `${i} no coincide`).toEqual(base);
    }
  });

  it('ninguna sección queda vacía y todas tienen título', () => {
    for (const i of idiomas) {
      for (const s of secciones(i)) {
        expect(s.titulo.length, `${i} · ${s.id} sin título`).toBeGreaterThan(2);
        expect(s.bloques.length, `${i} · ${s.id} sin texto`).toBeGreaterThan(0);
      }
    }
  });

  /* Las cuatro cosas que los términos tienen que decir sí o sí (docs/01 §10 y §11):
     que no asesora, que no hay garantía, que el archivo no sale del dispositivo y
     que la licencia del código no licencia la marca. */
  it('están las secciones que exige docs/01', () => {
    const ids = secciones('es-AR').map((s) => s.id);
    for (const id of ['que-hace', 'sin-garantias', 'privacidad', 'licencias', 'marca']) {
      expect(ids, `falta la sección ${id}`).toContain(id);
    }
  });
});

describe('seguridad', () => {
  it('SECURITY.md dice cómo avisar en privado', () => {
    const t = leer('SECURITY.md').toLowerCase();
    expect(t).toContain('security');
    expect(t).toContain('privado');
    expect(t).toContain('no abras un issue público');
  });
});
