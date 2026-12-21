/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Criterio de aceptacion de M0: un test falla si falta una clave en algun idioma
   o si cambian los marcadores. Lee los JSON del disco a proposito, no por el modulo:
   asi tambien cubre un archivo mal formado. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { IDIOMAS, idiomaSugerido, interpolar, type Idioma } from '../src/i18n/index';
import { porcentajeCorto } from '../src/i18n/formato';
import { CONFIG } from '../src/config/app';

const dic = (idioma: Idioma): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../i18n/${idioma}.json`, import.meta.url), 'utf8'));

const marcadores = (texto: string): string[] =>
  [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();

const RESPALDO: Idioma = 'es-AR';
const base = dic(RESPALDO);
const otros = IDIOMAS.filter((i) => i !== RESPALDO);

/** El texto crudo del archivo, para ver lo que `JSON.parse` ya descartó. */
const crudo = (idioma: Idioma): string =>
  readFileSync(new URL(`../i18n/${idioma}.json`, import.meta.url), 'utf8');

describe('ninguna clave está escrita dos veces', () => {
  /* **Por qué hace falta esta prueba.** `JSON.parse` acepta una clave repetida y
     se queda con la última, en silencio. Las demás pruebas de este archivo leen
     el diccionario ya parseado, así que para ellas la primera definición no
     existe: la paridad entre idiomas da bien y los marcadores también.

     Pasó de verdad. `fL08T` y `fL08D` quedaron definidas dos veces en los tres
     idiomas: primero el texto de la regla L08 —que es la de los huecos del
     límite y pasa {n} y {lot}— y después un texto de vértices que ninguna regla
     usa. Ganaba el segundo, así que un hallazgo que bloquea la entrega mostraba
     el título equivocado y un «{max}» crudo en pantalla, porque la regla nunca
     manda esa variable. Nada lo agarraba. */
  for (const idioma of IDIOMAS) {
    it(`${idioma}: ninguna clave repetida`, () => {
      const claves = [...crudo(idioma).matchAll(/^ {2}"([^"]+)":/gm)].map((m) => m[1] as string);
      const vistas = new Set<string>();
      const repetidas = claves.filter((k) => (vistas.has(k) ? true : (vistas.add(k), false)));
      expect([...new Set(repetidas)], `claves repetidas en ${idioma}`).toEqual([]);
      // y la cuenta de claves del archivo coincide con la del diccionario parseado
      expect(vistas.size).toBe(Object.keys(dic(idioma)).length);
    });
  }
});

describe('paridad de los tres idiomas', () => {
  it('es-AR tiene claves', () => {
    expect(Object.keys(base).length).toBeGreaterThan(0);
  });

  for (const idioma of otros) {
    describe(idioma, () => {
      const d = dic(idioma);

      it('no le falta ninguna clave de es-AR', () => {
        const faltan = Object.keys(base).filter((k) => !(k in d));
        expect(faltan, `claves que faltan en ${idioma}`).toEqual([]);
      });

      it('no tiene claves que es-AR no tenga', () => {
        const sobran = Object.keys(d).filter((k) => !(k in base));
        expect(sobran, `claves de sobra en ${idioma}`).toEqual([]);
      });

      it('usa los mismos marcadores que es-AR en cada clave', () => {
        const distintas: string[] = [];
        for (const [k, v] of Object.entries(base)) {
          const otro = d[k];
          if (typeof v !== 'string' || typeof otro !== 'string') continue;
          const a = marcadores(v);
          const b = marcadores(otro);
          if (a.join(',') !== b.join(',')) {
            distintas.push(`${k}: es-AR {${a.join(',')}} vs ${idioma} {${b.join(',')}}`);
          }
        }
        expect(distintas, `marcadores distintos en ${idioma}`).toEqual([]);
      });
    });
  }

  for (const idioma of IDIOMAS) {
    it(`${idioma}: todos los valores son texto y ninguno esta vacio`, () => {
      const malos = Object.entries(dic(idioma))
        .filter(([, v]) => typeof v !== 'string' || v.trim() === '')
        .map(([k]) => k);
      expect(malos, `valores vacios o no textuales en ${idioma}`).toEqual([]);
    });
  }
});

describe('reglas de los textos (docs/02)', () => {
  for (const idioma of IDIOMAS) {
    it(`${idioma}: sin signos de exclamacion`, () => {
      const con = Object.entries(dic(idioma))
        .filter(([, v]) => typeof v === 'string' && /[!\u00a1]/.test(v))
        .map(([k]) => k);
      expect(con, `claves con signo de exclamacion en ${idioma}`).toEqual([]);
    });
  }

  it('la frase de marca no se traduce', () => {
    for (const idioma of IDIOMAS) {
      const d = dic(idioma);
      const conLema = Object.entries(d).filter(
        ([, v]) => typeof v === 'string' && /territorio en datos/i.test(v),
      );
      expect(conLema.length, `"Territorio en datos" en ${idioma}`).toBeGreaterThan(0);
    }
  });
});

/* La guia tambien tiene que estar en los tres idiomas, con los MISMOS ids de
   seccion y en el mismo orden: los enlaces contextuales de cada paso apuntan a
   un id, y si un idioma no lo tiene, ese enlace lleva a ninguna parte. */
describe('la guia completa, en los tres idiomas', () => {
  const guia = (idioma: Idioma): string =>
    readFileSync(new URL(`../content/guia/${idioma}.md`, import.meta.url), 'utf8');

  const ids = (texto: string): string[] =>
    [...texto.matchAll(/^## .+\{#([\w-]+)\}\s*$/gm)].map((m) => m[1] as string);

  it('tiene las mismas secciones, en el mismo orden', () => {
    const base = ids(guia('es-AR'));
    expect(base.length).toBeGreaterThan(0);
    for (const idioma of otros) {
      expect(ids(guia(idioma)), `secciones distintas en ${idioma}`).toEqual(base);
    }
  });

  it('ningun id de seccion se repite', () => {
    for (const idioma of IDIOMAS) {
      const lista = ids(guia(idioma));
      expect(new Set(lista).size, `ids repetidos en ${idioma}`).toBe(lista.length);
    }
  });

  it('esta la seccion del limite del lote, despues de como cargar el archivo', () => {
    for (const idioma of IDIOMAS) {
      const lista = ids(guia(idioma));
      expect(lista, `falta en ${idioma}`).toContain('limite-del-lote');
      expect(lista.indexOf('limite-del-lote')).toBe(lista.indexOf('cargar-el-archivo') + 1);
    }
  });

  it('ninguna seccion queda vacia', () => {
    for (const idioma of IDIOMAS) {
      const partes = guia(idioma).split(/^## /m).slice(1);
      for (const parte of partes) {
        const titulo = parte.split('\n')[0] ?? '';
        const cuerpo = parte.slice(titulo.length).trim();
        expect(cuerpo.length, `seccion vacia en ${idioma}: ${titulo}`).toBeGreaterThan(20);
      }
    }
  });
});

describe('interpolar', () => {
  it('reemplaza los marcadores', () => {
    expect(interpolar('{n} poligonos, {ha} ha', { n: 312, ha: '61,40' })).toBe(
      '312 poligonos, 61,40 ha',
    );
  });

  it('deja el marcador si no hay valor', () => {
    expect(interpolar('faltan {n}')).toBe('faltan {n}');
    expect(interpolar('faltan {n}', {})).toBe('faltan {n}');
  });
});

describe('idiomaSugerido (TODO(P-18): propuesta sin confirmar)', () => {
  it('elige por prefijo del navegador', () => {
    expect(idiomaSugerido(['pt-BR', 'en'])).toBe('pt-BR');
    expect(idiomaSugerido(['en-GB'])).toBe('en');
    expect(idiomaSugerido(['es-MX'])).toBe('es-AR');
  });

  it('cae en es-AR si no reconoce ninguno', () => {
    expect(idiomaSugerido(['de', 'fr'])).toBe('es-AR');
    expect(idiomaSugerido([])).toBe('es-AR');
  });
});

/* El umbral del balance se escribe desde la configuración (D-164, cierra P-20).

   Estaba adentro de la oración, como «10%», en los tres idiomas, y el número de
   verdad vive en `CONFIG.umbralBalance`. Son dos lugares que coincidían de
   casualidad: el día que uno cambie, el texto dice un margen y la app usa otro.
   Esta prueba es lo que hace que no vuelvan a separarse. */
describe('el umbral del balance no está escrito adentro del texto', () => {
  const textos = (idioma: Idioma) =>
    JSON.parse(readFileSync(`i18n/${idioma}.json`, 'utf8')) as Record<string, string>;

  for (const idioma of IDIOMAS) {
    it(`${idioma}: bOk y bWarn llevan el marcador y ninguna cifra`, () => {
      for (const clave of ['bOk', 'bWarn'] as const) {
        const texto = textos(idioma)[clave] as string;
        expect(texto, `${clave} sin marcador`).toContain('{pct}');
        expect(texto, `${clave} con el número escrito`).not.toMatch(/\d/);
      }
    });
  }

  it('y el número que se interpola sale de la configuración', () => {
    expect(porcentajeCorto(CONFIG.umbralBalance * 100, 'es-AR')).toBe('10 %');
    // si alguien lo pone en 7,5 %, el decimal aparece solo
    expect(porcentajeCorto(7.5, 'es-AR')).toBe('7,5 %');
  });
});

/* D-236: la pantalla de reparaciones pintaba `t(opcion.detalle)` sin variables, así
   que los textos con marcadores salían con las llaves a la vista en producción:
   «Se quitan {ha} ha… Polígonos: de {from} a {to}». Compilaba y las pruebas
   pasaban, porque `interpolar` deja intacto el marcador que no recibe valor.

   Esta prueba no mira la pantalla: fija qué marcadores puede usar un texto de
   opción. Si alguien escribe uno nuevo, falla acá y se entera antes de publicar. */
describe('los textos de las opciones de reparación no inventan marcadores', () => {
  /* Los que `Reparaciones.tsx` arma en `varsDelDetalle`. Si se agrega uno, va acá. */
  const QUE_SE_LLENAN = ['ha', 'from', 'to', 'n', 'min'];

  const detalles = (): string[] => {
    const src = readFileSync(new URL('../src/engine/reparaciones.ts', import.meta.url), 'utf8');
    return [...src.matchAll(/detalle: '([^']+)'/g)].map((m) => m[1] as string);
  };

  it('hay opciones que leer: si el regex deja de enganchar, la prueba no sirve', () => {
    expect(detalles().length).toBeGreaterThan(10);
  });

  for (const idioma of IDIOMAS) {
    it(`${idioma}: cada marcador de un detalle es uno que la pantalla llena`, () => {
      const d = dic(idioma);
      for (const clave of detalles()) {
        const texto = d[clave];
        expect(typeof texto, `${clave} no existe en ${idioma}`).toBe('string');
        for (const m of marcadores(texto as string)) {
          expect(
            QUE_SE_LLENAN,
            `${clave} usa {${m}} y Reparaciones.tsx no lo llena: saldría con las llaves a la vista`,
          ).toContain(m);
        }
      }
    });
  }
});
