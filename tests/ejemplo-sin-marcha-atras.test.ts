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
   `PANTALLA_TRAS_EJEMPLO` el único que dice dónde cae el ejemplo. */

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
