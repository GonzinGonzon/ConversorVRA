/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El mapa de prueba sale solo si lo piden, y nunca en la carpeta de la receta.

   Antes salía siempre, y metido adentro de la carpeta donde el monitor busca
   prescripciones: cinco polígonos de juguete al lado de la receta de verdad, que
   cualquiera puede aplicar creyendo que es la dosis (Gon, 17-12-2026).

   La casilla la pide quien va a probar parado. Lo que fija esta prueba es que la
   casilla mande de verdad, porque durante un tiempo la opción existía en el código
   y no había nada que la prendiera: el mapa no salía nunca y la guía seguía
   diciendo que sí. */

import { describe, expect, it } from 'vitest';
import { exportar, nombreDelMapa } from '../src/io/exportar';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { mapaDe } from '../src/engine/mapa';
import { CONFIG } from '../src/config/app';
import { ESTADO_INICIAL } from '../src/app/flujo';

const AREA = CONFIG.areaDeTrabajo;

async function mapaDeEjemplo() {
  const l = await leerEntradas(loteDeEjemplo({ cuantos: 12 }), { area: AREA });
  return mapaDe(l, [resumirColumna(l, 'dosis')]);
}

const base = {
  perfil: null,
  fecha: new Date('2026-12-17T12:00:00'),
  nombreOriginal: 'lote',
  columnas: ['dosis'],
} as const;

const rutasDe = (e: { archivos: readonly { ruta: string }[] }) => e.archivos.map((a) => a.ruta);

describe('el mapa de prueba es opcional', () => {
  it('apagado no sale ninguno de sus archivos', async () => {
    const e = await exportar({ ...base, mapa: await mapaDeEjemplo(), conMapaDePrueba: false });
    expect(rutasDe(e).filter((r) => r.includes('_PRB'))).toEqual([]);
  });

  it('prendido sale, con sus cuatro archivos', async () => {
    const e = await exportar({ ...base, mapa: await mapaDeEjemplo(), conMapaDePrueba: true });
    const suyos = rutasDe(e).filter((r) => r.includes('_PRB'));
    expect(suyos.length).toBeGreaterThanOrEqual(4);
    for (const ext of ['.shp', '.shx', '.dbf', '.prj']) {
      expect(suyos.some((r) => r.endsWith(ext))).toBe(true);
    }
  });

  /* Lo importante no es que salga: es DÓNDE. Un perfil con carpeta propia manda la
     receta adentro y el mapa de prueba tiene que quedarse afuera. */
  it('va a la raíz aunque el perfil declare carpeta para la receta', async () => {
    const perfil = {
      id: 'x', marca: 'X', modelos: ['S'], tipo: 'monitor',
      salida: { formatos: ['shapefile'], carpeta: 'AgGPS/Prescriptions', largoNombre: 8 },
      geometria: { crs: 4326 },
      atributos: { columnaDosis: 'RATE', unidad: 'L/ha' },
      ceroYFueraDeZona: {},
      fuentes: [{ tipo: 'prueba-propia', nombre: 'perfil inventado solo para las pruebas' }],
      verificacion: { estado: 'documentado' },
    } as never;
    const e = await exportar({ ...base, perfil, mapa: await mapaDeEjemplo(), conMapaDePrueba: true });
    const suyos = rutasDe(e).filter((r) => r.includes('_PRB'));
    expect(suyos.length).toBeGreaterThan(0);
    for (const r of suyos) expect(r).not.toContain('AgGPS');
    /* y la receta sí va adentro, para que la prueba no pase por no exportar nada */
    expect(rutasDe(e).some((r) => r.startsWith('AgGPS/Prescriptions/'))).toBe(true);
  });

  /* El sufijo se truncaba entero con un perfil de nombre corto y los dos archivos
     terminaban llamandose igual: `261217-X.shp` la receta, `261217-X.shp` el mapa
     de prueba. Un shapefile con la dosis de verdad y otro con cinco poligonos de
     juguete, mismo nombre, uno en la raiz y otro en la carpeta del equipo. */
  it('el sufijo sobrevive aunque el perfil limite el nombre a 8', () => {
    expect(nombreDelMapa('261217-X', 8)).toBe('2612_PRB');
    expect(nombreDelMapa('261217-X', 8)).not.toBe('261217-X');
    expect(nombreDelMapa('lote', 60)).toBe('lote_PRB');
  });

  it('arranca apagado: el que no va a probar parado no se lo lleva', () => {
    expect(ESTADO_INICIAL.conMapaDePrueba).toBe(false);
  });
});
