/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* D-249: el separador decimal de los hallazgos.

   Hasta el 23-12-2026 el motor escribía «21,34» con la coma fija adentro del
   texto, así que el inglés leía una coma decimal donde espera un punto. Era una
   deuda anotada como tal, y con tres idiomas completos (regla 10) es una regla
   del proyecto incumplida, no un detalle.

   Ahora el motor emite la cifra cruda y el formato se aplica donde se dibuja.
   Lo que se fija acá es que eso siga siendo cierto: que el inglés salga con
   punto, y que ninguna medida llegue a la pantalla sin pasar por el formateador. */

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { interpolar } from '../src/i18n/index';
import { medida, medidasLegibles } from '../src/i18n/formato';

describe('una medida se escribe en el idioma que se está leyendo', () => {
  it('el inglés lleva punto decimal y el castellano coma', () => {
    expect(medida({ n: 3.5, u: 'L/ha' }, 'es-AR')).toBe('3,5 L/ha');
    expect(medida({ n: 3.5, u: 'L/ha' }, 'en')).toBe('3.5 L/ha');
    expect(medida({ n: 3.5, u: 'L/ha' }, 'pt-BR')).toBe('3,5 L/ha');
  });

  it('sin decimales pedidos no pone ceros de relleno', () => {
    expect(medida({ n: 3, u: 'L/ha' }, 'es-AR')).toBe('3 L/ha');
  });

  it('con decimales pedidos los fuerza, que es lo que quiere «3,0 veces»', () => {
    expect(medida({ n: 3, d: 1 }, 'es-AR')).toBe('3,0');
    expect(medida({ n: 3, d: 1 }, 'en')).toBe('3.0');
  });

  it('redondea al pedir decimales, sin arrastrar el ruido de coma flotante', () => {
    /* Las superficies salen de cuentas reales y traen basura en el décimo
       decimal: 100.00004376447788 tiene que leerse «100,00». */
    expect(medida({ n: 100.00004376447788, d: 2 }, 'es-AR')).toBe('100,00');
  });

  it('agrupa los miles con el separador de cada idioma', () => {
    expect(medida({ n: 11930 }, 'es-AR')).toBe('11.930');
    expect(medida({ n: 11930 }, 'en')).toBe('11,930');
  });

  it('una lista sale con cada número en su idioma', () => {
    expect(medida({ n: [1.3, 2.7] }, 'es-AR')).toBe('1,3, 2,7');
    expect(medida({ n: [1.3, 2.7] }, 'en')).toBe('1.3, 2.7');
  });

  it('`mas` agrega los puntos suspensivos antes de la unidad', () => {
    expect(medida({ n: [1, 2], u: 'L/ha', mas: true }, 'es-AR')).toBe('1, 2… L/ha');
  });
});

describe('las variables de un hallazgo', () => {
  it('convierte las medidas y deja pasar lo demás', () => {
    const vars = medidasLegibles({ v: 'Rate', n: 3, ha: { n: 21.34, d: 2 } }, 'en');
    expect(vars).toEqual({ v: 'Rate', n: 3, ha: '21.34' });
  });

  it('agrupa los miles de un número suelto', () => {
    expect(medidasLegibles({ n: 11930 }, 'en')).toEqual({ n: '11,930' });
  });

  it('sin variables no inventa un objeto vacío', () => {
    expect(medidasLegibles(undefined, 'en')).toBeUndefined();
  });
});

describe('una medida nunca llega cruda a la pantalla', () => {
  it('si alguna se escapa del formateador, igual se lee', () => {
    /* No debería pasar: la pantalla formatea antes de interpolar. Pero
       «[object Object]» en una advertencia es peor que un separador ajeno, así
       que `interpolar` la escribe igual. */
    const texto = interpolar('Quedan {ha} sin aplicar', { ha: { n: 4.34, u: 'ha' } });
    expect(texto).toBe('Quedan 4.34 ha sin aplicar');
    expect(texto).not.toContain('object Object');
  });
});

describe('el motor no formatea números', () => {
  /* Guarda contra la vuelta de la deuda. Si alguien escribe otra vez una coma
     fija en una regla, el inglés vuelve a mentir y nadie se entera hasta que lo
     mire un angloparlante. Esto lo frena en la prueba. */
  /** Todos los .ts del motor, con la barra que entiende URL en cualquier sistema. */
  const archivosDelMotor = (): readonly string[] => {
    const dir = new URL('../src/engine/', import.meta.url);
    return readdirSync(dir, { recursive: true })
      .map((f) => String(f).replace(/\\/g, '/'))
      .filter((f) => f.endsWith('.ts'));
  };

  it('ninguna regla escribe una coma decimal a mano', () => {
    for (const f of archivosDelMotor()) {
      const codigo = readFileSync(new URL(`../src/engine/${f}`, import.meta.url), 'utf8');
      expect(codigo, `src/engine/${f} formatea un número con coma fija`).not.toMatch(/replace\(\s*['"]\.['"]\s*,\s*['"],['"]\s*\)/);
    }
  });

  /* La grieta por la que se escapó L10: la guarda miraba la coma puesta a mano y
     dos archivos sueltos, así que `toLocaleString('es-AR')` adentro de una regla
     pasó sin que nadie lo viera hasta el 24-12-2026. Un idioma fijo en el motor
     es la misma deuda, entre por donde entre. */
  it('ninguna regla elige el idioma por su cuenta', () => {
    for (const f of archivosDelMotor()) {
      const codigo = readFileSync(new URL(`../src/engine/${f}`, import.meta.url), 'utf8');
      expect(codigo, `src/engine/${f} formatea un número con un idioma fijo`).not.toMatch(
        /toLocaleString|Intl\.NumberFormat/,
      );
    }
  });
});
