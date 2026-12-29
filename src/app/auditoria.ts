/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Puente entre el estado del flujo y el motor de reglas.

   El motor no sabe nada de pantallas y el estado no sabe nada de reglas: este
   archivo es el único que conoce a los dos. Si mañana cambia la interfaz, las
   reglas no se tocan. */

import { auditar, bloqueos, bloqueosQueFrenan, porConfirmar, type Auditoria } from '../engine/motor';
import { totalDeProducto as totalDelContexto } from '../engine/reglas';
import type { Contexto, Producto } from '../engine/contexto';
import { CONFIG } from '../config/app';
import { perfilPorId } from '../profiles/cargar';
import { unidadDelEquipo, type Perfil } from '../profiles/esquema';
import { enMetros, sePuedeReproyectar } from '../io/a-wgs84';
import {
  dosisConvertida,
  esPorDistancia,
  factorEntreBases,
  sePuedeConvertir,
} from '../config/unidades';
import { resumirColumna, type Lectura } from '../io/leer';
import { delProducto, mapaDe, medir, type Mapa } from '../engine/mapa';
import type { Entorno } from '../engine/reparaciones';
import { generacionDeSolapes, solapesDe, type Busqueda } from './solapes';
import { generacionDeMedicion, medicionDe, type Medicion } from './limite-medido';
import type { Estado } from './flujo';

export { bloqueos, bloqueosQueFrenan, porConfirmar };
export type { Auditoria };
export type { Hallazgo } from '../engine/contexto';

/** El perfil del equipo elegido.

    Puede ser uno de `data/perfiles/` o el que armó la persona desde un archivo que
    ya anduvo, que no está en ningún lado salvo el estado (M9, bloque 3). El id del
    propio lleva el prefijo `propio-`, así que no puede tapar a uno del repositorio. */
export const perfilDe = (e: Estado): Perfil | null =>
  e.perfilPropio && e.perfilPropio.id === e.equipo ? e.perfilPropio : perfilPorId(e.equipo);

/** La unidad que pide el equipo elegido para la tarea declarada, si la declara. */
const unidadQuePide = (e: Estado): string | undefined => {
  const p = perfilDe(e);
  return p ? unidadDelEquipo(p, e.tarea) : undefined;
};

/** Los productos TAL COMO LOS DECLARÓ la persona, en orden. Siempre hay al menos uno.

    Es lo que se muestra y se edita en el paso Datos: la unidad en la que viene el
    archivo, el total que piensa aplicar, la dosis de fuera de zona. No cambia
    cuando se aplica una conversión. */
export function productosDeclaradosDe(e: Estado): [Producto, ...Producto[]] {
  const primero: Producto = {
    columna: e.columna,
    unidad: e.unidad,
    distanciaSurco: e.distanciaSurco,
    incremento: e.incremento,
    clase: e.clase,
    fueraDeZona: e.fueraDeZona,
    totalEsperado: e.totalEsperado,
    marbeteMinimo: e.marbeteMinimo,
    marbeteMaximo: e.marbeteMaximo,
  };
  return e.producto2 ? [primero, e.producto2] : [primero];
}

/** Los productos DEL MAPA DE TRABAJO: lo declarado, con la conversión de unidad
    aplicada si se aplicó alguna.

    Es lo que miran las reglas, el informe, la exportación y la hoja de prueba,
    porque es lo que tienen las dosis del mapa. Con la unidad se convierten las dos
    cosas que estaban en esa unidad y se verían con la etiqueta nueva: la dosis de
    fuera de zona y el total esperado. Dejarlas como estaban sería mostrar un
    número viejo con una unidad nueva.

    Solo el primer producto: el perfil declara un canal (P-43). */
export function productosDe(e: Estado): [Producto, ...Producto[]] {
  const [primero, ...resto] = productosDeclaradosDe(e);
  const c = e.conversion;
  if (!c) return [primero, ...resto];
  /* El total esperado no se convierte con el factor de la dosis sino con el de las
     bases: sem/m a sem/ha multiplica las dosis por 19.231 y deja el total en
     semillas, igual que antes. */
  const entreBases = factorEntreBases(c.de, c.a) ?? 1;
  return [
    {
      ...primero,
      unidad: c.a,
      fueraDeZona: primero.fueraDeZona === null ? null : dosisConvertida(primero.fueraDeZona, c.factor),
      totalEsperado:
        primero.totalEsperado === null ? null : Math.round(primero.totalEsperado * entreBases * 100) / 100,
      /* El rango del marbete son DOSIS, así que se convierte con el factor de la
         dosis y no con el de las bases, igual que la dosis de fuera de zona.
         Dejarlo sin convertir sería comparar las dosis nuevas contra un rango
         viejo, que es peor que no comparar nada. */
      marbeteMinimo:
        primero.marbeteMinimo === null ? null : dosisConvertida(primero.marbeteMinimo, c.factor),
      marbeteMaximo:
        primero.marbeteMaximo === null ? null : dosisConvertida(primero.marbeteMaximo, c.factor),
    },
    ...resto,
  ];
}

/** El resumen de la columna de cada producto, en el mismo orden. */
export function resumenesDe(e: Estado) {
  return productosDe(e).map((p) => resumenDeColumna(e, p.columna));
}

/* Mientras no hubo reparaciones, `e.mapa` es null y el mapa de trabajo se deriva
   de la lectura. Eso devolvía un objeto NUEVO en cada llamada, y como la medición
   contra el límite se guarda contra el mapa, la clave nunca coincidía: con el
   límite cargado, cada tecla volvía a medir 1,6 s (medido en el navegador con el
   archivo de Gon, 17-12-2026).

   El mapa derivado depende solo de la lectura y de qué columnas se eligieron.
   Escribir un total no cambia ninguna de las dos, así que se devuelve el mismo
   objeto hasta que alguna cambie de verdad. */
const mapaDerivado = new WeakMap<object, { firma: string; mapa: Mapa }>();

/** El mapa de trabajo. Si todavía no hay ninguno, se arma desde la lectura. */
export function mapaDeTrabajo(e: Estado): Mapa | null {
  if (e.mapa) return e.mapa;
  if (!e.lectura) return null;
  const clave = e.lectura as unknown as object;
  const firma = productosDe(e)
    .map((p) => p.columna)
    .join('\u0000');
  const guardado = mapaDerivado.get(clave);
  if (guardado && guardado.firma === firma) return guardado.mapa;
  const mapa = mapaDe(e.lectura, resumenesDe(e));
  mapaDerivado.set(clave, { firma, mapa });
  return mapa;
}

/** Cuántas geometrías quedan, contando sobre el mapa de trabajo. */
export function poligonosActuales(e: Estado): number {
  return mapaDeTrabajo(e)?.registros.length ?? 0;
}

export function resumenDosis(e: Estado) {
  return resumenDeColumna(e, e.columna);
}

export function resumenDeColumna(e: Estado, columna: string) {
  if (!e.lectura || !columna) return null;
  if (!e.lectura.dbf.campos.some((c) => c.nombre === columna)) return null;
  return resumirColumna(e.lectura, columna);
}

/** La dosis más baja de la columna que no sea cero: la «mínima» fuera de zona. */
export function dosisMinima(e: Estado, columna: string): number | null {
  const conProducto = (resumenDeColumna(e, columna)?.distintos ?? []).filter((d) => d > 0);
  return conProducto.length > 0 ? Math.min(...conProducto) : null;
}

/** ¿Hace falta el distanciamiento entre surcos?

    En dos casos, y el segundo no era obvio: cuando la dosis del archivo está por
    metro de surco, y cuando la que pide el equipo lo está. Con un archivo en
    Ksem/ha y un equipo que pide sem/m, P09 mandaba a declarar el distanciamiento
    en Datos y el campo no aparecía, porque la unidad declarada es por hectárea.
    Era un bloqueo sin salida.

    El dato lo declara el productor y la app no lo deduce de ningún lado (D-134). */
export const haceFaltaElSurco = (e: Estado): boolean => {
  if (esPorDistancia(e.unidad)) return true;
  const esperada = unidadQuePide(e);
  return Boolean(esperada && esperada !== e.unidad && esPorDistancia(esperada));
};

/** Una columna que es un numerador de filas y no una dosis. Es un nombre, no una
    medicion: no alcanza para descartarla, pero si para no proponerla. */
export const pareceIdentificador = (nombre: string): boolean =>
  /^(id|fid|objectid|gid)$/i.test(nombre);

/** Columna de dosis que conviene proponer: la que se llama como se suele llamar. */
export function columnaSugerida(l: Lectura): string | null {
  const nombres = l.columnasNumericas.map((c) => c.nombre);
  const preferida = nombres.find((n) => /^(dosis|dose|rate|vra|taxa|prescr)/i.test(n));
  if (preferida) return preferida;
  const noId = nombres.find((n) => !pareceIdentificador(n));
  return noId ?? nombres[0] ?? null;
}

/* El contexto se arma UNA VEZ por estado (D-211).

   `contextoDe` se llamaba de nuevo en cada pintado y varias veces por pintado: dos
   para la pantalla y una más adentro de `auditoriaDe`. Con el lote de ejemplo eso
   era 0,7 ms y no se notaba; con un archivo real y el límite cargado, cada armado
   mide la prescripción contra el límite y eso tarda 1,66 s, así que una tecla
   costaba casi 5 segundos de cuentas repetidas (medido el 17-12-2026).

   El estado es inmutable: cada cambio hace uno nuevo. Así que guardarlo contra el
   propio estado es exacto, no una aproximación: el mismo estado da el mismo
   contexto, siempre. Es un WeakMap, así que los estados viejos se van solos.

   Las generaciones del worker entran en la cuenta porque contesta más tarde SIN
   que cambie el estado: sin eso, un contexto guardado con `solapes: null` o con el
   límite a medio medir se quedaría en «todavía no se sabe» para siempre. */
const contextoGuardado = new WeakMap<Estado, { gen: number; contexto: Contexto | null }>();

/* Las dos cuentas del worker, en un número. Si cualquiera contestó, lo guardado
   quedó viejo. */
const generacionDelHilo = () => generacionDeSolapes() + generacionDeMedicion();

export function contextoDe(e: Estado): Contexto | null {
  const guardado = contextoGuardado.get(e);
  if (guardado && guardado.gen === generacionDelHilo()) return guardado.contexto;
  const contexto = armarContexto(e);
  /* La generación se anota DESPUÉS de armar: armarlo puede calcular los solapes
     ahí mismo (cuando no hay worker) y eso ya la sube. Leyéndola antes, el
     contexto recién hecho nacía viejo y se rehacía en la llamada siguiente. */
  contextoGuardado.set(e, { gen: generacionDelHilo(), contexto });
  return contexto;
}

/** Una fecha en `aaaa-mm-dd`, en la zona horaria de quien lo está usando. */
export function fechaLocal(d: Date): string {
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function armarContexto(e: Estado): Contexto | null {
  if (!e.lectura) return null;
  const mapa = mapaDeTrabajo(e);
  if (!mapa) return null;
  const productos = productosDe(e);
  const busqueda = solapesDelEstado(e);
  return {
    lectura: e.lectura,
    mapa,
    cifras: medir(mapa),
    perfil: perfilDe(e),
    productos,
    resumenes: resumenesDe(e),
    indiceProducto: 0,
    /* Los campos del primer producto, que es el que ve una regla que no es
       `porProducto`. Salen del producto y no del estado para que una conversión
       aplicada llegue a las reglas: si no, la dosis estaría en una unidad y la
       regla la compararía contra la otra. */
    ...productos[0],
    resumen: resumenDosis(e),
    conversion: e.conversion,
    limite: limiteMedidoContra(e.limite, mapa),
    midiendoLimite: midiendoElLimite(e.limite, mapa),
    tarea: e.tarea,
    anchoDeTrabajo: e.anchoDeTrabajo,
    fechaDelDato: e.fechaDelDato,
    /* La fecha de hoy entra como dato y no la lee el motor: ver `Contexto.hoy`.
       Se corta a aaaa-mm-dd en hora local, que es el día que la persona ve en su
       calendario; en UTC un trabajo de la tarde en San Luis ya sería mañana. */
    hoy: fechaLocal(new Date()),
    solapes: busqueda?.solapes ?? null,
    solapesSinComparar: busqueda?.sinComparar ?? [],
    umbralBalance: CONFIG.umbralBalance,
    excedenteTolerado: CONFIG.excedenteTolerado,
    superposicionMinima: CONFIG.superposicionMinima,
    areaDeTrabajo: CONFIG.areaDeTrabajo,
    salteados: e.salteados,
    modoExperto: e.modoExperto,
  };
}

/* Las mediciones del límite se recalculan contra el mapa DE TRABAJO, no se guardan
   en el estado.

   Antes se calculaban una sola vez, al responder L02, y después de recortar las
   reglas L04 y L05 seguían mostrando los números viejos: decían que había 52 ha
   afuera cuando ya no quedaba ninguna. Cada reparación vuelve a correr la
   auditoría (docs/06 §6), así que la medición tiene que seguir al mapa. */
/* Medir la prescripción contra el límite depende de la geometría y del límite, no
   de las dosis: escribir un número no mueve un polígono. Con 956 registros cuesta
   1,66 s, así que se guarda contra el mapa, cuya identidad solo cambia cuando el
   mapa cambia de verdad (una reparación, otra columna). */
/* La medición contra el límite sale de `limite-medido.ts`, que la calcula en el
   worker y la guarda contra el mapa (D-216).

   Puede estar `'calculando'`, y eso NO es «no se pudo medir»: es «todavía no se
   sabe». Al estado le llega `medida: null` en los dos casos, porque el estado solo
   guarda el resultado; cuál de los dos pasó lo dice `midiendoLimite`, que es lo
   que miran L04 a L07 para poner el motivo correcto. */
function limiteMedidoContra(
  limite: Estado['limite'],
  mapa: Mapa,
  deFondo = false,
): Estado['limite'] {
  const m = medicionDelEstado(limite, mapa, deFondo);
  if (m === 'nada-que-medir') return limite;
  return { ...(limite as Extract<Estado['limite'], { clase: 'cargado' }>), medida: m === 'calculando' ? null : m };
}

const midiendoElLimite = (limite: Estado['limite'], mapa: Mapa): boolean =>
  medicionDelEstado(limite, mapa) === 'calculando';

/** `'nada-que-medir'` es «no hay límite cargado, o no hay contra qué medirlo». */
function medicionDelEstado(
  limite: Estado['limite'],
  mapa: Mapa,
  deFondo = false,
): Medicion | 'nada-que-medir' {
  if (limite.clase !== 'cargado' || !limite.respuesta) return 'nada-que-medir';
  /* Con el mapa en metros no hay medición que valga (D-257). */
  if (enMetros(mapa.crs)) return null;
  if (mapa.registros.length === 0) return null;
  if (limite.lotes.length === 0 && limite.exclusiones.length === 0) return null;
  return medicionDe(
    mapa as unknown as object,
    mapa.registros,
    limite.lotes,
    limite.exclusiones,
    mapa.registros.map((r) => r.numero),
    deFondo,
  );
}

/* G07 mira la prescripcion contra si misma, asi que no necesita el limite.
   Se calcula aparte porque es lo mas caro del contexto: con muchos poligonos son
   muchas intersecciones. */
/* Los solapes salen de `solapes.ts`, que los calcula en otro hilo y los guarda
   contra el archivo (D-209, D-210).

   Puede devolver `null`, y eso NO es «no hay solapes»: es «todavía no se sabe».
   Se pasa tal cual al contexto, porque G07 tiene que poder declararse no
   verificable en vez de limpia. Taparlo con `[]` sería dar por auditado lo que no
   se miró, que es exactamente lo que esta herramienta no puede hacer. */
const SIN_SOLAPES: Busqueda = { solapes: [], sinComparar: [] };

function solapesDelEstado(
  e: Estado,
  mapa: Mapa | null = mapaDeTrabajo(e),
  deFondo = false,
): Busqueda | null {
  if (!mapa || mapa.registros.length < 2) return SIN_SOLAPES;
  /* En metros G07 no corre, así que este vacío no lo lee nadie. No se busca porque lo
     que saliera quedaría guardado contra el archivo y valdría después, en grados. */
  if (enMetros(mapa.crs)) return SIN_SOLAPES;
  return solapesDe(
    e.lectura as unknown as object | null,
    mapa.registros,
    mapa.dosis,
    mapa.registros.map((r) => r.numero),
    deFondo,
  );
}

const VACIA: Auditoria = { hallazgos: [], noVerificables: [], limpias: [], reglasCorridas: [] };

/* Una por contexto: la piden la pantalla, la puerta de salida y `conCambio`. */
const auditadas = new WeakMap<Contexto, Auditoria>();

export function auditoriaDe(e: Estado): Auditoria {
  const c = contextoDe(e);
  if (!c) return VACIA;
  const ya = auditadas.get(c);
  if (ya) return ya;
  const a = auditar(c);
  auditadas.set(c, a);
  return a;
}

/* El entorno de las reparaciones se arma acá y no en la pantalla: así la pantalla
   no tiene que acordarse de pasar el límite ni los umbrales, y no hay dos copias
   que se desincronicen. */
/* Cuántos de los solapes son de la misma dosis. Mientras la búsqueda corre en
   otro hilo no se sabe, y entonces no se dice nada: el campo queda sin poner y la
   opción no se ofrece, que es lo prudente. */
function solapesDeIgualDosis(e: Estado): { solapesIguales?: number } {
  const c = contextoDe(e);
  if (!c || c.solapes === null) return {};
  return { solapesIguales: c.solapes.filter((s) => s.iguales).length };
}

export function entornoDe(e: Estado): Entorno {
  const cargado = e.limite.clase === 'cargado' ? e.limite : null;
  /* El del ARCHIVO y no el del mapa: deshacer rehace todo desde el original, así que
     hace falta aunque el mapa ya esté en WGS84. */
  const crs = e.lectura?.crs;
  return {
    perfil: perfilDe(e),
    toleranciaTecnica: CONFIG.toleranciaTecnica,
    toleranciaSimplificacion: CONFIG.toleranciaSimplificacion,
    fragmentoMinimoHa: CONFIG.fragmentoMinimoHa,
    ...(e.anchoDeTrabajo && e.anchoDeTrabajo > 0 ? { anchoDeTrabajo: e.anchoDeTrabajo } : {}),
    /* Solo si reproyectar va a mover algo. Con un datum sin parámetros, `proj4`
       devuelve el punto donde estaba: ofrecer la reparación sería ofrecer algo que
       no funciona, y la persona se llevaría el archivo creyendo que lo arregló
       (ADR 0003, D-150). */
    ...(crs && 'wkt' in crs && sePuedeReproyectar(crs, e.lectura?.caja ?? null)
      ? { wktOrigen: crs.wkt }
      : {}),
    enMetros: enMetros(mapaDeTrabajo(e)?.crs),
    ...(cargado ? { lotes: cargado.lotes, exclusiones: cargado.exclusiones } : {}),
    ...solapesDeIgualDosis(e),
    ...conversionPendiente(e),
  };
}

/** La conversión de unidad que haría falta, si hace falta y se puede hacer.

    Va de la unidad DECLARADA a la que pide el equipo, no de la de trabajo. Es lo
    que hace que rehacer las reparaciones desde el original vuelva a dar lo mismo:
    si saliera de la unidad de trabajo, al rehacer una conversión ya aplicada el
    factor sería 1 y el mapa quedaría en la unidad vieja con el estado diciendo que
    está en la nueva. Por eso también cambiar de equipo, de unidad o de
    distanciamiento da de baja la conversión: así esta cuenta siempre vale. */
function conversionPendiente(e: Estado): Pick<Entorno, 'conversion'> {
  const esperada = unidadQuePide(e);
  if (!esperada || !e.unidad || esperada === e.unidad) return {};
  if (!sePuedeConvertir(e.unidad, esperada, e.distanciaSurco).se) return {};
  return { conversion: { de: e.unidad, a: esperada, distanciaSurco: e.distanciaSurco } };
}

/** El contexto que quedaría después de aplicar una reparación, para poder avisar
    si hace saltar otra regla antes de confirmarla (F-R17).

    `ocupaMas`: la reparación agranda figuras, así que puede encimarlas o sacarlas del
    lote. Las demás recortan o juntan, y ahí vale lo que ya se sabía. Sin esto se
    comparaba contra las superposiciones de antes y nunca empeoraba nada (D-266). La
    cuenta corre de fondo, y si se aplica es la misma: no se repite. */
export function contextoCon(e: Estado, mapa: Mapa, ocupaMas = false): Contexto | null {
  const c = contextoDe(e);
  if (!c) return null;
  const queda = { ...c, mapa, cifras: medir(mapa) };
  if (!ocupaMas) return queda;
  const busqueda = solapesDelEstado(e, mapa, true);
  return {
    ...queda,
    solapes: busqueda?.solapes ?? null,
    solapesSinComparar: busqueda?.sinComparar ?? [],
    limite: limiteMedidoContra(e.limite, mapa, true),
    midiendoLimite: medicionDelEstado(e.limite, mapa, true) === 'calculando',
  };
}

/** El total que sale del archivo, en la unidad base (litros, kilos, semillas).
    `null` = no se puede calcular: falta el distanciamiento entre surcos. */
export function totalDeProducto(e: Estado): number | null {
  return totalDeProductoDe(e, 0);
}

/** Cuántas hectáreas lleva cada dosis en el mapa con el que se trabaja, de menor a
    mayor. Antes las pantallas lo sacaban del archivo original: después de una
    reparación mostraban la superficie vieja al lado del producto nuevo (D-266). */
export function repartoDe(e: Estado, i = 0): { dosis: number; hectareas: number }[] {
  const c = contextoDe(e);
  if (!c) return [];
  return [...delProducto(c.cifras, i).repartoDosis]
    .map(([dosis, hectareas]) => ({ dosis, hectareas }))
    .sort((a, b) => a.dosis - b.dosis);
}

/** Las hectáreas del mapa con el que se trabaja. */
export const hectareasActuales = (e: Estado): number => contextoDe(e)?.cifras.hectareas ?? 0;

/** El total de UN producto: cada uno tiene su unidad y su cuenta (D-130). */
export function totalDeProductoDe(e: Estado, i: number): number | null {
  const c = contextoDe(e);
  if (!c) return 0;
  const p = c.productos[i];
  if (!p) return null;
  return totalDelContexto({ ...c, ...p, indiceProducto: i });
}
