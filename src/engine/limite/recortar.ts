/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Operaciones que producen geometría nueva: recortar al límite, quitar la dosis
   sobre las exclusiones y sacar los fragmentos que quedan.

   `medir.ts` solo mide; esto devuelve polígonos. Las dos trabajan igual: se
   proyecta a metros, se opera ahí y se vuelve a grados. Operar en grados daría
   figuras estiradas y distancias que no son metros.

   Nada de esto se aplica solo: cambian superficie y dosis, así que el que las
   llama tiene que mostrar el antes y el después y esperar confirmación
   (regla 3 del proyecto). */

import * as recortador from './recortador';
import type { Anillo, Registro } from '../../io/shp';
import type { PoligonoLimite } from '../../io/limite/modelo';
import { claveDosis, type Dosis, type Mapa } from '../mapa';
import { aHectareas, areaDelAnillo, centroideDe, revisarGeometria } from '../../io/geometria';
import { areaDelRegistro, partesDe } from '../../io/partes';
import { RUIDO_M2 } from './medir';
import {
  cajaDeAnillos,
  proyeccionLocal,
  proyectarAnillo,
  type Proyeccion,
} from './proyeccion';

type Par = [number, number];
type AnilloPlano = Par[];
type Poligono = AnilloPlano[];
type Multi = Poligono[];

const aPoligono = (anillos: readonly Anillo[], p: Proyeccion): Poligono =>
  anillos.map((a) => proyectarAnillo(a, p).map(([x, y]) => [x, y] as Par));

/* Los anillos de UN registro no son «el primero exterior y los demás huecos»: un
   registro multiparte trae varias partes, y el shapefile las distingue por la
   orientación, que muchos programas escriben al revés. Por eso se clasifican por
   contención, igual que el límite del lote (L01).

   Tomar el primer anillo como exterior y restar los demás borraba partes enteras:
   en un archivo real, un registro de 19,79 ha quedaba en 2,03 ha, y con eso se
   medía cuánto caía fuera del límite (encontrado con un archivo de Gon, 30-11-2026). */
const aMulti = (anillos: readonly Anillo[], p: Proyeccion): Multi =>
  partesDe(anillos).map((poli) => aPoligono([poli.exterior, ...poli.huecos], p));

/** El mismo mapa con una figura por registro, cada una con su dosis.

    Lo que sigue trabaja figura por figura: compara el tamaño de cada una, la agranda,
    la junta con la de al lado. Con un registro de varias partes tomaba la primera por
    exterior y el resto por agujeros, y las borraba (D-264). Se pasa por acá a la
    entrada y el resto del código ya vale. */
export function enPartes(mapa: Mapa): Mapa {
  if (mapa.registros.every((r) => r.anillos.length <= 1)) return mapa;
  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  mapa.registros.forEach((r, i) => {
    const d = mapa.dosis[i] ?? [];
    for (const poli of partesDe(r.anillos)) {
      registros.push({ numero: registros.length + 1, tipo: r.tipo, anillos: [poli.exterior, ...poli.huecos] });
      dosis.push([...d]);
    }
  });
  return { ...mapa, registros, dosis };
}

/* polyclip sigue la convención de GeoJSON: exterior antihorario. El shapefile usa
   la contraria: exterior horario, huecos antihorarios. Si no se da vuelta acá, una
   reparación produce un archivo con el exterior invertido, que es exactamente el
   error que L01 existe para atrapar, y además las superficies dan negativas.

   El primer anillo de cada polígono es el exterior y los demás son huecos, así que
   la orientación se fija por posición y no por el signo que venga. */
function aGrados(poli: Poligono, p: Proyeccion): Anillo[] {
  return poli.map((anillo, i) => {
    const enGrados = anillo.map((q) => p.aGrados(q)) as Anillo;
    const debeSerPositiva = i === 0; // exterior horario, huecos al revés
    return areaDelAnillo(enGrados) > 0 === debeSerPositiva
      ? enGrados
      : ([...enGrados].reverse() as Anillo);
  });
}

/** Proyección que abarca todo lo que se va a operar. */
function proyeccionDe(mapa: Mapa, otros: readonly PoligonoLimite[]): Proyeccion {
  const anillos: Anillo[] = [
    ...mapa.registros.flatMap((r) => r.anillos),
    ...otros.flatMap((p) => [p.exterior, ...p.huecos]),
  ];
  const caja = cajaDeAnillos(anillos);
  if (!caja) throw new Error('no hay geometría para recortar');
  return proyeccionLocal(caja);
}

function unir(gs: readonly Poligono[]): Multi {
  if (gs.length === 0) return [];
  const [primero, ...resto] = gs as [Poligono, ...Poligono[]];
  return recortador.unir(primero, ...resto);
}

/** Convierte el resultado de una operación en registros, uno por polígono.

    Recortar puede AUMENTAR la cantidad de objetos: un manchón partido en dos por
    el borde del lote son dos polígonos. El presupuesto de error lo muestra. */
function aRegistros(
  resultado: Multi,
  p: Proyeccion,
  /* La tupla entera, no un valor: cada pedazo que sale del recorte se lleva la
     dosis de TODOS los productos del registro del que salió (D-130). */
  dosis: Dosis,
  desde: number,
): { registros: Registro[]; dosis: Dosis[] } {
  const registros: Registro[] = [];
  const valores: Dosis[] = [];
  let n = desde;
  for (const poli of resultado) {
    if (poli.length === 0) continue;
    const anillos = aGrados(poli, p);
    /* Un pedazo sin superficie no es un polígono: es una astilla que deja el
       recorte cuando dos bordes se tocan. Llevarla al archivo de salida sumaría
       un objeto que el monitor tiene que leer y que no cubre nada. */
    const m2 = Math.abs(areaDelAnillo(anillos[0] as Anillo));
    if (m2 <= RUIDO_M2) continue;
    registros.push({ numero: n++, tipo: 5, anillos });
    valores.push([...dosis]);
  }
  return { registros, dosis: valores };
}

/* ---------- recortar al límite ---------- */

/** Deja solo lo que cae dentro de los lotes elegidos. */
export function recortarAlLimite(mapa: Mapa, lotes: readonly PoligonoLimite[]): Mapa {
  if (lotes.length === 0) return mapa;
  const p = proyeccionDe(mapa, lotes);
  const lote = unir(lotes.map((l) => aPoligono([l.exterior, ...l.huecos], p)));
  if (lote.length === 0) return mapa;

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const corte = recortador.cortar(aMulti(r.anillos, p) as recortador.Geom, lote as recortador.Geom);
    const salida = aRegistros(corte, p, mapa.dosis[i] ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/* ---------- arreglar geometrías inválidas ---------- */

/** Desarma los anillos cruzados y cierra los abiertos (regla G04).

    Una unión de un polígono consigo mismo es lo que deshace un nudo: polyclip corta
    en el cruce y devuelve anillos que cierran. Un «moño» queda partido en dos
    polígonos, así que la cantidad de objetos puede subir y la superficie puede
    bajar —el lóbulo que se contaba dos veces se cuenta una—. Por eso NO es una
    reparación técnica: el presupuesto de error lo muestra antes de aplicar.

    Los registros sanos no se tocan. Pasarlos igual por polyclip les movería
    vértices sin motivo, y el presupuesto mostraría un cambio que no hizo falta.

    Existe porque un archivo con un anillo cruzado frenaba el flujo y la única
    salida era volver al SIG a arreglarlo (pedido de Gon, 30-11-2026). */
export function arreglarGeometria(mapa: Mapa): Mapa {
  const rotos = new Set(revisarGeometria(mapa.registros).map((p) => p.registro));
  if (rotos.size === 0) return mapa;

  const p = proyeccionDe(mapa, []);
  const registros: Registro[] = [];
  const dosis: Dosis[] = [];

  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const d = mapa.dosis[i] ?? [];

    const dejarComoEsta = () => {
      registros.push({ ...r, numero: registros.length + 1 });
      dosis.push(d);
    };

    if (!rotos.has(r.numero)) {
      dejarComoEsta();
      continue;
    }

    let limpio: Multi = [];
    try {
      limpio = recortador.unir(aMulti(r.anillos, p) as recortador.Geom);
    } catch {
      limpio = [];
    }
    const salida = aRegistros(limpio, p, d, registros.length + 1);
    /* Si polyclip no pudo con este registro, se deja como estaba: la regla lo va a
       seguir marcando, que es la verdad, en vez de perder el polígono. */
    if (salida.registros.length === 0) {
      dejarComoEsta();
      continue;
    }
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }

  return { registros, dosis };
}

/* ---------- quitar la dosis sobre las exclusiones ---------- */

/** Le saca a cada polígono la parte que pisa una exclusión. */
export function quitarSobreExclusiones(
  mapa: Mapa,
  exclusiones: readonly PoligonoLimite[],
): Mapa {
  if (exclusiones.length === 0) return mapa;
  const p = proyeccionDe(mapa, exclusiones);
  const excl = unir(exclusiones.map((x) => aPoligono([x.exterior, ...x.huecos], p)));
  if (excl.length === 0) return mapa;

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const resto = recortador.restar(aMulti(r.anillos, p) as recortador.Geom, excl as recortador.Geom);
    const salida = aRegistros(resto, p, mapa.dosis[i] ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/* ---------- fragmentos mínimos ---------- */

const haDe = (r: Registro): number => aHectareas(areaDelRegistro(r));

/** Cuántos fragmentos quedan por debajo del umbral, y cuántas hectáreas suman. */
export function contarFragmentos(
  mapa: Mapa,
  umbralHa: number,
): { cuantos: number; hectareas: number } {
  let cuantos = 0;
  let hectareas = 0;
  for (const r of enPartes(mapa).registros) {
    const ha = haDe(r);
    if (ha < umbralHa) {
      cuantos++;
      hectareas += ha;
    }
  }
  return { cuantos, hectareas };
}

/** Funde las astillas en la zona vecina: toman su dosis y se unen a ella.

    **Por qué no se borran.** Antes esto las sacaba del mapa. Con un archivo real
    de Gon eso se llevaba 4,34 ha —el 20,3 % de lo tratado— y 924 objetos: esa
    superficie quedaba sin prescripción y el equipo no iba a aplicar nada ahí.
    Una astilla no es basura, es lote. Borrar no es una reparación (Gon,
    21-12-2026); recategorizar sí.

    **Qué hace.** Cada polígono más chico que el umbral adopta la dosis de la
    zona grande más cercana y después se unen los de igual dosis. La superficie
    se conserva entera: lo único que cambia es a qué zona pertenece cada astilla,
    y bajan los objetos, que era el problema real de llevarlas al monitor.

    Si NO hay ninguna zona grande, no hay a quién fundirlas y el mapa vuelve como
    entró. Es el caso de un mapa que es todo astillas: ahí lo que corresponde es
    remuestrear, no tocar una por una. */
export function absorberFragmentos(original: Mapa, umbralHa: number): Mapa {
  const mapa = enPartes(original);
  const chica = mapa.registros.map((r) => haDe(r) < umbralHa);
  if (!chica.some(Boolean)) return original;

  const grandes: number[] = [];
  for (let i = 0; i < mapa.registros.length; i++) if (!chica[i]) grandes.push(i);
  if (grandes.length === 0) return original;

  const centros = mapa.registros.map((r) => centroideDe(r));

  const dosis: Dosis[] = mapa.dosis.map((d) => [...(d ?? [])]);
  for (let i = 0; i < mapa.registros.length; i++) {
    if (!chica[i]) continue;
    const c = centros[i];
    if (!c) continue;
    let mejor = -1;
    let mejorD = Infinity;
    for (const j of grandes) {
      const o = centros[j];
      if (!o) continue;
      const dx = o[0] - c[0];
      const dy = o[1] - c[1];
      const d2 = dx * dx + dy * dy;
      if (d2 < mejorD) {
        mejorD = d2;
        mejor = j;
      }
    }
    if (mejor >= 0) dosis[i] = [...(mapa.dosis[mejor] ?? [])];
  }

  /* Unir los de igual dosis es lo que baja los objetos. Sin esto la astilla
     seguiría siendo un objeto aparte, con la dosis del vecino pero suelta. */
  return unirSolapadosDeIgualDosis({ registros: mapa.registros, dosis });
}

/* ---------- G07: unir los solapados de la misma dosis ---------- */

/** Une los polígonos que se pisan y tienen la misma dosis. No cambia la dosis de
    ninguna zona: deja de contar dos veces la superficie compartida, que es el
    problema que informa G07. */
export function unirSolapadosDeIgualDosis(original: Mapa): Mapa {
  const mapa = enPartes(original);
  if (mapa.registros.length < 2) return original;
  const p = proyeccionDe(mapa, []);

  // se agrupa por valor de dosis y se unen los de cada grupo
  const porDosis = new Map<string, number[]>();
  for (let i = 0; i < mapa.registros.length; i++) {
    const clave = claveDosis(mapa.dosis[i]);
    const ya = porDosis.get(clave);
    if (ya) ya.push(i);
    else porDosis.set(clave, [i]);
  }

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (const indices of porDosis.values()) {
    const poligonos = indices.map((i) => aPoligono((mapa.registros[i] as Registro).anillos, p));
    const unido = unir(poligonos);
    const valor = mapa.dosis[indices[0] as number] ?? [];
    const salida = aRegistros(unido, p, valor, registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/** La caja de unos contornos, en metros. */
function cajaPlana(anillos: readonly AnilloPlano[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const a of anillos)
    for (const [x, y] of a) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return { x0, y0, x1, y1, ancho: x1 - x0, alto: y1 - y0 };
}

/** ¿Hay algún manchón que no llega al ancho de trabajo? O sea, si agrandar tendría algo
    que hacer. Lo pregunta M01 antes de mandar a Reparaciones. */
export function hayParaAgrandar(original: Mapa, anchoM: number): boolean {
  if (original.registros.length === 0 || !(anchoM > 0)) return false;
  const p = proyeccionDe(original, []);
  return original.registros.some((r) =>
    partesDe(r.anillos).some((parte) => {
      const c = cajaPlana([proyectarAnillo(parte.exterior, p) as AnilloPlano]);
      return c.ancho < anchoM || c.alto < anchoM;
    }),
  );
}

/** Agranda al ancho de trabajo los manchones que no llegan a esa medida (D-237).

    **Por qué existe.** Un mapa de aplicación por manchones trae polígonos del
    tamaño del píxel con el que se clasificó: en el archivo con el que se midió
    esto, 924 rectángulos de 4,10 × 4,09 m, a 7,96 m de mediana del vecino más
    cercano. No son ruido ni astillas del recorte: son los manchones a tratar, y
    suman 4,34 ha de 21,34, el 20 % del lote.

    Lo que no se puede hacer con ellos es borrarlos, que era la única reparación
    que se ofrecía. Y unirlos tampoco: no se tocan.

    **Qué hace.** Un equipo no coloca menos que su franja. Pasar por encima de un
    manchón de 4 m con 7 m de ancho trata 7 m, no 4: el archivo decía una cosa y
    la máquina iba a hacer otra. Así que cada manchón más angosto que el ancho de
    trabajo se reemplaza por el rectángulo centrado en el mismo lugar que sí lo
    alcanza, y después se unen los que quedaron pisándose. El resultado dice lo
    que de verdad va a pasar en el lote.

    El que ya es más ancho que la franja NO se toca: se copia tal cual, con sus
    vértices y sus huecos. Solo crecen los que no llegaban.

    Crece la superficie y crece el producto, así que no se aplica sola (regla 3) y
    la tabla de costo lo muestra antes. */
export function agrandarAlAncho(original: Mapa, anchoM: number): Mapa {
  if (!hayParaAgrandar(original, anchoM)) return original;
  const mapa = enPartes(original);
  const p = proyeccionDe(mapa, []);

  /* Se agrupa por dosis igual que al unir solapados: el rectángulo agrandado puede
     pisar al vecino, y dos manchones de la MISMA dosis que se pisan son uno solo.
     Los de dosis distinta se dejan pisándose a propósito: fundirlos elegiría una
     dosis por el otro, y esa no es una decisión del conversor (regla 3). */
  const porDosis = new Map<string, Poligono[]>();
  const valorDe = new Map<string, Dosis>();
  for (let i = 0; i < mapa.registros.length; i++) {
    const r = mapa.registros[i] as Registro;
    const enMetros = r.anillos.map((a) => a.map((q) => p.aMetros(q)) as AnilloPlano);
    const { x0, y0, x1, y1, ancho, alto } = cajaPlana(enMetros);
    /* El que ya llega por los dos lados se copia tal cual. Reemplazarlo por su caja
       convertiría cada zona irregular en un rectángulo, que es perder el mapa. */
    const poli: Poligono =
      ancho >= anchoM && alto >= anchoM
        ? aPoligono(r.anillos, p)
        : (() => {
            const cx = (x0 + x1) / 2;
            const cy = (y0 + y1) / 2;
            const w = Math.max(ancho, anchoM) / 2;
            const h = Math.max(alto, anchoM) / 2;
            return [
              [
                [cx - w, cy - h],
                [cx + w, cy - h],
                [cx + w, cy + h],
                [cx - w, cy + h],
                [cx - w, cy - h],
              ] as AnilloPlano,
            ];
          })();
    const clave = claveDosis(mapa.dosis[i]);
    const ya = porDosis.get(clave);
    if (ya) ya.push(poli);
    else {
      porDosis.set(clave, [poli]);
      valorDe.set(clave, mapa.dosis[i] ?? []);
    }
  }

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (const [clave, polis] of porDosis) {
    const salida = aRegistros(unir(polis), p, valorDe.get(clave) ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  return { registros, dosis };
}

/** Cuántas celdas puede tocar UN registro antes de que reconstruir deje de tener
    sentido. Pasado eso el ancho es tan fino comparado con el mapa que la grilla
    no agrupa nada: lo parte. */
const TOPE_CELDAS_POR_REGISTRO = 400;

/** Superficie en m² de un resultado de polyclip, ya en metros. */
function areaPlanaDe(multi: Multi): number {
  let total = 0;
  for (const poli of multi)
    for (let i = 0; i < poli.length; i++) {
      const anillo = poli[i];
      if (!anillo) continue;
      let doble = 0;
      for (let k = 0, j = anillo.length - 1; k < anillo.length; j = k++) {
        const a = anillo[j];
        const b = anillo[k];
        if (a && b) doble += (a[0] - b[0]) * (a[1] + b[1]);
      }
      /* El primer anillo suma y los huecos restan: polyclip devuelve el exterior
         primero, igual que el resto del módulo. */
      total += (i === 0 ? 1 : -1) * Math.abs(doble / 2);
    }
  return total;
}

/** Rehace el mapa sobre una grilla de celdas cuadradas del ancho de trabajo.

    **Por qué existe.** El remuestreo viejo solo cambiaba las dosis y dejaba la
    geometría intacta. Con un mapa de 956 manchones salidos de un píxel de 4 m
    eso no mueve nada: quedan los mismos 956 objetos, las mismas astillas y la
    misma vista previa. Medido sobre un archivo real de Gon, reetiquetar movió
    8 mL sobre 220 L (21-12-2026). El problema no eran las dosis, era el tamaño
    de celda con que se armó el mapa, así que hay que rehacer la celda.

    **Qué hace.** Agrupa los registros en celdas del ancho de trabajo —el
    centroide decide a cuál va cada uno—, le resuelve a cada celda una dosis con
    el criterio que eligió la persona, y emite un cuadrado por celda. Después une
    los cuadrados vecinos de IGUAL dosis, así que el resultado no es una grilla a
    la vista sino zonas limpias: las aristas internas desaparecen.

    Los de dosis distinta no se funden, por lo mismo de siempre: elegir una dosis
    entre dos sería decidir por la persona (regla 3).

    **Qué cuesta.** La superficie cambia, y hacia arriba: un cuadrado cubre
    también lo que dentro de esa celda no tenía prescripción. Es lo mismo que ya
    hace `agrandarAlAncho`, y por el mismo motivo: el equipo aplica en todo su
    ancho igual. No se aplica sola y la tabla de costo lo muestra antes.

    Para que ese crecimiento no se escape del lote, el que llama recorta contra
    el límite cuando hay uno cargado. Eso también saca el escalonado del borde,
    que era la objeción que mantenía al remuestreo sin tocar la geometría.

    `resolver` llega como parámetro y no importado para no cruzar los módulos:
    el criterio vive en las reparaciones, la geometría acá. */
export function reconstruirEnGrilla(
  original: Mapa,
  anchoM: number,
  resolver: (porDosis: ReadonlyMap<number, number>, producto: number) => number,
): Mapa {
  if (original.registros.length === 0 || !(anchoM > 0)) return original;
  const mapa = enPartes(original);
  const p = proyeccionDe(mapa, []);

  /* La caja de cada registro en metros, y la caja de todo, que fija el origen. */
  const cajas = mapa.registros.map((r) => {
    const poli = aPoligono(r.anillos, p);
    let ax = Infinity;
    let ay = Infinity;
    let bx = -Infinity;
    let by = -Infinity;
    for (const anillo of poli)
      for (const [x, y] of anillo) {
        if (x < ax) ax = x;
        if (x > bx) bx = x;
        if (y < ay) ay = y;
        if (y > by) by = y;
      }
    return { poli, ax, ay, bx, by };
  });
  let x0 = Infinity;
  let y0 = Infinity;
  for (const c of cajas) {
    if (c.ax < x0) x0 = c.ax;
    if (c.ay < y0) y0 = c.ay;
  }
  if (!Number.isFinite(x0) || !Number.isFinite(y0)) return original;

  const cuantosP = mapa.dosis.reduce((n, d) => Math.max(n, d.length), 0);
  if (cuantosP === 0) return original;

  /* Remuestrear es ENGROSAR. Si la celda del ancho es más chica que lo que ya
     mide una zona típica, la grilla no agrupa: parte lo que estaba entero y
     devuelve una versión escalonada del mismo mapa. En ese caso no se toca. */
  const areas = mapa.registros
    .map((r) => Math.abs(areaDelAnillo(r.anillos[0] ?? [])))
    .sort((u, v) => u - v);
  const mediana = areas[Math.floor(areas.length / 2)] ?? 0;
  if (anchoM * anchoM < mediana) return original;

  /* Cada registro se reparte entre TODAS las celdas que toca, con la superficie
     que de verdad le cae en cada una. Mandarlo entero a la celda del centroide
     era más barato pero encogía al que es más grande que la celda: se lo
     reemplazaba por un solo cuadrado del ancho y se perdía el resto. */
  const celdas = new Map<string, { porDosis: Map<number, number>[]; nulos: number[] }>();
  for (let i = 0; i < mapa.registros.length; i++) {
    const c = cajas[i];
    if (!c) continue;
    const ix0 = Math.floor((c.ax - x0) / anchoM);
    const ix1 = Math.floor((c.bx - x0) / anchoM);
    const iy0 = Math.floor((c.ay - y0) / anchoM);
    const iy1 = Math.floor((c.by - y0) / anchoM);
    /* Un registro que toca demasiadas celdas significa que el ancho es mucho más
       fino que el mapa: eso no es remuestrear, es partirlo. Se deja como está. */
    if ((ix1 - ix0 + 1) * (iy1 - iy0 + 1) > TOPE_CELDAS_POR_REGISTRO) return original;
    /* Cómo se reparte la superficie del registro entre las celdas que toca.

       NO se usa polyclip acá. Recortar de verdad cada manchón contra cada celda
       daba 18 segundos con el archivo real de Gon, y esta cuenta solo decide QUÉ
       DOSIS gana cada celda: la geometría que sale es la celda entera igual. Se
       reparte en proporción al solape de las CAJAS, que para manchones chicos
       frente a la celda da lo mismo y cuesta cuatro restas.

       El que entra entero en una celda ni se reparte: su superficie es la suya. */
    const propia = areaPlanaDe([c.poli]);
    if (propia <= RUIDO_M2) continue;
    const anchoCaja = Math.max(c.bx - c.ax, 1e-9);
    const altoCaja = Math.max(c.by - c.ay, 1e-9);
    const entero = ix0 === ix1 && iy0 === iy1;
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        const ax = x0 + ix * anchoM;
        const ay = y0 + iy * anchoM;
        let m2 = propia;
        if (!entero) {
          const solapeX = Math.max(0, Math.min(c.bx, ax + anchoM) - Math.max(c.ax, ax));
          const solapeY = Math.max(0, Math.min(c.by, ay + anchoM) - Math.max(c.ay, ay));
          m2 = propia * (solapeX / anchoCaja) * (solapeY / altoCaja);
        }
        if (m2 <= RUIDO_M2) continue;
        const clave = `${ix}|${iy}`;
        let acc = celdas.get(clave);
        if (!acc) {
          acc = {
            porDosis: Array.from({ length: cuantosP }, () => new Map<number, number>()),
            nulos: Array.from({ length: cuantosP }, () => 0),
          };
          celdas.set(clave, acc);
        }
        const ha = aHectareas(m2);
        for (let j = 0; j < cuantosP; j++) {
          const d = (mapa.dosis[i] ?? [])[j];
          /* «Sin dosis» NO es ausencia de dato: es una zona donde el equipo no
             tiene que aplicar. Si no se le contara la superficie, una celda que
             cae mitad sobre una zona sin dosis y mitad sobre una con dosis
             saldría con dosis, y se terminaría aplicando donde no correspondía. */
          if (d === null || d === undefined) {
            acc.nulos[j] = (acc.nulos[j] ?? 0) + ha;
            continue;
          }
          const porDosis = acc.porDosis[j];
          if (porDosis) porDosis.set(d, (porDosis.get(d) ?? 0) + ha);
        }
      }
    }
  }

  /* Un cuadrado por celda, agrupados por dosis para unir los vecinos iguales. */
  const porClave = new Map<string, Poligono[]>();
  const valorDe = new Map<string, Dosis>();
  for (const [clave, acc] of celdas) {
    const partes = clave.split('|');
    const ix = Number(partes[0]);
    const iy = Number(partes[1]);
    const valores: Dosis = acc.porDosis.map((m, j) => {
      if (m.size === 0) return null;
      let conDosis = 0;
      for (const ha of m.values()) conDosis += ha;
      return (acc.nulos[j] ?? 0) > conDosis ? null : resolver(m, j);
    });
    if (valores.every((v) => v === null)) continue;
    const ax = x0 + ix * anchoM;
    const ay = y0 + iy * anchoM;
    const bx = ax + anchoM;
    const by = ay + anchoM;
    const cuadrado: Poligono = [
      [
        [ax, ay],
        [bx, ay],
        [bx, by],
        [ax, by],
        [ax, ay],
      ],
    ];
    const k = claveDosis(valores);
    const ya = porClave.get(k);
    if (ya) ya.push(cuadrado);
    else {
      porClave.set(k, [cuadrado]);
      valorDe.set(k, valores);
    }
  }

  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  for (const [k, polis] of porClave) {
    const salida = aRegistros(unir(polis), p, valorDe.get(k) ?? [], registros.length + 1);
    registros.push(...salida.registros);
    dosis.push(...salida.dosis);
  }
  /* Si la grilla no dejó nada en pie, vuelve el mapa como entró: es preferible no
     cambiar nada a devolver un mapa vacío que la persona no pidió. */
  return registros.length === 0 ? original : { registros, dosis };
}

/* ---------- reparaciones del límite ---------- */

/** Convierte una línea en polígono cerrándola. Para la ruta dibujada a mano. */
export function lineaAPoligono(anillo: Anillo): PoligonoLimite {
  const a = anillo[0] as readonly [number, number];
  const z = anillo[anillo.length - 1] as readonly [number, number];
  const cerrado = a[0] === z[0] && a[1] === z[1] ? anillo : ([...anillo, a] as Anillo);
  return { n: 1, exterior: cerrado, huecos: [], nombre: null };
}

/** Se queda con el contorno exterior de cada lote y descarta los anillos interiores.

    Para los equipos que no admiten huecos (L08, D-140, P-53). Del T100: con anillos
    interiores el control decía que las líneas de perímetro se entrecruzan y no podía
    planificar la ruta; con solo el exterior, salió.

    Las exclusiones NO se tocan, y eso es la mitad de la reparación: `resolver` ya
    puso cada hueco en la lista de exclusiones, así que lo que el control no sabe
    leer sale del contorno y el hueco se sigue midiendo en L06, se sigue informando
    y se sigue escribiendo en la salida como polígono aparte. Borrarlo de verdad
    sería esconder un obstáculo real.

    El lote medido queda más grande, justo por la superficie de los huecos, y eso
    mueve las cifras de L04 y L07. Por eso no se aplica sola (regla 3). */
export const sinHuecosEnElContorno = (lotes: readonly PoligonoLimite[]): PoligonoLimite[] =>
  lotes.map((p) => (p.huecos.length === 0 ? p : { ...p, huecos: [] }));

/** ¿Hay algún hueco que sacar? Sin esto no se ofrece la reparación. */
export const hayHuecosEnElContorno = (lotes: readonly PoligonoLimite[]): boolean =>
  lotes.some((p) => p.huecos.length > 0);

/** Da vuelta los ejes de todos los anillos del límite. */
export const intercambiarEjesDelLimite = (p: PoligonoLimite): PoligonoLimite => ({
  ...p,
  exterior: p.exterior.map(([x, y]) => [y, x] as const),
  huecos: p.huecos.map((h) => h.map(([x, y]) => [y, x] as const)),
});
