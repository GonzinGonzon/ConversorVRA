/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El límite en otro sistema de coordenadas (D-213).

   El caso no es teórico: un cliente mandó la prescripción en WGS84 y el límite en
   UTM 20S. La app leía los dos CRS, nunca los comparaba, y daba «0 ha adentro,
   21,34 ha afuera» con un lote de 36.924.913.302 ha, sin un solo error. */

import { describe, expect, it } from 'vitest';
import proj4 from 'proj4';
import { compatibles, leerPrj, unidadDe } from '../src/io/prj';
import { reproyectarLimite, sePuedeReproyectar } from '../src/io/limite/reproyectar';
import type { LimiteLeido } from '../src/io/limite/modelo';

const WGS84 = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]';
const UTM20S =
  'PROJCS["WGS_1984_UTM_Zone_20S",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-63],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",10000000],UNIT["Meter",1]]';

const grados = leerPrj(WGS84);
const metros = leerPrj(UTM20S);

/* El lote real del cliente, en grados, y el mismo pasado a UTM. */
const EN_GRADOS: [number, number][] = [
  [-60.1109, -34.0172], [-60.1052, -34.0172], [-60.1052, -34.0132], [-60.1109, -34.0132], [-60.1109, -34.0172],
];
const aUtm = proj4('EPSG:4326', UTM20S);
const EN_METROS = EN_GRADOS.map((p) => aUtm.forward(p) as [number, number]);

const limiteCon = (anillo: [number, number][], crs: typeof grados): LimiteLeido =>
  ({
    formato: 'shapefile', nombre: 'lote', crs, huella: 'x',
    poligonos: [{ n: 1, exterior: anillo, huecos: [], nombre: null }],
    ignorados: { puntos: 0, lineas: 0, otros: 0, vacias: 0 },
    avisos: [], lineasConvertibles: [],
  }) as unknown as LimiteLeido;

describe('comparar los dos sistemas', () => {
  it('sabe en qué unidad está cada uno', () => {
    expect(unidadDe(grados)).toBe('grados');
    expect(unidadDe(metros)).toBe('metros');
    expect(unidadDe({ clase: 'sin-prj' })).toBeNull();
  });

  it('grados contra metros es el caso que rompe todo, y se detecta', () => {
    expect(compatibles(grados, metros)).toBe('distintos');
    expect(compatibles(metros, grados)).toBe('distintos');
  });

  it('dos veces el mismo sistema pasa', () => {
    expect(compatibles(grados, grados)).toBe('iguales');
    expect(compatibles(metros, metros)).toBe('iguales');
  });

  it('sin .prj no se inventa una respuesta', () => {
    expect(compatibles(grados, { clase: 'sin-prj' })).toBe('no-se-sabe');
  });
});

describe('poner el límite en el sistema de la prescripción', () => {
  it('dice de antemano si va a poder', () => {
    expect(sePuedeReproyectar(metros, grados)).toBe(true);
    expect(sePuedeReproyectar({ clase: 'sin-prj' }, grados)).toBe(false);
  });

  it('un límite en metros vuelve a los grados donde estaba', () => {
    const arreglado = reproyectarLimite(limiteCon(EN_METROS, metros), grados);
    expect(arreglado).not.toBeNull();
    const salida = arreglado!.poligonos[0]!.exterior;
    salida.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(EN_GRADOS[i]![0], 6);
      expect(p[1]).toBeCloseTo(EN_GRADOS[i]![1], 6);
    });
    expect(arreglado!.crs).toBe(grados);
  });

  it('la prescripción no se toca: lo que se mueve es el límite', () => {
    const original = limiteCon(EN_METROS, metros);
    reproyectarLimite(original, grados);
    expect(original.poligonos[0]!.exterior[0]![0]).toBeGreaterThan(1000);
  });

  it('sin sistema conocido no reproyecta a medias: devuelve null', () => {
    expect(reproyectarLimite(limiteCon(EN_METROS, { clase: 'sin-prj' }), grados)).toBeNull();
  });
});
