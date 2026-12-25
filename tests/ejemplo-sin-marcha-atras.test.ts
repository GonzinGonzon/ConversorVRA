/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* «Probar con un ejemplo» cargaba el lote de muestra y dejaba a la persona en
   el paso 2 con el archivo ya leído. Pero el paso 1 seguía sin equipo, así que
   el 3 estaba bloqueado y el único camino era para atrás: el que entró a probar
   tenía que volver sobre sus pasos para poder seguir (23-12-2026).

   La propiedad que se fija no es «tal paso no está trabado» sino la que estaba
   rota: **nadie aterriza en un paso con los anteriores sin completar.** Escrita
   así, vale para donde sea que el ejemplo deje a la persona el día de mañana.

   `motivoBloqueo` es el único lugar que dice qué traba cada paso, y
   `PANTALLA_TRAS_EJEMPLO` el único que dice dónde cae el ejemplo.

   Hoy el ejemplo aterriza en el paso 1, así que el barrido de los pasos
   anteriores recorre uno solo y no prueba gran cosa: queda **de guardia**, para
   el día que alguien mueva el aterrizaje más adelante. Lo que sí se mide hoy es
   lo de abajo: después del ejemplo falta exactamente lo que la persona tiene que
   hacer —elegir el equipo y exportar— y nada que el ejemplo debiera haber
   dejado hecho (25-12-2026). */

import { describe, expect, it } from 'vitest';
import { ESTADO_INICIAL, PASOS, motivoBloqueo, type Estado, type Paso } from '../src/app/flujo';
import { PANTALLA_TRAS_EJEMPLO, sinElEjemplo } from '../src/app/cargar';

/** El estado tal como lo deja «Probar con un ejemplo»: lote leído y marcado
    como ejemplo, sin nada más completado. */
const trasElEjemplo = (): Estado => ({
  ...ESTADO_INICIAL,
  pantalla: PANTALLA_TRAS_EJEMPLO,
  lectura: { nada: true } as unknown as Estado['lectura'],
  esEjemplo: true,
});

describe('el ejemplo no deja a nadie trabado', () => {
  it('ningún paso anterior al que aterriza queda sin completar', () => {
    const e = trasElEjemplo();
    const hasta = PASOS.indexOf(PANTALLA_TRAS_EJEMPLO);
    for (const pantalla of PASOS.slice(0, hasta) as readonly Paso[]) {
      expect(
        motivoBloqueo({ ...e, pantalla }, false),
        `el ejemplo aterriza en «${PANTALLA_TRAS_EJEMPLO}» con «${pantalla}» sin completar: el único camino es para atrás`,
      ).toBeNull();
    }
  });

  it('hoy aterriza en el paso 1: el barrido de arriba está de guardia, no en uso', () => {
    /* Explícito para que nadie lea el verde de arriba como una prueba fuerte. Si
       mañana el ejemplo cae más adelante, ese barrido empieza a cubrir pasos de
       verdad —«equipo» entre ellos— y es lo que frena el regreso del error. */
    expect(PASOS.indexOf(PANTALLA_TRAS_EJEMPLO)).toBe(1);
  });

  it('después del ejemplo falta solo lo que tiene que hacer la persona', () => {
    /* El mapa entero de lo que queda trabado, no un paso elegido a dedo. «equipo»
       pide elegir equipo (h1) y «exportar» pide exportar (h6): las dos son cosas
       de la persona, no datos que el ejemplo tendría que haber traído. Que
       «archivo» y «datos» queden libres es lo que compró D-161. */
    const e = trasElEjemplo();
    const falta = (PASOS as readonly Paso[]).filter(
      (pantalla) => motivoBloqueo({ ...e, pantalla }, false) !== null,
    );
    expect(falta).toEqual(['equipo', 'exportar']);
  });

  it('el ejemplo trae el archivo leído, así que el paso del archivo no frena', () => {
    /* Lo que D-161 compró: no hay que volver a elegir el lote de muestra. */
    expect(motivoBloqueo({ ...trasElEjemplo(), pantalla: 'archivo' }, false)).toBeNull();
  });
});

describe('el ejemplo nunca se mezcla con lo de la persona (D-161)', () => {
  it('al entrar un archivo propio, no queda nada del ejemplo', () => {
    const e = trasElEjemplo();
    const limpio = { ...e, ...sinElEjemplo(e) };
    expect(limpio.lectura).toBeNull();
    expect(limpio.esEjemplo).toBe(false);
    expect(limpio.mapa).toBeNull();
  });

  it('un archivo de la persona no se toca', () => {
    const propio: Estado = { ...trasElEjemplo(), esEjemplo: false };
    expect(sinElEjemplo(propio)).toEqual({});
  });
});
