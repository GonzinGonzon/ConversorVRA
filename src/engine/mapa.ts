/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El mapa sobre el que trabajan las reparaciones: geometrías y la dosis de cada una.

   Es una copia, no la lectura original. La lectura del archivo no se toca nunca:
   así siempre se puede comparar contra el estado original y volver atrás, y la
   huella del archivo de entrada sigue valiendo.

   Desde M8 una operación puede llevar más de un producto —siembra y fertilización
   en el mismo archivo, con dosis que no están correlacionadas (D-130)—, así que la
   dosis de un registro es una tupla: un valor por producto. */

import type { Registro } from '../io/shp';
import { hectareasDe } from '../io/a-wgs84';
import type { Crs } from '../io/prj';
import type { Lectura, ResumenColumna } from '../io/leer';

/** La dosis de un registro: un valor por producto, en el orden de los productos. */
export type Dosis = (number | null)[];

export type Mapa = {
  registros: Registro[];
  /** En qué sistema están las coordenadas de `registros`. Empieza siendo el del
      archivo y pasa a WGS84 al reproyectar.

      Lo lleva el mapa y no se le pregunta a la lectura: la lectura no cambia nunca,
      así que las reglas seguían viendo el sistema viejo y reproyectar no destrababa
      nada (D-257). */
  crs?: Crs;
  /** Dosis de cada registro, en el mismo orden que los registros.

      Una lista por registro y no una lista por producto a propósito: recortar al
      límite parte un registro en varios y agrupar junta varios en uno. Con listas
      paralelas, un push olvidado desfasa los productos y el fertilizante termina
      pegado a la geometría equivocada, sin que nada lo note. */
  dosis: Dosis[];
};

export function mapaDe(l: Lectura, resumenes: readonly (ResumenColumna | null)[]): Mapa {
  const rs = resumenes.length > 0 ? resumenes : [null];
  return {
    registros: l.shp.registros.map((x) => ({ ...x, anillos: x.anillos.map((a) => [...a]) })),
    crs: l.crs,
    dosis: l.shp.registros.map((_, i) => rs.map((r) => (r ? (r.valores[i] ?? null) : null))),
  };
}

/** Cuántos productos lleva el mapa. */
/** Cuántas dosis deja «Reducir a tres dosis». */
export const CLASES_AL_REDUCIR = 3;

export const cuantosProductos = (m: Mapa): number => m.dosis[0]?.length ?? 1;

/** Clave de agrupación por dosis: la tupla entera, no un solo producto.

    Dos polígonos solo se pueden unir si coinciden en TODOS los productos. Con
    siembra y fertilización sin correlacionar, agrupar por un producto solo le
    cambiaría la dosis al otro sin decirlo (D-130). */
export const claveDosis = (d: Dosis | undefined): string =>
  (d ?? []).map((v) => (v === null || v === undefined ? 'sin-dato' : String(v))).join('|');

/* --- las seis cifras del presupuesto de error (docs/01 §6) --- */

/** Las cifras que son de un producto y no de la operación. */
export type CifrasDeProducto = {
  /** Litros o kilos: hectáreas por dosis, sumadas. */
  producto: number;
  /** Dosis media ponderada por superficie, que es la que importa. */
  dosisMedia: number;
  /** Hectáreas de cada valor de dosis.

      Está acá por un motivo concreto: una reparación puede dejar la superficie y
      el producto totales iguales y aun así cambiarle la dosis a cada zona, que es
      justo lo que docs/01 §6 no deja aplicar solo. Reducir clases hace eso. Mirar
      solo los totales la daría por técnica. */
  repartoDosis: Map<number, number>;
};

export type Cifras = {
  objetos: number;
  partes: number;
  vertices: number;
  hectareas: number;
  /** Una entrada por producto, en el orden en que se eligieron las columnas. */
  porProducto: CifrasDeProducto[];
};

const vacias = (): CifrasDeProducto => ({
  producto: 0,
  dosisMedia: 0,
  repartoDosis: new Map(),
});

export function medir(m: Mapa): Cifras {
  let partes = 0;
  let vertices = 0;
  let hectareas = 0;

  const cuantos = cuantosProductos(m);
  const acum = Array.from({ length: cuantos }, () => ({ producto: 0, ha: 0, reparto: new Map<number, number>() }));

  const superficies = hectareasDe(m.registros, m.crs);
  for (let i = 0; i < m.registros.length; i++) {
    const r = m.registros[i] as Registro;
    partes += r.anillos.length;
    for (const a of r.anillos) vertices += a.length;
    const ha = superficies[i] as number;
    hectareas += ha;

    const tupla = m.dosis[i] ?? [];
    for (let p = 0; p < cuantos; p++) {
      const d = tupla[p];
      if (d === null || d === undefined) continue;
      const a = acum[p] as (typeof acum)[number];
      a.producto += d * ha;
      a.ha += ha;
      a.reparto.set(d, (a.reparto.get(d) ?? 0) + ha);
    }
  }

  return {
    objetos: m.registros.length,
    partes,
    vertices,
    hectareas,
    porProducto: acum.map((a) => ({
      producto: a.producto,
      dosisMedia: a.ha > 0 ? a.producto / a.ha : 0,
      repartoDosis: a.reparto,
    })),
  };
}

/** Las cifras del producto que se pida. Nunca devuelve undefined: una pantalla que
    muestra una sola cifra pide la del primero y siempre tiene algo que mostrar. */
export const delProducto = (c: Cifras, i = 0): CifrasDeProducto => c.porProducto[i] ?? vacias();

export type Presupuesto = {
  antes: Cifras;
  despues: Cifras;
  /** Diferencia absoluta de cada cifra: después menos antes. */
  delta: Cifras;
  /** Variación relativa de superficie. Es la que decide si el cambio es técnico. */
  variacionSuperficie: number;
};

export function presupuesto(antes: Cifras, despues: Cifras): Presupuesto {
  const cuantos = Math.max(antes.porProducto.length, despues.porProducto.length);
  const delta: Cifras = {
    objetos: despues.objetos - antes.objetos,
    partes: despues.partes - antes.partes,
    vertices: despues.vertices - antes.vertices,
    hectareas: despues.hectareas - antes.hectareas,
    porProducto: Array.from({ length: cuantos }, (_, i) => ({
      producto: delProducto(despues, i).producto - delProducto(antes, i).producto,
      dosisMedia: delProducto(despues, i).dosisMedia - delProducto(antes, i).dosisMedia,
      // el reparto no se resta: se compara aparte
      repartoDosis: new Map<number, number>(),
    })),
  };
  return {
    antes,
    despues,
    delta,
    variacionSuperficie: antes.hectareas > 0 ? Math.abs(delta.hectareas) / antes.hectareas : 0,
  };
}

/** Un cambio es técnico solo si no mueve ni la superficie ni el producto más allá
    de la tolerancia. TODO(P-03): la tolerancia es una propuesta de 0,01 %, sin
    confirmar. Que una reparación se declare técnica no alcanza: esto lo comprueba
    sobre las cifras, que es lo que vale.

    Con varios productos tiene que cumplirse para TODOS: una reparación que deja
    intacta la siembra y le mueve el fertilizante no es técnica. */
export function esTecnica(p: Presupuesto, tolerancia: number): boolean {
  if (p.variacionSuperficie > tolerancia) return false;
  const cuantos = Math.max(p.antes.porProducto.length, p.despues.porProducto.length);
  for (let i = 0; i < cuantos; i++) {
    const base = Math.abs(delProducto(p.antes, i).producto);
    if (base > 0 && Math.abs(delProducto(p.delta, i).producto) / base > tolerancia) return false;
    // y que ninguna zona haya cambiado de dosis, aunque los totales den igual
    if (!mismoReparto(p.antes, p.despues, tolerancia, i)) return false;
  }
  return true;
}

/** ¿La reparación cambió algo? Una que no cambia nada no es una reparación, y
    ofrecerla solo agrega ruido a una pantalla donde cada opción cuesta leerla. */
export function cambiaAlgo(p: Presupuesto): boolean {
  const c = p.delta;
  if (c.objetos !== 0 || c.partes !== 0 || c.vertices !== 0) return true;
  if (Math.abs(c.hectareas) > 1e-9) return true;
  const cuantos = Math.max(p.antes.porProducto.length, p.despues.porProducto.length);
  for (let i = 0; i < cuantos; i++) {
    if (Math.abs(delProducto(c, i).producto) > 1e-9) return true;
    if (!mismoReparto(p.antes, p.despues, 0, i)) return true;
  }
  return false;
}

/** ¿Cada valor de dosis cubre las mismas hectáreas que antes, para ese producto? */
export function mismoReparto(antes: Cifras, despues: Cifras, tolerancia: number, producto = 0): boolean {
  const a0 = delProducto(antes, producto).repartoDosis;
  const d0 = delProducto(despues, producto).repartoDosis;
  const valores = new Set([...a0.keys(), ...d0.keys()]);
  if (valores.size !== a0.size) return false;
  for (const v of valores) {
    const a = a0.get(v);
    const d = d0.get(v);
    if (a === undefined || d === undefined) return false;
    if (a > 0 && Math.abs(d - a) / a > tolerancia) return false;
  }
  return true;
}
