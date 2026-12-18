/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Modelo común del límite del lote (`boundary`).

   Shapefile, KML, KMZ y GeoJSON se normalizan todos a esto (docs/06 §5.6). La
   diferencia con la prescripción: acá el exterior y los huecos son explícitos.
   En KML y GeoJSON vienen así por estructura; en shapefile los separa L01 por
   contención, no por orientación.

   Nomenclatura (D-53): en la interfaz se dice «límite del lote», en el código
   `boundary`. `limite` a secas ya está tomado por `geometria.limite` del perfil,
   que es el límite de polígonos del monitor (regla P04). */

import type { Anillo } from '../shp';
import type { Crs } from '../prj';

export type FormatoLimite = 'shapefile' | 'kml' | 'kmz' | 'geojson';

/** Qué es cada polígono. Lo responde la persona en L02; un hueco ya es exclusión. */
export type ClaseDePoligono = 'lote' | 'exclusion';

export type PoligonoLimite = {
  /** Número de orden, base 1. Es lo que se muestra en L02. */
  n: number;
  exterior: Anillo;
  /** Huecos del polígono. Cada uno es una exclusión sin preguntar (docs/06 §5.2). */
  huecos: Anillo[];
  /** Nombre del archivo, si lo trae. Solo para rotular en L02. */
  nombre: string | null;
};

/** Lo que se leyó y se descartó, para poder informarlo (G06 y D-56). */
export type Ignorados = {
  puntos: number;
  lineas: number;
  /** NetworkLink, íconos y superposiciones. Nunca se piden (D-56). */
  remotos: number;
  /** Geometrías con Z o M: la tercera coordenada se descarta. */
  conAltura: number;
  /** Entidades nulas o vacías. */
  vacias: number;
};

export const SIN_IGNORADOS: Ignorados = {
  puntos: 0,
  lineas: 0,
  remotos: 0,
  conAltura: 0,
  vacias: 0,
};

export type LimiteLeido = {
  /** Detectado por CONTENIDO, no por la extensión (docs/06 §5.6). */
  formato: FormatoLimite;
  /** Nombre del archivo que se leyó, sin extensión. Es el respaldo para nombrar la
      salida cuando los polígonos no traen nombre adentro (D-163). */
  nombre: string;
  poligonos: PoligonoLimite[];
  crs: Crs;
  /** Huella del archivo original, antes de normalizar nada. */
  huella: string;
  ignorados: Ignorados;
  avisos: string[];
  /** Líneas cerradas o casi cerradas que se podrían convertir en polígono.
      No se convierten solas: es una reparación con confirmación (docs/06 §6). */
  lineasConvertibles: { n: number; anillo: Anillo; brechaMetros: number }[];
};

/** Error de lectura del límite. Nunca sale como excepción a la interfaz: el motor
    lo convierte en hallazgo con texto claro (docs/06 §8, criterio general). */
export class ErrorDeLimite extends Error {
  readonly detalle: string;
  constructor(mensaje: string, detalle = '') {
    super(mensaje);
    this.name = 'ErrorDeLimite';
    this.detalle = detalle;
  }
}

/** Rangos de grados plausibles. Fuera de esto, las coordenadas no son grados y el
    límite se bloquea para que la persona declare el CRS (D-57). */
export function pareceGrados(poligonos: readonly PoligonoLimite[]): boolean {
  for (const p of poligonos)
    for (const anillo of [p.exterior, ...p.huecos])
      for (const [x, y] of anillo) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        if (x < -180 || x > 180 || y < -90 || y > 90) return false;
      }
  return true;
}

/** Todos los anillos, para medir y para revisar geometría. */
export const todosLosAnillos = (p: PoligonoLimite): Anillo[] => [p.exterior, ...p.huecos];

/** Cierra un anillo si el último vértice no coincide con el primero. */
export function cerrar(anillo: Anillo): Anillo {
  if (anillo.length < 2) return anillo;
  const a = anillo[0] as readonly [number, number];
  const z = anillo[anillo.length - 1] as readonly [number, number];
  return a[0] === z[0] && a[1] === z[1] ? anillo : [...anillo, a];
}
