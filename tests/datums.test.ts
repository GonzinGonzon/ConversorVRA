/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué hace `proj4` con los datums argentinos (P-32, medido en `docs/adr/0003`).

   Esto no prueba código nuestro: fija el comportamiento de `proj4` del que depende
   la reparación «reproyectar». Si una versión nueva lo cambiara, acá se entera. */

import { describe, expect, it } from 'vitest';
import proj4 from 'proj4';

const PUNTO: [number, number] = [-65.9, -33.6];

/** Distancia aproximada en metros. Alcanza para medir decenas o cientos de metros. */
function metros(a: readonly number[], b: readonly number[]): number {
  const R = 6371008.8;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad((b[1] as number) - (a[1] as number));
  const dLon = rad((b[0] as number) - (a[0] as number));
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1] as number)) * Math.cos(rad(b[1] as number)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const CAMPO_SIN =
  'GEOGCS["GCS_Campo_Inchauspe",DATUM["D_Campo_Inchauspe",SPHEROID["International_1924",6378388.0,297.0]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
const CAMPO_CON =
  'GEOGCS["Campo Inchauspe",DATUM["Campo_Inchauspe",SPHEROID["International 1924",6378388,297],TOWGS84[-148,136,90,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';
const POSGAR_98_SIN =
  'GEOGCS["GCS_POSGAR_1998",DATUM["D_POSGAR_1998",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
const POSGAR_2007 =
  'GEOGCS["POSGAR 2007",DATUM["Posiciones_Geodesicas_Argentinas_2007",SPHEROID["GRS 1980",6378137,298.257222101],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';

const aWgs84 = (wkt: string) => proj4(wkt, 'EPSG:4326').forward(PUNTO);

describe('proj4 y los datums argentinos', () => {
  /* El riesgo: un .prj de ArcGIS no escribe TOWGS84, así que proj4 da por hecho que
     el datum ya es WGS84 y devuelve el punto donde estaba. La reparación corre,
     informa que reproyectó, y no movió nada. */
  it('Campo Inchauspe SIN parámetros de datum no se mueve: proj4 lo toma por WGS84', () => {
    expect(metros(PUNTO, aWgs84(CAMPO_SIN))).toBeLessThan(0.01);
  });

  it('Campo Inchauspe CON TOWGS84 se corre casi 100 m, que es lo correcto', () => {
    const d = metros(PUNTO, aWgs84(CAMPO_CON));
    expect(d).toBeGreaterThan(90);
    expect(d).toBeLessThan(110);
  });

  /* O sea que no alcanza con mirar si el WKT trae TOWGS84: POSGAR ya está alineado
     y no lo necesita. Para decidir bien hay que saber de qué datum se trata. */
  it('POSGAR no necesita parámetros: da lo mismo con o sin', () => {
    expect(metros(PUNTO, aWgs84(POSGAR_98_SIN))).toBeLessThan(0.01);
    expect(metros(PUNTO, aWgs84(POSGAR_2007))).toBeLessThan(0.01);
  });

  it('SIRGAS 2000 tampoco: cae en el mismo lugar que WGS84 (P-85)', () => {
    const sirgas = POSGAR_98_SIN.replaceAll('POSGAR_1998', 'SIRGAS_2000');
    expect(sirgas).toContain('D_SIRGAS_2000');
    expect(metros(PUNTO, aWgs84(sirgas))).toBeLessThan(0.01);
  });

  /* El CRS declarado a mano se guarda como { clase: 'declarado', epsg }. Sirve para
     DECIR en qué sistema está el archivo, no para reproyectarlo. */
  it('proj4 no conoce los códigos EPSG argentinos, solo el WKT', () => {
    for (const codigo of ['EPSG:4221', 'EPSG:22173', 'EPSG:5340', 'EPSG:4190']) {
      expect(() => proj4(codigo, 'EPSG:4326'), codigo).toThrow();
    }
    expect(() => proj4('EPSG:4326', 'EPSG:4326')).not.toThrow();
  });
});
