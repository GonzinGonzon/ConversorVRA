/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Un trabajo armado sin pantalla: un shapefile de verdad, escrito y vuelto a leer, con
   el equipo elegido. Las figuras van en metros desde un punto fijo (`rect`). */

import { escribirShapefile, WKT_WGS84 } from '../../src/io/escribir';
import { leerEntradas, type Lectura } from '../../src/io/leer';
import { leerLimite } from '../../src/io/limite/leer-limite';
import { estadoDe, respuestaInicial } from '../../src/app/limite-app';
import { ESTADO_INICIAL, type Estado } from '../../src/app/flujo';
import { CONFIG } from '../../src/config/app';
import type { Anillo } from '../../src/io/shp';
import { limiteShapefile } from './limites';

export type Zona = { anillos: Anillo[]; dosis: number; otra?: number };

/** Los archivos de un shapefile con dos columnas de dosis. `tocar` cambia el .dbf. */
export function archivosDe(
  zonas: readonly Zona[],
  tocar: (dbf: Uint8Array) => Uint8Array = (d) => d,
  base = 'lote',
) {
  const s = escribirShapefile(
    zonas.map((z) => ({ anillos: z.anillos, atributos: { dosis: z.dosis, otra: z.otra ?? z.dosis } })),
    [
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
      { nombre: 'otra', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj: WKT_WGS84 },
  );
  return [
    { nombre: `${base}.shp`, datos: s.shp },
    { nombre: `${base}.shx`, datos: s.shx },
    { nombre: `${base}.dbf`, datos: tocar(s.dbf) },
    { nombre: `${base}.prj`, datos: s.prj! },
  ];
}

export const lecturaDe = (zonas: readonly Zona[], tocar?: (d: Uint8Array) => Uint8Array): Promise<Lectura> =>
  leerEntradas(archivosDe(zonas, tocar), { area: CONFIG.areaDeTrabajo });

export async function trabajo(zonas: readonly Zona[], extra: Partial<Estado> = {}): Promise<Estado> {
  return {
    ...ESTADO_INICIAL,
    lectura: await lecturaDe(zonas),
    columna: 'dosis',
    tipo: 'maquina',
    equipo: 'case-ih-pro700',
    fueraDeZona: 0,
    ...extra,
  };
}

/** Un límite cargado y respondido: el primer polígono es el lote. */
export async function limiteDe(anillos: Anillo[]): Promise<Estado['limite']> {
  const l = await leerLimite(limiteShapefile([{ anillos }]), { crearDocumento: () => null as never });
  return estadoDe(l, respuestaInicial(l), null);
}
