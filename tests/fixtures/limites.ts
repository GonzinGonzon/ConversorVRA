/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Archivos de prueba del límite del lote (docs/06 §8).

   Todos **sintéticos**: ningún dato de clientes. Se generan acá y se leen con el
   lector de verdad, así que si uno de los dos se rompe, las pruebas lo marcan.

   Base, como pide el anexo:
   - **B0**: lote de 1000 × 1000 m (100 ha) en un punto ficticio de San Luis.
   - **P0**: cuatro polígonos de 500 × 500 m con dosis 0, 20, 40 y 60 L/ha,
     que juntos cubren exactamente B0.

   Las figuras se arman en metros alrededor de un origen y después se pasan a
   grados: así las hectáreas salen como dicen los casos y no hay que escribir
   coordenadas a mano. */

import { zipSync } from 'fflate';
import { proyeccionLocal } from '../../src/engine/limite/proyeccion';
import { escribirShapefile, WKT_WGS84 } from '../../src/io/escribir';
import type { Anillo } from '../../src/io/shp';
import type { Campo } from '../../src/io/dbf';

/** Punto ficticio en zona rural de San Luis. No es ningún lote real. */
export const ORIGEN = { lon: -65.9, lat: -33.6 } as const;

/* De metros a grados con la MISMA proyeccion que usa el motor para medir: Lambert
   azimutal de areas iguales centrada en el origen. Asi B0 mide exactamente 100 ha
   y los casos de docs/06 se pueden escribir con numeros redondos.

   La version anterior usaba metros por grado constantes, y como la latitud cambia
   a lo largo de 1000 m, B0 salia de 100,06 ha. */
const PROYECCION = proyeccionLocal({
  minX: ORIGEN.lon,
  minY: ORIGEN.lat,
  maxX: ORIGEN.lon,
  maxY: ORIGEN.lat,
});

/** De metros respecto del origen a grados. */
export const aGrados = (x: number, y: number): [number, number] => PROYECCION.aGrados([x, y]);

/** Rectángulo en metros, en sentido horario y cerrado (exterior de shapefile). */
export function rect(x: number, y: number, ancho: number, alto: number): Anillo {
  return [
    aGrados(x, y),
    aGrados(x, y + alto),
    aGrados(x + ancho, y + alto),
    aGrados(x + ancho, y),
    aGrados(x, y),
  ];
}

export const alReves = (a: Anillo): Anillo => [...a].reverse() as Anillo;

/** B0: el lote de 100 ha. */
export const B0 = (): Anillo => rect(0, 0, 1000, 1000);

/** P0: cuatro cuadrantes de 25 ha con dosis 0, 20, 40 y 60. */
export const P0 = (): { anillo: Anillo; dosis: number }[] => [
  { anillo: rect(0, 0, 500, 500), dosis: 0 },
  { anillo: rect(500, 0, 500, 500), dosis: 20 },
  { anillo: rect(0, 500, 500, 500), dosis: 40 },
  { anillo: rect(500, 500, 500, 500), dosis: 60 },
];

export type Entrada = { nombre: string; datos: Uint8Array };

const CAMPO_NOMBRE: Campo[] = [{ nombre: 'nombre', tipo: 'C', largo: 20, decimales: 0 }];

/* ---------- shapefile ---------- */

export function limiteShapefile(
  anillos: { anillos: Anillo[]; nombre?: string }[],
  op: { prj?: string | null; sinShx?: boolean; sinDbf?: boolean; base?: string } = {},
): Entrada[] {
  const e = escribirShapefile(
    anillos.map((a) => ({ anillos: a.anillos, atributos: { nombre: a.nombre ?? '' } })),
    CAMPO_NOMBRE,
    { prj: op.prj === undefined ? WKT_WGS84 : op.prj },
  );
  const base = op.base ?? 'limite';
  const salida: Entrada[] = [{ nombre: `${base}.shp`, datos: e.shp }];
  if (!op.sinShx) salida.push({ nombre: `${base}.shx`, datos: e.shx });
  if (!op.sinDbf) salida.push({ nombre: `${base}.dbf`, datos: e.dbf });
  if (e.prj) salida.push({ nombre: `${base}.prj`, datos: e.prj });
  return salida;
}

/* ---------- KML ---------- */

const coords = (a: Anillo): string => a.map(([x, y]) => `${x},${y},0`).join(' ');

export function kmlPoligono(
  poligonos: { exterior: Anillo; huecos?: Anillo[]; nombre?: string }[],
  extra = '',
): string {
  const cuerpo = poligonos
    .map(
      (p) => `
    <Placemark>
      <name>${p.nombre ?? 'Lote'}</name>
      <Polygon>
        <outerBoundaryIs><LinearRing><coordinates>${coords(p.exterior)}</coordinates></LinearRing></outerBoundaryIs>
        ${(p.huecos ?? [])
          .map(
            (h) =>
              `<innerBoundaryIs><LinearRing><coordinates>${coords(h)}</coordinates></LinearRing></innerBoundaryIs>`,
          )
          .join('')}
      </Polygon>
    </Placemark>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${cuerpo}${extra}</Document></kml>`;
}

/** Un KML con una ruta dibujada a mano en lugar de un polígono (caso F-B21). */
export function kmlRuta(anillo: Anillo, cerrada: boolean): string {
  const puntos = cerrada ? anillo : (anillo.slice(0, -1) as Anillo);
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>Recorrido</name>
    <LineString><coordinates>${coords(puntos)}</coordinates></LineString>
  </Placemark>
</Document></kml>`;
}

/** Elementos que apuntan a servidores. La app nunca los sigue (F-B20). */
export const KML_REMOTOS = `
  <NetworkLink><Link><href>https://ejemplo.invalido/mas.kml</href></Link></NetworkLink>
  <GroundOverlay><Icon><href>https://ejemplo.invalido/foto.png</href></Icon></GroundOverlay>`;

export const KML_PIN = `
  <Placemark><name>Tranquera</name><Point><coordinates>${ORIGEN.lon},${ORIGEN.lat},0</coordinates></Point></Placemark>`;

export function kmz(kml: string, conIconos = false): Uint8Array {
  const archivos: Record<string, Uint8Array> = {
    'doc.kml': new TextEncoder().encode(kml),
  };
  if (conIconos) {
    archivos['files/icono.png'] = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  }
  return zipSync(archivos);
}

/* ---------- GeoJSON ---------- */

const anilloJson = (a: Anillo) => a.map(([x, y]) => [x, y]);

export function geoJsonPoligono(
  poligonos: { exterior: Anillo; huecos?: Anillo[]; nombre?: string }[],
  op: { crs?: string; invertido?: boolean; enMetros?: boolean } = {},
): string {
  const punto = ([x, y]: readonly [number, number]): number[] => {
    // coordenadas en metros, como las escribiria un programa en un CRS proyectado
    if (op.enMetros) {
      const [mx, my] = PROYECCION.aMetros([x, y]);
      return [mx + 500000, my + 6000000];
    }
    return op.invertido ? [y, x] : [x, y];
  };
  const doc: Record<string, unknown> = {
    type: 'FeatureCollection',
    features: poligonos.map((p) => ({
      type: 'Feature',
      properties: { name: p.nombre ?? 'Lote' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          p.exterior.map(punto),
          ...(p.huecos ?? []).map((h) => h.map(punto)),
        ],
      },
    })),
  };
  if (op.crs) doc['crs'] = { type: 'name', properties: { name: op.crs } };
  void anilloJson;
  return JSON.stringify(doc);
}

export const entrada = (nombre: string, texto: string): Entrada => ({
  nombre,
  datos: new TextEncoder().encode(texto),
});
