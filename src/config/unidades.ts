/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* En qué unidad está la columna de dosis del archivo.

   Ojo con la diferencia: **qué unidad acepta cada equipo** es un dato del perfil
   (`atributos.unidad`) y necesita fuente (regla 6 del proyecto). Esta lista es otra
   cosa: en qué unidad está escrito el archivo que trajo la persona, que lo declara
   ella y la regla P09 compara contra el perfil.

   Dos cosas dependen de la unidad y antes no se miraban:

   - **El nombre del total.** Con L/ha el total está en litros, con kg/ha en kilos y
     con sem/ha en semillas. La pantalla decía «L» siempre.
   - **Cómo se calcula el total.** Una dosis por hectárea se multiplica por las
     hectáreas y listo. Una dosis por metro de surco necesita el distanciamiento
     entre surcos para saber cuántos metros de surco entran en una hectárea; sin ese
     dato el total no se puede calcular, y eso se dice en vez de inventar un número.

   La siembra y la fertilización suman unidades acá (pedido de Gon, 30-11-2026). Lo
   que NO se hace es decidir en qué unidad siembra alguien: la lista ofrece, la
   persona declara. */

import type { Clave } from '../i18n/index';
import { decimalesPara } from '../io/decimales';

export type Operacion = 'pulverizacion' | 'siembra' | 'fertilizacion';

/** Cómo se llama cada tarea. Lo usan el botón que la elige y la regla que avisa que
    el equipo no la documenta: la misma palabra en los dos lados. */
export const CLAVE_TAREA = {
  pulverizacion: 'uPulv',
  fertilizacion: 'uFert',
  siembra: 'uSiembra',
} as const satisfies Record<Operacion, Clave>;

/** Unidad del total: a dónde llega la cuenta. */
export type Base = 'L' | 'mL' | 'kg' | 'g' | 't' | 'sem';

export type Unidad = {
  /** Como se escribe en pantalla, en el informe, en la bitácora y en el archivo. */
  id: string;
  base: Base;
  /** Por hectárea, o por metro de surco. */
  por: 'ha' | 'm';
  /** Cuántas unidades base vale una de la columna. «Ksem» son 1000 semillas. */
  multiplo: number;
  operaciones: readonly Operacion[];
};

export const UNIDADES: readonly Unidad[] = [
  { id: 'L/ha', base: 'L', por: 'ha', multiplo: 1, operaciones: ['pulverizacion', 'fertilizacion'] },
  { id: 'mL/ha', base: 'mL', por: 'ha', multiplo: 1, operaciones: ['pulverizacion'] },
  { id: 'g/ha', base: 'g', por: 'ha', multiplo: 1, operaciones: ['pulverizacion', 'fertilizacion'] },
  { id: 'kg/ha', base: 'kg', por: 'ha', multiplo: 1, operaciones: ['fertilizacion', 'siembra'] },
  { id: 't/ha', base: 't', por: 'ha', multiplo: 1, operaciones: ['fertilizacion'] },
  { id: 'sem/ha', base: 'sem', por: 'ha', multiplo: 1, operaciones: ['siembra'] },
  { id: 'Ksem/ha', base: 'sem', por: 'ha', multiplo: 1000, operaciones: ['siembra'] },
  { id: 'sem/m', base: 'sem', por: 'm', multiplo: 1, operaciones: ['siembra'] },
];

export const unidadPorId = (id: string): Unidad | null =>
  UNIDADES.find((u) => u.id === id) ?? null;

/** Las unidades de una operación, en el orden de la lista. */
export const unidadesDe = (op: Operacion): Unidad[] =>
  UNIDADES.filter((u) => u.operaciones.includes(op));

/** La operación de una unidad: la primera que declara. Es con lo que la pantalla
    decide qué preguntar y cómo llamar al total (P-38, decisión de Gon). */
/** ¿Esta unidad sirve para esta tarea?

    Antes había un `operacionDe` que devolvía `operaciones[0]`, la PRIMERA de la
    lista, y con eso se deducía la tarea y se armaba el desplegable. Estaba mal en
    los dos sentidos: `L/ha` es de pulverización y fertilización, así que no
    aparecía nunca bajo Fertilización y fertilizar líquido quedaba anotado como
    pulverización; `kg/ha` es de fertilización y siembra, con el mismo problema.
    Ahora la tarea la declara la persona (D-234) y esto solo filtra. */
export const sirveParaLaTarea = (id: string, op: Operacion): boolean =>
  unidadPorId(id)?.operaciones.includes(op) ?? false;

/** ¿La dosis está por metro de surco? Entonces hace falta el distanciamiento. */
export const esPorDistancia = (id: string): boolean => unidadPorId(id)?.por === 'm';

/** Unidad en la que queda el total. Vacío si la unidad no está en la lista. */
export const baseDe = (id: string): string => unidadPorId(id)?.base ?? '';

/* Metros de surco en una hectárea: 10.000 m² dividido el distanciamiento. Con 52 cm
   son 19.231 m de surco por hectárea, y una dosis de 6 sem/m da 115.385 sem/ha. */
const METROS_DE_SURCO_POR_HA = (distanciaCm: number): number => 10000 / (distanciaCm / 100);

/** Por cuánto hay que multiplicar «dosis × hectáreas» para llegar al total.

    `null` = no se puede calcular: la dosis es por metro de surco y nadie declaró el
    distanciamiento. Devolver un número igual sería inventar el dato. */
export function factorDelTotal(id: string, distanciaSurcoCm: number | null): number | null {
  const u = unidadPorId(id);
  if (!u) return 1; // unidad que no está en la lista: se trata como por hectárea
  if (u.por === 'ha') return u.multiplo;
  if (distanciaSurcoCm === null || !(distanciaSurcoCm > 0)) return null;
  return u.multiplo * METROS_DE_SURCO_POR_HA(distanciaSurcoCm);
}

/* ---------- convertir de una unidad a otra (M9, bloque 2) ---------- */

export type Magnitud = 'volumen' | 'masa' | 'semillas';

/** A qué magnitud pertenece cada base y cuánto vale en la unidad canónica de esa
    magnitud. Es lo que decide si dos unidades se pueden convertir.

    Son definiciones del sistema métrico y de lo que quiere decir «Ksem». No son
    datos de monitores: no hay nada que verificar acá, y por eso están escritas y
    no esperando una fuente (regla 6 es sobre perfiles).

    Lo que NO está es la relación entre magnitudes, a propósito: pasar de kg/ha a
    L/ha necesita la densidad del producto, y de sem/ha a kg/ha el peso de mil
    semillas. Ninguno de los dos es un dato que la app tenga ni que pueda deducir,
    así que no convierte y dice por qué. */
const BASES: Record<Base, { magnitud: Magnitud; enCanonica: number }> = {
  L: { magnitud: 'volumen', enCanonica: 1 },
  mL: { magnitud: 'volumen', enCanonica: 0.001 },
  kg: { magnitud: 'masa', enCanonica: 1 },
  g: { magnitud: 'masa', enCanonica: 0.001 },
  t: { magnitud: 'masa', enCanonica: 1000 },
  sem: { magnitud: 'semillas', enCanonica: 1 },
};

/** Magnitud de una unidad de la lista. `null` = no está en la lista. */
export const magnitudDe = (id: string): Magnitud | null => {
  const u = unidadPorId(id);
  return u ? BASES[u.base].magnitud : null;
};

/** Una conversión que ya se aplicó: qué se multiplicó y con qué se hizo la cuenta.

    Se guarda entera porque el informe la declara (unidad original, unidad de
    destino, factor y distanciamiento): un número de dosis que cambió sin que el
    informe diga de dónde salió es exactamente el error silencioso que esta
    reparación viene a evitar. */
export type Conversion = {
  /** La unidad en la que la persona declaró que estaba el archivo. */
  de: string;
  /** La que pide el equipo, y en la que quedaron las dosis del mapa de trabajo. */
  a: string;
  /** Por cuánto se multiplicó cada dosis. */
  factor: number;
  /** El distanciamiento entre surcos con el que se hizo la cuenta, si hizo falta. */
  distanciaSurco: number | null;
};

export type SePuedeConvertir =
  | { se: true; factor: number }
  /** `otra-magnitud`: haría falta la densidad o el peso de mil semillas.
      `falta-surco`: una de las dos es por metro de surco y nadie lo declaró.
      `desconocida`: alguna de las dos no está en la lista de unidades. */
  | { se: false; porque: 'desconocida' | 'otra-magnitud' | 'falta-surco' };

/** ¿Se puede pasar de una unidad a la otra, y por cuánto hay que multiplicar?

    El factor sale de llevar las dos a la misma cuenta: cuánto producto, en la
    unidad canónica de la magnitud, significa una dosis de 1 por hectárea. Es la
    misma cuenta que `factorDelTotal`, así que una conversión nunca puede discrepar
    con el total que muestra la app. */
export function sePuedeConvertir(
  de: string,
  a: string,
  distanciaSurcoCm: number | null,
): SePuedeConvertir {
  const u = unidadPorId(de);
  const v = unidadPorId(a);
  if (!u || !v) return { se: false, porque: 'desconocida' };
  const bu = BASES[u.base];
  const bv = BASES[v.base];
  if (bu.magnitud !== bv.magnitud) return { se: false, porque: 'otra-magnitud' };
  const ku = factorDelTotal(u.id, distanciaSurcoCm);
  const kv = factorDelTotal(v.id, distanciaSurcoCm);
  if (ku === null || kv === null) return { se: false, porque: 'falta-surco' };
  const factor = (ku * bu.enCanonica) / (kv * bv.enCanonica);
  if (!Number.isFinite(factor) || factor <= 0) return { se: false, porque: 'desconocida' };
  return { se: true, factor };
}

/** Una dosis convertida, con los decimales con los que se va a escribir. Guardar
    quince que el archivo va a cortar haría que el informe y el monitor digan cosas
    distintas. */
export const dosisConvertida = (d: number, factor: number): number => {
  const v = d * factor;
  return Number(v.toFixed(decimalesPara([v])));
};

/** Por cuánto hay que multiplicar un TOTAL para pasarlo de la base de una unidad a
    la de la otra: de litros a mililitros, de kilos a gramos.

    Es 1 cuando las dos unidades tienen la misma base, que es el caso normal
    (sem/m → sem/ha deja el total en semillas). Hace falta igual porque el total
    que declaró la persona está en la base de la unidad que declaró: si la
    conversión cambia la base y el total esperado se quedara como estaba, el
    balance compararía litros contra mililitros y diría que faltan 2.497. */
export function factorEntreBases(de: string, a: string): number | null {
  const u = unidadPorId(de);
  const v = unidadPorId(a);
  if (!u || !v) return null;
  const bu = BASES[u.base];
  const bv = BASES[v.base];
  if (bu.magnitud !== bv.magnitud) return null;
  return bu.enCanonica / bv.enCanonica;
}
