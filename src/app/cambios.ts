/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué se cae cuando cambia un dato. El único lugar donde se decide (D-265).

   Una reparación guarda el mapa ya hecho, y una confirmación guarda que se leyó un
   aviso. Las dos dejan de valer si cambia lo que había abajo. Antes cada botón sabía
   qué tirar, y los que no lo sabían dejaban pasar el mapa viejo con el dato nuevo: la
   columna B salía con las dosis de la A.

   Por acá pasan todos los cambios de estado de la app. La tabla está completa por
   tipos: un campo nuevo no compila hasta que alguien diga qué se cae con él. */

import type { Hallazgo } from '../engine/contexto';
import type { IdReparacion } from '../engine/reparaciones';
import { auditoriaDe, resumenDeColumna } from './auditoria';
import { sinReparaciones, type Estado } from './flujo';

export type Cambio = Partial<Estado> | ((v: Estado) => Partial<Estado>);
/** Lo que reciben las pantallas para cambiar el estado. */
export type Cambiar = (c: Cambio) => void;

/** Lo que dejó de valer con el último cambio. App lo anota en la bitácora. */
export type Caidas = {
  reparaciones: readonly IdReparacion[];
  salteados: readonly string[];
  confirmadas: readonly string[];
};

const CON_EL_ANCHO: readonly IdReparacion[] = [
  'agrandar-al-ancho',
  'remuestrear-mayor',
  'remuestrear-menor',
  'remuestrear-dominante',
];
/* La unidad que pide el equipo depende de la tarea (D-269). */
const CON_LA_TAREA: readonly IdReparacion[] = ['convertir-unidad'];
const CON_LA_UNIDAD: readonly IdReparacion[] = ['convertir-unidad', 'recortar-rango'];
/* El remuestreo está en las dos: recorta la grilla contra el límite. */
const CON_EL_LIMITE: readonly IdReparacion[] = [
  'recortar-al-limite',
  'quitar-sobre-exclusiones',
  'remuestrear-mayor',
  'remuestrear-menor',
  'remuestrear-dominante',
];

type Regla = {
  /** Qué reparaciones se hicieron con este dato. */
  reparaciones: 'todas' | readonly IdReparacion[];
  /** Lo mira alguna regla, así que puede cambiar lo que dice un aviso confirmado. */
  audita: boolean;
};

const TODAS: Regla = { reparaciones: 'todas', audita: true };
const SOLO_AUDITA: Regla = { reparaciones: [], audita: true };
const NADA: Regla = { reparaciones: [], audita: false };

const AL_CAMBIAR: Record<keyof Estado, Regla> = {
  lectura: TODAS,
  equipo: TODAS,
  perfilPropio: TODAS,
  tipo: TODAS,
  columna: TODAS,
  producto2: TODAS,
  anchoDeTrabajo: { reparaciones: CON_EL_ANCHO, audita: true },
  unidad: { reparaciones: CON_LA_UNIDAD, audita: true },
  distanciaSurco: { reparaciones: CON_LA_UNIDAD, audita: true },
  tarea: { reparaciones: CON_LA_TAREA, audita: true },
  limite: { reparaciones: CON_EL_LIMITE, audita: true },

  firmware: SOLO_AUDITA,
  crsDeclarado: SOLO_AUDITA,
  fechaDelDato: SOLO_AUDITA,
  incremento: SOLO_AUDITA,
  clase: SOLO_AUDITA,
  fueraDeZona: SOLO_AUDITA,
  totalEsperado: SOLO_AUDITA,
  marbeteMinimo: SOLO_AUDITA,
  marbeteMaximo: SOLO_AUDITA,

  /* Las reparaciones mismas. Aplicar una puede cambiar un aviso ya confirmado, pero
     es lo que la persona acaba de decidir mirando el antes y el después. */
  conversion: NADA,
  mapa: NADA,
  aplicadas: NADA,
  caidas: NADA,
  seCayeron: NADA,

  confirmadas: NADA,
  salteados: NADA,
  justificacion: NADA,
  bitacora: NADA,
  modoExperto: NADA,
  responsable: NADA,

  pantalla: NADA,
  volverA: NADA,
  alcanzado: NADA,
  esEjemplo: NADA,
  retomada: NADA,
  errorArchivo: NADA,
  leyendo: NADA,
  exportado: NADA,
  destino: NADA,
  conMapaDePrueba: NADA,
  limiteEnLaSalida: NADA,
  salida: NADA,
  entrega: NADA,
  salidaVencida: NADA,
};

/** ¿El dato cambió de verdad, para lo que se calcula con él?

    Del segundo producto las dosis dependen solo de la columna: declarar su unidad no
    mueve ningún mapa. Del límite importan los lotes y las exclusiones. */
function cambioDeVerdad(campo: keyof Estado, a: Estado, b: Estado): boolean {
  if (Object.is(a[campo], b[campo])) return false;
  if (campo === 'producto2') return a.producto2?.columna !== b.producto2?.columna;
  if (campo === 'limite') {
    if (a.limite.clase !== 'cargado' || b.limite.clase !== 'cargado')
      return a.limite.clase !== b.limite.clase;
    return a.limite.lotes !== b.limite.lotes || a.limite.exclusiones !== b.limite.exclusiones;
  }
  return true;
}

function seCaenLasReparaciones(antes: Estado, despues: Estado, campos: readonly (keyof Estado)[]) {
  if (antes.mapa === null && antes.aplicadas.length === 0) return false;
  if (campos.some((c) => AL_CAMBIAR[c].reparaciones === 'todas')) return true;
  const conEstos = new Set(campos.flatMap((c) => AL_CAMBIAR[c].reparaciones as IdReparacion[]));
  if (despues.aplicadas.some((id) => conEstos.has(id))) return true;
  /* Sacar los huecos vive en el límite mismo. Si el límite nuevo ya no los tiene
     sacados, la reparación figuraría aplicada sin estarlo. */
  return (
    despues.aplicadas.includes('quitar-huecos-del-limite') &&
    !(despues.limite.clase === 'cargado' && despues.limite.sinHuecos)
  );
}

/** Un aviso, con todo lo que la persona leyó cuando lo confirmó. */
const loQueDecia = (h: Hallazgo): string =>
  JSON.stringify([h.id, h.sev, h.titulo, h.detalle, h.vars, h.producto, h.registros]);

/** Las confirmaciones y los salteados que siguen hablando del mismo aviso. */
function lasQueSiguen(antes: Estado, despues: Estado, campos: readonly (keyof Estado)[]) {
  const cuantas = antes.confirmadas.size + antes.salteados.size;
  if (cuantas === 0) return null;
  // otro equipo, u otro archivo: no queda nada de lo que se había leído
  if (campos.some((c) => c === 'equipo' || c === 'perfilPropio' || c === 'lectura'))
    return { confirmadas: new Set<string>(), salteados: new Set<string>() };

  const eran = new Map(auditoriaDe(antes).hallazgos.map((h) => [h.id, loQueDecia(h)]));
  const son = new Map(auditoriaDe(despues).hallazgos.map((h) => [h.id, loQueDecia(h)]));
  const igual = (id: string) => eran.has(id) && eran.get(id) === son.get(id);
  const confirmadas = new Set([...antes.confirmadas].filter(igual));
  const salteados = new Set([...antes.salteados].filter(igual));
  return confirmadas.size + salteados.size === cuantas ? null : { confirmadas, salteados };
}

/** La dosis fuera de zona que se declaró como «la mínima» era una del mapa. Con otra
    columna u otro archivo deja de estar declarada, salvo que también esté ahí. */
function fueraDeZonaVieja(v: Estado, e: Estado): Partial<Estado> {
  const sigue = (dosis: number | null, columna: string) =>
    !dosis || !e.lectura || (resumenDeColumna(e, columna)?.distintos.includes(dosis) ?? false);
  const otroArchivo = v.lectura !== e.lectura;
  const p2 = e.producto2;
  return {
    ...((otroArchivo || v.columna !== e.columna) && !sigue(e.fueraDeZona, e.columna)
      ? { fueraDeZona: null }
      : {}),
    ...(p2 && (otroArchivo || v.producto2?.columna !== p2.columna) && !sigue(p2.fueraDeZona, p2.columna)
      ? { producto2: { ...p2, fueraDeZona: null } }
      : {}),
  };
}

/** El estado con el cambio puesto, y sin lo que dejó de valer. */
export function conCambio(v: Estado, cambio: Cambio): Estado {
  const p = typeof cambio === 'function' ? cambio(v) : cambio;
  let e: Estado = { ...v, ...p };
  e = { ...e, ...fueraDeZonaVieja(v, e) };
  const campos = (Object.keys(p) as (keyof Estado)[]).filter((c) => !Object.is(v[c], e[c]));
  if (campos.length === 0) return v;

  /* Aplicar, deshacer y empezar de nuevo traen su propio mapa: son decisiones sobre
     las reparaciones, no datos que cambian por debajo. */
  const traeSuMapa = 'mapa' in p || 'aplicadas' in p;
  let reparaciones: readonly IdReparacion[] = [];
  if (!traeSuMapa && seCaenLasReparaciones(v, e, campos.filter((c) => cambioDeVerdad(c, v, e)))) {
    reparaciones = v.aplicadas;
    e = { ...e, ...sinReparaciones(e), seCayeron: reparaciones.length > 0 };
  }

  if (campos.some((c) => AL_CAMBIAR[c].audita) && !('confirmadas' in p)) {
    const siguen = lasQueSiguen(v, e, campos);
    if (siguen) e = { ...e, ...siguen };
  }

  const seFueron = (antes: ReadonlySet<string>, ahora: ReadonlySet<string>) =>
    [...antes].filter((id) => !ahora.has(id));
  const caidas: Caidas = {
    reparaciones,
    salteados: 'salteados' in p ? [] : seFueron(v.salteados, e.salteados),
    confirmadas: 'confirmadas' in p ? [] : seFueron(v.confirmadas, e.confirmadas),
  };
  const algo = Object.values(caidas).some((x) => x.length > 0);
  return algo ? { ...e, caidas } : e;
}
