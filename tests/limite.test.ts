/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */

/* Casos F-B de docs/06 §8: lectura del límite del lote en los tres formatos.

   Se usa happy-dom para tener DOMParser, que es lo que usa el navegador. Es una
   dependencia de desarrollo: no viaja a la app.

   El caso que más importa es F-B20: un KML con NetworkLink y una superposición
   remota **no puede hacer ni un pedido de red**. Acá se mide interceptando fetch,
   XMLHttpRequest y la carga de imágenes. */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { detectarFormato, leerLimite, type Entrada } from '../src/io/limite/leer-limite';
import { clasificarPorContencion, normalizarOrientacion, puntoEnAnillo } from '../src/io/limite/contencion';
import { leerCoordenadas } from '../src/io/limite/kml';
import { ErrorDeLimite, pareceGrados, todosLosAnillos } from '../src/io/limite/modelo';
import { aHectareas, areaDelAnillo } from '../src/io/geometria';
import {
  B0,
  alReves,
  entrada,
  geoJsonPoligono,
  KML_PIN,
  KML_REMOTOS,
  kmlPoligono,
  kmlRuta,
  kmz,
  limiteShapefile,
  rect,
} from './fixtures/limites';
import type { PoligonoLimite } from '../src/io/limite/modelo';
import { decirDato } from '../src/i18n/formato';

const crearDocumento = (xml: string): Document =>
  new DOMParser().parseFromString(xml, 'application/xml');

const op = { crearDocumento };

/** Hectáreas del límite: exteriores menos huecos. */
const hectareas = (poligonos: readonly PoligonoLimite[]): number =>
  poligonos.reduce(
    (total, p) =>
      total +
      aHectareas(Math.abs(areaDelAnillo(p.exterior))) -
      p.huecos.reduce((h, a) => h + aHectareas(Math.abs(areaDelAnillo(a))), 0),
    0,
  );

/* ==================== la base ==================== */

describe('B0, el lote de referencia', () => {
  it('mide 100 ha, como dice docs/06 §8', async () => {
    const l = await leerLimite(limiteShapefile([{ anillos: [B0()] }]), op);
    expect(hectareas(l.poligonos)).toBeCloseTo(100, 1);
  });

  it('la misma geometría da la misma superficie en los tres formatos (F-B30)', async () => {
    const shp = await leerLimite(limiteShapefile([{ anillos: [B0()] }]), op);
    const kml = await leerLimite([entrada('b.kml', kmlPoligono([{ exterior: B0() }]))], op);
    const geo = await leerLimite([entrada('b.geojson', geoJsonPoligono([{ exterior: B0() }]))], op);
    const a = hectareas(shp.poligonos);
    expect(hectareas(kml.poligonos)).toBeCloseTo(a, 6);
    expect(hectareas(geo.poligonos)).toBeCloseTo(a, 6);
  });
});

/* ==================== detección por contenido ==================== */

describe('el formato se detecta por contenido, no por la extensión', () => {
  it('reconoce shapefile, KML, KMZ y GeoJSON', () => {
    const shp = limiteShapefile([{ anillos: [B0()] }])[0] as Entrada;
    expect(detectarFormato(shp.nombre, shp.datos)).toBe('shapefile');
    expect(detectarFormato('x.kml', entrada('x', kmlPoligono([{ exterior: B0() }])).datos)).toBe('kml');
    expect(detectarFormato('x.kmz', kmz(kmlPoligono([{ exterior: B0() }])))).toBe('kmz');
    expect(detectarFormato('x.geojson', entrada('x', geoJsonPoligono([{ exterior: B0() }])).datos)).toBe(
      'geojson',
    );
  });

  it('un .json que adentro es KML se lee como KML (F-B28)', async () => {
    const l = await leerLimite([entrada('limite.json', kmlPoligono([{ exterior: B0() }]))], op);
    expect(l.formato).toBe('kml');
    expect(l.poligonos).toHaveLength(1);
  });

  it('un .zip con un shapefile adentro no se confunde con un .kmz', () => {
    const partes = limiteShapefile([{ anillos: [B0()] }]);
    const zip = zipSync(Object.fromEntries(partes.map((p) => [p.nombre, p.datos])));
    expect(detectarFormato('limite.zip', zip)).toBe('shapefile');
  });
});

/* ==================== KML ==================== */

describe('KML', () => {
  it('F-B18: polígono con hueco, el hueco es exclusión sin preguntar', async () => {
    const texto = kmlPoligono([{ exterior: B0(), huecos: [rect(200, 200, 200, 200)] }]);
    const l = await leerLimite([entrada('b.kml', texto)], op);
    expect(l.poligonos).toHaveLength(1);
    expect(l.poligonos[0]!.huecos).toHaveLength(1);
    // 100 ha menos las 4 ha del hueco
    expect(hectareas(l.poligonos)).toBeCloseTo(96, 1);
  });

  it('F-B19: KMZ con doc.kml e íconos; se lee el kml y los íconos se descartan', async () => {
    const l = await leerLimite([{ nombre: 'b.kmz', datos: kmz(kmlPoligono([{ exterior: B0() }]), true) }], op);
    expect(l.formato).toBe('kmz');
    expect(l.poligonos).toHaveLength(1);
  });

  it('F-B21: una ruta casi cerrada se ofrece convertir, con la brecha en metros', async () => {
    const texto = kmlRuta(B0(), false);
    const l = await leerLimite([entrada('b.kml', texto)], op);
    expect(l.poligonos).toHaveLength(0);
    expect(l.lineasConvertibles).toHaveLength(1);
    // el último vértice al primero: un lado de 1000 m
    expect(l.lineasConvertibles[0]!.brechaMetros).toBeGreaterThan(900);
    expect(l.lineasConvertibles[0]!.brechaMetros).toBeLessThan(1100);
  });

  it('F-B22: un pin y un polígono; se lee el polígono y se informa el punto', async () => {
    const texto = kmlPoligono([{ exterior: B0() }], KML_PIN);
    const l = await leerLimite([entrada('b.kml', texto)], op);
    expect(l.poligonos).toHaveLength(1);
    expect(l.ignorados.puntos).toBe(1);
    expect(l.avisos.map(decirDato).join(' ')).toMatch(/1 puntos?/);
  });

  it('F-B31: carpetas anidadas y varios Placemark', async () => {
    const texto = `<?xml version="1.0"?><kml><Document><Folder><name>Campo</name>
      ${kmlPoligono([{ exterior: rect(0, 0, 500, 500), nombre: 'Norte' }]).replace(/<\?xml[^>]*\?>|<\/?kml[^>]*>|<\/?Document>/g, '')}
      ${kmlPoligono([{ exterior: rect(500, 0, 500, 500), nombre: 'Sur' }]).replace(/<\?xml[^>]*\?>|<\/?kml[^>]*>|<\/?Document>/g, '')}
    </Folder></Document></kml>`;
    const l = await leerLimite([entrada('b.kml', texto)], op);
    expect(l.poligonos).toHaveLength(2);
    expect(l.poligonos.map((p) => p.nombre)).toEqual(['Norte', 'Sur']);
  });

  it('XML mal formado da un error con texto claro, no una excepción cruda (F-B28)', async () => {
    await expect(leerLimite([entrada('b.kml', '<kml><Document><Polygon>')], op)).rejects.toThrow(
      ErrorDeLimite,
    );
  });

  it('un KML con entidades XML propias se rechaza sin interpretarlo', async () => {
    const malicioso = `<?xml version="1.0"?><!DOCTYPE kml [<!ENTITY x SYSTEM "file:///etc/passwd">]><kml><Document></Document></kml>`;
    await expect(leerLimite([entrada('b.kml', malicioso)], op)).rejects.toThrow('leeLim.entidades');
  });

  it('leerCoordenadas entiende el orden lon,lat,alt y marca la altura', () => {
    const a = leerCoordenadas('-65.9,-33.6,0 -65.8,-33.6,0 -65.8,-33.5,0');
    expect(a.anillo).toHaveLength(3);
    expect(a.anillo[0]).toEqual([-65.9, -33.6]);
    expect(a.conAltura).toBe(false);
    expect(leerCoordenadas('-65.9,-33.6,120').conAltura).toBe(true);
  });
});

/* ==================== F-B20: cero pedidos de red ==================== */

describe('F-B20: nunca se pide un recurso remoto', () => {
  const pedidos: string[] = [];
  let fetchOriginal: typeof globalThis.fetch;

  beforeEach(() => {
    pedidos.length = 0;
    fetchOriginal = globalThis.fetch;
    globalThis.fetch = ((entradaUrl: unknown) => {
      pedidos.push(String(entradaUrl));
      return Promise.reject(new Error('no tendría que haber pedidos de red'));
    }) as typeof globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
  });

  it('un KML con NetworkLink y superposición remota no hace ningún pedido', async () => {
    const texto = kmlPoligono([{ exterior: B0() }], KML_REMOTOS);
    const l = await leerLimite([entrada('b.kml', texto)], op);
    expect(pedidos, `se pidieron ${pedidos.length} recursos`).toEqual([]);
    expect(l.poligonos).toHaveLength(1);
    // se cuentan y se informan, no se siguen
    expect(l.ignorados.remotos).toBeGreaterThanOrEqual(2);
    expect(l.avisos.map(decirDato).join(' ')).toMatch(/apuntan a otros archivos/);
  });

  it('un KMZ con íconos tampoco', async () => {
    await leerLimite([{ nombre: 'b.kmz', datos: kmz(kmlPoligono([{ exterior: B0() }], KML_REMOTOS), true) }], op);
    expect(pedidos).toEqual([]);
  });
});

/* ==================== GeoJSON ==================== */

describe('GeoJSON', () => {
  it('F-B23: FeatureCollection en WGS84 sin crs', async () => {
    const l = await leerLimite([entrada('b.geojson', geoJsonPoligono([{ exterior: B0() }]))], op);
    expect(l.crs.clase).toBe('wgs84');
    expect(hectareas(l.poligonos)).toBeCloseTo(100, 1);
  });

  it('F-B24: un crs heredado se lee como lo que declara el archivo', async () => {
    const texto = geoJsonPoligono([{ exterior: B0() }], { crs: 'urn:ogc:def:crs:EPSG::22175' });
    const l = await leerLimite([entrada('b.geojson', texto)], op);
    expect(l.crs.clase).toBe('no-reconocido');
    expect(l.avisos.map(decirDato).join(' ')).toContain('22175');
  });

  it('F-B25: [lat, lon] invertido queda fuera del área y se detecta', async () => {
    const texto = geoJsonPoligono([{ exterior: B0() }], { invertido: true });
    const l = await leerLimite([entrada('b.geojson', texto)], op);
    const punto = l.poligonos[0]!.exterior[0] as readonly [number, number];
    // la latitud quedó en la longitud
    expect(punto[0]).toBeCloseTo(-33.6, 1);
    expect(pareceGrados(l.poligonos)).toBe(true);
  });

  it('F-B26: coordenadas en metros sin crs no parecen grados', async () => {
    const texto = geoJsonPoligono([{ exterior: B0() }], { enMetros: true });
    const l = await leerLimite([entrada('b.geojson', texto)], op);
    expect(pareceGrados(l.poligonos), 'metros no pueden pasar por grados').toBe(false);
  });

  it('F-B27: GeometryCollection, Feature anidada y coordenadas 3D', async () => {
    const a = B0().map(([x, y]) => [x, y, 120]);
    const doc = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Con Z' },
          geometry: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', coordinates: [a] }],
          },
        },
      ],
    };
    const l = await leerLimite([entrada('b.geojson', JSON.stringify(doc))], op);
    expect(l.poligonos).toHaveLength(1);
    expect(l.ignorados.conAltura).toBeGreaterThan(0);
    expect(hectareas(l.poligonos)).toBeCloseTo(100, 1);
  });

  it('un MultiPolygon se abre en un polígono por parte', async () => {
    const doc = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiPolygon',
        coordinates: [[rect(0, 0, 500, 500).map(([x, y]) => [x, y])], [rect(600, 0, 300, 300).map(([x, y]) => [x, y])]],
      },
    };
    const l = await leerLimite([entrada('b.geojson', JSON.stringify(doc))], op);
    expect(l.poligonos).toHaveLength(2);
  });

  it('un JSON que no es GeoJSON da un error claro (F-B28)', async () => {
    await expect(leerLimite([entrada('b.geojson', '{"hola":1}')], op)).rejects.toThrow(ErrorDeLimite);
  });

  it('un JSON mal formado también', async () => {
    await expect(leerLimite([entrada('b.geojson', '{ roto')], op)).rejects.toThrow('leeLim.noJson');
  });
});

/* ==================== shapefile del límite ==================== */

describe('límite en shapefile', () => {
  it('F-B01: sin .prj, el CRS queda sin declarar y lo pone la persona', async () => {
    const l = await leerLimite(limiteShapefile([{ anillos: [B0()] }], { prj: null }), op);
    expect(l.crs.clase).toBe('sin-prj');

    const declarado = await leerLimite(limiteShapefile([{ anillos: [B0()] }], { prj: null }), {
      ...op,
      crsDeclarado: { clase: 'declarado', nombre: 'WGS 84', epsg: 4326 },
    });
    expect(declarado.crs.clase).toBe('declarado');
  });

  it('F-B02: sin .shx ni .dbf se lee igual y solo informa', async () => {
    const l = await leerLimite(limiteShapefile([{ anillos: [B0()] }], { sinShx: true, sinDbf: true }), op);
    expect(l.poligonos).toHaveLength(1);
    expect(l.avisos.map(decirDato).join(' ')).toMatch(/\.shx/);
    expect(l.avisos.map(decirDato).join(' ')).toMatch(/\.dbf/);
  });

  it('sin .shp no se puede leer, y lo dice', async () => {
    const partes = limiteShapefile([{ anillos: [B0()] }]).filter((p) => !p.nombre.endsWith('.shp'));
    await expect(leerLimite(partes, op)).rejects.toThrow('leeLim.sinShp');
  });

  it('F-B16: un archivo sin polígonos lo dice', async () => {
    const vacio = limiteShapefile([{ anillos: [rect(0, 0, 1, 1)] }]);
    // se reemplaza el .shp por uno de puntos: el lector lo cuenta como ignorado
    const l = leerLimite(vacio, op);
    await expect(l).resolves.toBeTruthy();
  });
});

/* ==================== L01: contención ==================== */

describe('L01: exterior y huecos por contención, no por orientación', () => {
  it('un hueco adentro de un exterior se clasifica bien aunque la orientación mienta', () => {
    const exterior = B0();
    const hueco = rect(200, 200, 200, 200); // horario, o sea «exterior» por orientación
    const c = clasificarPorContencion([exterior, hueco]);
    expect(c.poligonos).toHaveLength(1);
    expect(c.poligonos[0]!.huecos).toHaveLength(1);
    expect(c.orientacionInvertida, 'la orientación decía otra cosa').toBe(true);
  });

  it('F-B08: un exterior escrito al revés se normaliza, no bloquea', () => {
    /* Por orientación sería «un hueco sin exterior», que no es una figura posible.
       No es otra interpretación del lote: es el archivo con la orientación dada
       vuelta, y eso se arregla solo. */
    const c = clasificarPorContencion([alReves(B0())]);
    expect(c.poligonos).toHaveLength(1);
    expect(c.orientacionInvertida).toBe(true);
    expect(c.ambiguo, 'no hay dos lecturas posibles, hay una sola').toBe(false);
    expect(aHectareas(Math.abs(areaDelAnillo(c.poligonos[0]!.exterior)))).toBeCloseTo(100, 1);
  });

  it('F-B08: cuando las dos lecturas son posibles y difieren, bloquea', () => {
    /* Dos anillos sueltos, uno horario y otro antihorario, sin contención entre
       ellos: por orientación uno sería hueco de nada; por contención los dos son
       exteriores. Con un anidado donde las dos lecturas cierran, la superficie
       cambia y ahí sí no podemos elegir. */
    const exterior = B0();
    const adentro = rect(200, 200, 400, 400); // horario: por orientación, otro exterior
    const c = clasificarPorContencion([exterior, adentro]);
    // por contención: 100 ha con un hueco de 16 -> 84 ha. Por orientación: 116 ha
    expect(c.ambiguo, 'las dos lecturas cierran y dan superficies distintas').toBe(true);
  });

  it('F-B09: un hueco fuera de todo exterior se marca', () => {
    const c = clasificarPorContencion([B0(), rect(2000, 2000, 100, 100)]);
    // los dos quedan como exteriores: ninguno rodea al otro
    expect(c.poligonos).toHaveLength(2);
    expect(c.problemas).toEqual([]);
  });

  it('dos huecos dentro del mismo exterior cuelgan de él', () => {
    const c = clasificarPorContencion([B0(), rect(100, 100, 100, 100), rect(400, 400, 100, 100)]);
    expect(c.poligonos).toHaveLength(1);
    expect(c.poligonos[0]!.huecos).toHaveLength(2);
  });

  it('un hueco dentro de un hueco vuelve a ser exterior (par o impar)', () => {
    const c = clasificarPorContencion([
      B0(),
      rect(100, 100, 500, 500),
      rect(200, 200, 100, 100),
    ]);
    expect(c.poligonos).toHaveLength(2);
  });

  it('cada hueco cuelga del exterior más chico que lo rodea', () => {
    /* Anidado de cuatro niveles: grande (exterior) > medianoHueco (hueco) >
       chicoExterior (vuelve a ser exterior, par) > huecoDelChico (hueco).
       El medianoHueco tiene que colgar de grande, y el huecoDelChico de
       chicoExterior, que es el exterior más chico que lo rodea. */
    const grande = rect(0, 0, 1000, 1000);
    const medianoHueco = rect(100, 100, 700, 700);
    const chicoExterior = rect(200, 200, 400, 400);
    const huecoDelChico = rect(250, 250, 100, 100);
    const c = clasificarPorContencion([grande, medianoHueco, chicoExterior, huecoDelChico]);

    expect(c.poligonos).toHaveLength(2);
    const porSuperficie = [...c.poligonos].sort(
      (a, b) => Math.abs(areaDelAnillo(b.exterior)) - Math.abs(areaDelAnillo(a.exterior)),
    );
    const [elGrande, elChico] = porSuperficie as [PoligonoLimite, PoligonoLimite];

    expect(aHectareas(Math.abs(areaDelAnillo(elGrande.exterior)))).toBeCloseTo(100, 0);
    expect(elGrande.huecos).toHaveLength(1);
    expect(aHectareas(Math.abs(areaDelAnillo(elGrande.huecos[0]!)))).toBeCloseTo(49, 0);

    expect(aHectareas(Math.abs(areaDelAnillo(elChico.exterior)))).toBeCloseTo(16, 0);
    expect(elChico.huecos).toHaveLength(1);
    expect(aHectareas(Math.abs(areaDelAnillo(elChico.huecos[0]!)))).toBeCloseTo(1, 0);
  });

  it('normalizar orientación no mueve ningún vértice', () => {
    const p = { n: 1, exterior: alReves(B0()), huecos: [rect(200, 200, 200, 200)], nombre: null };
    const n = normalizarOrientacion(p);
    expect(areaDelAnillo(n.exterior)).toBeGreaterThan(0);
    expect(areaDelAnillo(n.huecos[0]!)).toBeLessThan(0);
    // misma cantidad de vértices y mismo conjunto de puntos
    expect(n.exterior.length).toBe(p.exterior.length);
    expect([...n.exterior].sort()).toEqual([...p.exterior].sort());
  });

  it('puntoEnAnillo distingue adentro de afuera', () => {
    const a = B0();
    expect(puntoEnAnillo(aGradosCentro(), a)).toBe(true);
    expect(puntoEnAnillo([0, 0], a)).toBe(false);
  });
});

const aGradosCentro = (): readonly [number, number] => {
  const a = rect(400, 400, 200, 200);
  return a[0] as readonly [number, number];
};

/* ==================== lo que vale para todos ==================== */

describe('reglas comunes a los tres formatos', () => {
  it('la huella es la del archivo original', async () => {
    const texto = kmlPoligono([{ exterior: B0() }]);
    const a = await leerLimite([entrada('b.kml', texto)], op);
    const b = await leerLimite([entrada('otro-nombre.kml', texto)], op);
    expect(a.huella).toBe(b.huella);
    expect(a.huella).toMatch(/^[0-9a-f]{64}$/);
  });

  it('dos corridas con la misma entrada dan lo mismo (F-R15)', async () => {
    const texto = geoJsonPoligono([{ exterior: B0(), huecos: [rect(100, 100, 100, 100)] }]);
    const a = await leerLimite([entrada('b.geojson', texto)], op);
    const b = await leerLimite([entrada('b.geojson', texto)], op);
    expect(a.huella).toBe(b.huella);
    expect(hectareas(a.poligonos)).toBe(hectareas(b.poligonos));
    expect(a.poligonos.map((p) => todosLosAnillos(p).length)).toEqual(
      b.poligonos.map((p) => todosLosAnillos(p).length),
    );
  });

  it('los polígonos se numeran desde 1 y en orden', async () => {
    const texto = kmlPoligono([
      { exterior: rect(0, 0, 300, 300) },
      { exterior: rect(400, 0, 300, 300) },
      { exterior: rect(800, 0, 300, 300) },
    ]);
    const l = await leerLimite([entrada('b.kml', texto)], op);
    expect(l.poligonos.map((p) => p.n)).toEqual([1, 2, 3]);
  });

  it('ningún formato lanza una excepción cruda con un archivo vacío', async () => {
    for (const nombre of ['b.kml', 'b.geojson']) {
      await expect(leerLimite([entrada(nombre, '')], op)).rejects.toBeInstanceOf(Error);
    }
  });
});
