/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo que cambió en los perfiles al compararlos contra las fuentes publicadas
   (30-12-2026, D-272). No copia el JSON: mira qué hace la app con cada dato, que es
   lo que recibe la persona. */

import { describe, expect, it } from 'vitest';
import { auditoriaDe, entornoDe } from '../src/app/auditoria';
import type { Estado } from '../src/app/flujo';
import { mapaDe } from '../src/engine/mapa';
import { exportar } from '../src/io/exportar';
import { resumirColumna } from '../src/io/leer';
import { clasificarDatum } from '../src/io/datums';
import { perfilPorId, PERFILES } from '../src/profiles/cargar';
import { lecturaDe, trabajo } from './fixtures/estado';
import { B0, rect } from './fixtures/limites';

const ZONAS = [50, 80].map((dosis, i) => ({ anillos: [rect(i * 400, 0, 300, 300)], dosis }));
const con = (equipo: string, extra: Partial<Estado>) => trabajo(ZONAS, { equipo, clase: 'producto', ...extra });
const sev = (e: Estado, id: string) => auditoriaDe(e).hallazgos.find((h) => h.id === id)?.sev;

async function rutas(equipo: string): Promise<string[]> {
  const l = await lecturaDe(ZONAS);
  const e = await exportar({
    mapa: mapaDe(l, [resumirColumna(l, 'dosis')]),
    perfil: perfilPorId(equipo),
    fecha: new Date('2026-12-30T12:00:00'),
    nombreOriginal: 'lote',
    columnas: ['dosis'],
    conMapaDePrueba: false,
    limite: { lotes: [{ n: 1, nombre: 'Lote', exterior: B0(), huecos: [] }], exclusiones: [] },
  });
  return e.archivos.map((a) => a.ruta).filter((r) => r.endsWith('.shp'));
}

describe('dónde va cada archivo', () => {
  it.each([
    ['topxgun', 'TopXGun/Rx', 'TopXGun/Shapefile'],
    ['case-ih-pro700', 'Shapefile', 'Shapefile'],
    ['muller-touch-800', 'SHP', 'SHP'],
  ])('%s: la prescripción en %s y el límite en %s, sin pisarse', async (id, rx, limite) => {
    const shp = await rutas(id);
    expect(shp).toHaveLength(2);
    expect(new Set(shp).size).toBe(2);
    const deLimite = shp.filter((r) => /_limite\.shp$/i.test(r));
    expect(deLimite).toHaveLength(1);
    expect(deLimite[0]!.replace(/\/[^/]+$/, '')).toBe(limite);
    expect(shp.find((r) => r !== deLimite[0])!.replace(/\/[^/]+$/, '')).toBe(rx);
  });
});

describe('Trimble: la siembra va en miles de semillas por hectárea', () => {
  it('frena una siembra en sem/ha y ofrece convertirla', async () => {
    const e = await con('trimble-fmx-tmx2050', { tarea: 'siembra', unidad: 'sem/ha' });
    expect(sev(e, 'P09')).toBe('bloquea');
    expect(entornoDe(e).conversion).toMatchObject({ de: 'sem/ha', a: 'Ksem/ha' });
  });

  it('en miles pasa', async () => {
    expect(sev(await con('trimble-fmx-tmx2050', { tarea: 'siembra', unidad: 'Ksem/ha' }), 'P09')).toBeUndefined();
  });

  /* La misma guía acepta kg/ha y L/ha según el fertilizante. Fijar una sola frenaría la otra. */
  it.each(['kg/ha', 'L/ha'])('no frena un fertilizante en %s', async (unidad) => {
    const e = await con('trimble-fmx-tmx2050', { tarea: 'fertilizacion', unidad });
    expect(sev(e, 'P09')).toBeUndefined();
  });
});

describe('Pro 700: hasta 1000 polígonos por lote', () => {
  const muchos = (n: number) =>
    trabajo(
      Array.from({ length: n }, (_, i) => ({
        anillos: [rect((i % 40) * 20, Math.floor(i / 40) * 20, 18, 18)],
        dosis: 50 + (i % 5),
      })),
      { equipo: 'case-ih-pro700', clase: 'producto' },
    );

  it('mil entran y mil uno no', async () => {
    expect(sev(await muchos(1000), 'P04')).toBe('listo');
    expect(sev(await muchos(1001), 'P04')).toBe('bloquea');
  });

  /* Agrupar por dosis baja los objetos y deja los mismos polígonos. La guía habla de
     polígonos y no dice cómo cuenta un objeto de varias partes: se cuenta cada una. */
  it('agruparlos en pocos objetos no alcanza', async () => {
    const e = await trabajo(
      [
        {
          anillos: Array.from({ length: 1001 }, (_, i) => rect((i % 40) * 20, Math.floor(i / 40) * 20, 18, 18)),
          dosis: 50,
        },
      ],
      { equipo: 'case-ih-pro700', clase: 'producto' },
    );
    expect(sev(e, 'P04')).toBe('bloquea');
  });
});

describe('lo que las fuentes no cierran se le dice a la persona', () => {
  const disc = (id: string) => {
    const v = perfilPorId(id)!.verificacion;
    return v.estado === 'discrepante' ? (v.discrepancia ?? '') : '';
  };

  it('en los drones donde la única fuente de las dosis habla de .tiff', () => {
    expect(disc('topxgun')).toContain('.tiff');
    expect(disc('dji-agras-t70p')).toContain('.tiff');
  });

  it('en el Pro 700, que el mapa del TASKDATA está documentado como .bin', () => {
    expect(disc('case-ih-pro700')).toContain('.bin');
  });

  it('en el TMX-2050, las dos carpetas', () => {
    expect(disc('trimble-fmx-tmx2050')).toContain('AgGPS/Prescriptions');
    expect(disc('trimble-fmx-tmx2050')).toContain('AgData/Prescriptions');
  });

  /* D-143 y D-271. */
  it('ningún perfil nombra a FieldView', () => {
    for (const p of PERFILES) expect(JSON.stringify(p), p.id).not.toMatch(/field\s*view/i);
  });
});

describe('SIRGAS 2000 coincide con WGS84 (P-85)', () => {
  const ESRI =
    'GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
  const OGC =
    'GEOGCS["SIRGAS 2000",DATUM["Sistema_de_Referencia_Geocentrico_para_las_AmericaS_2000",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]';

  it.each([
    ['el de ArcGIS', ESRI],
    ['el de OGC', OGC],
    [
      'proyectado en UTM',
      `PROJCS["SIRGAS_2000_UTM_Zone_22S",${ESRI},PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",-51.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`,
    ],
  ])('lo reconoce escrito como %s', (_, wkt) => {
    expect(clasificarDatum(wkt)).toEqual({ clase: 'alineado', nombre: 'SIRGAS 2000' });
  });

  it('y no confunde a SIRGAS 1995, que es otro', () => {
    expect(clasificarDatum(ESRI.replaceAll('2000', '1995'))).toEqual({ clase: 'desconocido' });
  });
});
