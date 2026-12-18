/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lector de GeoJSON.

   CRS (D-57): RFC 7946 dice WGS84 con orden [longitud, latitud]. Si el archivo trae
   el miembro `crs` heredado de la versión vieja, se lee como **lo que el archivo
   declara**, que no es adivinar: es creerle al archivo, igual que con el `.prj`.
   Sin `crs` y con coordenadas que no son grados, el límite se bloquea y lo declara
   la persona.

   Los huecos son explícitos: en cada polígono, el primer anillo es el exterior y
   los demás son huecos (RFC 7946 §3.1.6). La RFC pide el exterior antihorario pero
   aclara que los lectores no deben rechazar lo contrario, así que la orientación
   no se usa para decidir nada: para eso está el orden de los anillos. */

import { cerrar, ErrorDeLimite, SIN_IGNORADOS, type Ignorados, type PoligonoLimite } from './modelo';
import type { Anillo } from '../shp';

export type LecturaGeoJson = {
  poligonos: PoligonoLimite[];
  ignorados: Ignorados;
  avisos: string[];
  /** CRS que declara el archivo con el miembro heredado, si lo trae. */
  crsDeclarado: string | null;
  lineasCerradas: { nombre: string | null; anillo: Anillo; cerrado: boolean }[];
};

type Json = Record<string, unknown>;

const esObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Un anillo de GeoJSON: [[lon, lat], …]. La tercera coordenada se ignora. */
function anilloDe(crudo: unknown, ignorados: Ignorados): Anillo | null {
  if (!Array.isArray(crudo)) return null;
  const puntos: [number, number][] = [];
  for (const p of crudo) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const y = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (p.length > 2 && Number(p[2]) !== 0) ignorados.conAltura++;
    puntos.push([x, y]);
  }
  return puntos.length >= 3 ? cerrar(puntos) : null;
}

export function leerGeoJson(texto: string): LecturaGeoJson {
  let raiz: unknown;
  try {
    raiz = JSON.parse(texto);
  } catch (e) {
    throw new ErrorDeLimite(
      'El archivo no es un JSON válido.',
      e instanceof Error ? e.message.slice(0, 160) : '',
    );
  }
  if (!esObjeto(raiz)) {
    throw new ErrorDeLimite('El archivo no es un GeoJSON.', 'El contenido no es un objeto.');
  }

  const ignorados: Ignorados = { ...SIN_IGNORADOS };
  const avisos: string[] = [];
  const poligonos: PoligonoLimite[] = [];
  const lineasCerradas: LecturaGeoJson['lineasCerradas'] = [];
  let n = 1;

  /* El miembro `crs` salió de la RFC pero sigue apareciendo en archivos de QGIS y
     de programas viejos. Si está, es el CRS que el archivo declara. */
  let crsDeclarado: string | null = null;
  const crs = raiz['crs'];
  if (esObjeto(crs)) {
    const props = crs['properties'];
    if (esObjeto(props) && typeof props['name'] === 'string') crsDeclarado = props['name'];
  }

  const visitarGeometria = (g: unknown, nombre: string | null, profundidad = 0): void => {
    if (!esObjeto(g) || profundidad > 8) return;
    const tipo = g['type'];
    const coords = g['coordinates'];

    switch (tipo) {
      case 'Polygon': {
        if (!Array.isArray(coords)) return;
        const anillos = coords.map((a) => anilloDe(a, ignorados)).filter((a): a is Anillo => a !== null);
        if (anillos.length === 0) {
          ignorados.vacias++;
          return;
        }
        // el primero es el exterior, el resto son huecos (RFC 7946 §3.1.6)
        poligonos.push({ n: n++, exterior: anillos[0] as Anillo, huecos: anillos.slice(1), nombre });
        return;
      }
      case 'MultiPolygon': {
        if (!Array.isArray(coords)) return;
        for (const poli of coords) visitarGeometria({ type: 'Polygon', coordinates: poli }, nombre, profundidad + 1);
        return;
      }
      case 'Point':
      case 'MultiPoint':
        ignorados.puntos++;
        return;
      case 'LineString': {
        ignorados.lineas++;
        const anillo = anilloDe(coords, ignorados);
        if (anillo) {
          const a = anillo[0] as readonly [number, number];
          const z = anillo[anillo.length - 1] as readonly [number, number];
          lineasCerradas.push({ nombre, anillo, cerrado: a[0] === z[0] && a[1] === z[1] });
        }
        return;
      }
      case 'MultiLineString':
        ignorados.lineas++;
        return;
      case 'GeometryCollection': {
        const g2 = g['geometries'];
        if (Array.isArray(g2)) for (const x of g2) visitarGeometria(x, nombre, profundidad + 1);
        return;
      }
      default:
        if (tipo !== undefined) ignorados.vacias++;
    }
  };

  const visitar = (nodo: unknown, profundidad = 0): void => {
    if (!esObjeto(nodo) || profundidad > 8) return;
    const tipo = nodo['type'];
    if (tipo === 'FeatureCollection') {
      const f = nodo['features'];
      if (Array.isArray(f)) for (const x of f) visitar(x, profundidad + 1);
      return;
    }
    if (tipo === 'Feature') {
      const props = nodo['properties'];
      let nombre: string | null = null;
      if (esObjeto(props)) {
        for (const clave of ['name', 'nombre', 'Name', 'NOMBRE', 'title']) {
          const v = props[clave];
          if (typeof v === 'string' && v.trim()) {
            nombre = v.trim();
            break;
          }
        }
      }
      // una Feature anidada dentro de otra no es válida, pero aparece: se sigue igual
      const g = nodo['geometry'];
      if (esObjeto(g) && g['type'] === 'Feature') visitar(g, profundidad + 1);
      else visitarGeometria(g, nombre);
      return;
    }
    visitarGeometria(nodo, null);
  };

  visitar(raiz);

  if (poligonos.length === 0 && lineasCerradas.length === 0 && ignorados.puntos === 0) {
    throw new ErrorDeLimite(
      'El archivo no trae ninguna geometría que se pueda usar.',
      'Un GeoJSON de límite necesita al menos un polígono.',
    );
  }
  if (crsDeclarado) {
    avisos.push(`El archivo declara el sistema de coordenadas ${crsDeclarado}.`);
  }

  return { poligonos, ignorados, avisos, crsDeclarado, lineasCerradas };
}
