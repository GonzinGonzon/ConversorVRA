/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
import { describe, expect, it } from 'vitest';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { mapaDe } from '../src/engine/mapa';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { contextoDe } from '../src/app/auditoria';
import { yaSeSabe } from '../src/app/solapes';
import { auditoriaDe, mapaDeTrabajo } from '../src/app/auditoria';

import { CONFIG } from '../src/config/app';

const AREA = CONFIG.areaDeTrabajo;

/* Escribir una dosis NO puede rehacer la geometria (D-209).

   De aca venia la lentitud que hacia la app inusable: el contexto se arma de nuevo
   con cada cambio de estado, y adentro buscaba los solapes de todas las figuras
   contra todas. Con el archivo real de un cliente (956 registros) eso tardaba 20,8
   segundos, en el hilo de la pantalla, en cada tecla.

   Los solapes dependen de donde estan las figuras, no de que dosis les toca. Esta
   prueba fija que lo caro se calcula una vez por archivo: si alguien saca el cache
   de `auditoria.ts`, la segunda vuelta vuelve a costar lo mismo que la primera y
   esto lo marca. El umbral es flojo a proposito (20x) para que no falle sola en una
   maquina cargada: lo que se mide es una diferencia de ordenes de magnitud. */
describe('el contexto no rehace la geometria en cada tecla', () => {
  it('lo caro se calcula una sola vez por archivo', async () => {
    const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 120 }), { area: AREA });
    const mapa = mapaDe(lectura, [resumirColumna(lectura, 'dosis')]);
    const e: Estado = {
      ...ESTADO_INICIAL, equipo: null, lectura, mapa,
      columna: 'dosis', unidad: 'L/ha', fueraDeZona: 0,
    };
    const clave = lectura as unknown as object;

    expect(yaSeSabe(clave)).toBe(false);
    expect(contextoDe(e)).not.toBeNull();
    expect(yaSeSabe(clave)).toBe(true);

    /* Escribir otra dosis NO puede volver a mirar la geometria. Se comprueba por
       el estado guardado y no por reloj: un umbral de tiempo falla solo en una
       maquina cargada y despues nadie le cree a la prueba. */
    contextoDe({ ...e, fueraDeZona: 5 });
    expect(yaSeSabe(clave)).toBe(true);
  });

  it('los solapes que devuelve son los mismos las dos veces', async () => {
    const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 40 }), { area: AREA });
    const mapa = mapaDe(lectura, [resumirColumna(lectura, 'dosis')]);
    const e: Estado = {
      ...ESTADO_INICIAL, equipo: null, lectura, mapa,
      columna: 'dosis', unidad: 'L/ha', fueraDeZona: 0,
    };
    const a = contextoDe(e)?.solapes;
    const b = contextoDe({ ...e, fueraDeZona: 9 })?.solapes;
    expect(b).toEqual(a);
  });

  it('el mismo estado da el MISMO contexto, no uno nuevo cada vez', async () => {
    /* Se llamaba de nuevo en cada pintado y tres veces por pintado: dos para la
       pantalla y una adentro de `auditoriaDe`. Con un archivo real y el limite
       cargado, cada armado mide la prescripcion contra el limite (1,66 s), asi que
       una tecla costaba casi 5 segundos de cuentas repetidas (D-211). */
    const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 60 }), { area: AREA });
    const mapa = mapaDe(lectura, [resumirColumna(lectura, 'dosis')]);
    const e: Estado = {
      ...ESTADO_INICIAL, equipo: null, lectura, mapa,
      columna: 'dosis', unidad: 'L/ha', fueraDeZona: 0,
    };
    const a = contextoDe(e);
    expect(contextoDe(e)).toBe(a);
    auditoriaDe(e);
    expect(contextoDe(e)).toBe(a);
  });

  it('un estado distinto da un contexto distinto: el cache no tapa un cambio', async () => {
    const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 40 }), { area: AREA });
    const mapa = mapaDe(lectura, [resumirColumna(lectura, 'dosis')]);
    const e: Estado = {
      ...ESTADO_INICIAL, equipo: null, lectura, mapa,
      columna: 'dosis', unidad: 'L/ha', fueraDeZona: 0,
    };
    const a = contextoDe(e);
    const b = contextoDe({ ...e, fueraDeZona: 7 });
    expect(b).not.toBe(a);
    expect(b?.fueraDeZona).toBe(7);
  });

  it('sin reparaciones, el mapa derivado es el MISMO objeto entre teclas', async () => {
    /* `e.mapa` arranca en null y el mapa se deriva de la lectura. Devolver uno
       nuevo cada vez rompia el cache de la medicion contra el limite, que se
       guarda contra el mapa: con el limite cargado, cada tecla volvia a medir
       1,6 s. Medido en el navegador con el archivo real (D-212). */
    const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 40 }), { area: AREA });
    const e: Estado = {
      ...ESTADO_INICIAL, equipo: null, lectura, mapa: null,
      columna: 'dosis', unidad: 'L/ha', fueraDeZona: 0,
    };
    const a = mapaDeTrabajo(e);
    expect(a).not.toBeNull();
    expect(mapaDeTrabajo(e)).toBe(a);
    /* Escribir un total no toca la geometria: mismo objeto. */
    expect(mapaDeTrabajo({ ...e, fueraDeZona: 7 })).toBe(a);
    /* Cambiar de columna SI: otro mapa. */
    const otro = mapaDeTrabajo({ ...e, columna: 'ndvi' });
    if (otro) expect(otro).not.toBe(a);
  });
});
