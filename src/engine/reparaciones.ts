/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Las reparaciones.

   Dos familias (docs/01 §6):
   - **Técnicas**: cambian el archivo, no la superficie ni la dosis. Se pueden
     aplicar solas y quedan en el informe.
   - **Con presupuesto de error**: cambian superficie o dosis. **Nunca** se aplican
     solas. Se muestra el antes y el después y se espera confirmación.

   La familia no se declara: se comprueba. Cada reparación devuelve el mapa nuevo y
   el presupuesto medido sobre las cifras reales, y `esTecnica` decide mirando esas
   cifras. Si una reparación que se cree técnica mueve hectáreas, deja de serlo. */

import proj4 from 'proj4';
import type { Anillo, Registro } from '../io/shp';
import { aHectareas, areaDelRegistro, celdasDe } from '../io/geometria';
import {
  claveDosis,
  cuantosProductos,
  delProducto,
  esTecnica,
  medir,
  presupuesto,
  type Dosis,
  type Mapa,
  type Presupuesto,
} from './mapa';
import type { Perfil } from '../profiles/esquema';
import { dosisConvertida, sePuedeConvertir, type Conversion } from '../config/unidades';
import type { Clave } from '../i18n/index';
import type { PoligonoLimite } from '../io/limite/modelo';
import {
  arreglarGeometria,
  contarFragmentos,
  eliminarFragmentos,
  hayHuecosEnElContorno,
  quitarSobreExclusiones,
  recortarAlLimite,
  sinHuecosEnElContorno,
  agrandarAlAncho,
  unirSolapadosDeIgualDosis,
} from './limite/recortar';
import { prepararMedicion, superficieDeLotes } from './limite/medir';

export type IdReparacion =
  | 'arreglar-geometria'
  | 'agrupar-multiparte'
  | 'simplificar'
  | 'reducir-clases'
  | 'agrandar-al-ancho'
  | 'remuestrear-mayor'
  | 'remuestrear-menor'
  | 'remuestrear-promedio'
  | 'remuestrear-dominante'
  | 'intercambiar-ejes'
  | 'recortar-rango'
  | 'reproyectar'
  | 'convertir-unidad'
  // las del limite del lote (docs/06 6)
  | 'recortar-al-limite'
  | 'quitar-sobre-exclusiones'
  | 'eliminar-fragmentos'
  | 'unir-solapados'
  // la unica que repara el limite y no la prescripcion (L08, P-53)
  | 'quitar-huecos-del-limite';

export type Familia = 'tecnica' | 'con-costo';

export type Opcion = {
  id: IdReparacion;
  titulo: Clave;
  detalle: Clave;
  /** Lo que la reparación dice de sí misma. Se contrasta contra las cifras. */
  familiaDeclarada: Familia;
  /** Qué bloqueo o advertencia resuelve. */
  resuelve: string[];
  /** Advertencia propia de la opción, si la tiene. */
  nota?: Clave;
};

export type Resultado = {
  opcion: Opcion;
  mapa: Mapa;
  presupuesto: Presupuesto;
  /** La familia real, medida. Puede no coincidir con la declarada. */
  familia: Familia;
  /** Lo que la reparación cambia FUERA del mapa.

      Hoy solo la conversión de unidad: las dosis quedan en otra unidad, y si el
      estado no la acompaña los totales pasan a estar mal sin que nada lo note. Es
      la mitad de la reparación, no un detalle: quien la aplica tiene que guardarla. */
  cambiaUnidad?: Conversion;
  /** Lo que la reparación cambia en el LÍMITE del lote y no en la prescripción.

      Igual que `cambiaUnidad`, es la reparación entera y no un detalle: el mapa
      vuelve igual que entró, así que quien la aplica tiene que guardar esto o no
      pasa nada. */
  cambiaLimite?: CambioDelLimite;
};

/** El límite como queda después de repararlo, con lo que costó medido sobre él.

    El presupuesto de error se mide sobre las cifras de la PRESCRIPCIÓN, y una
    reparación del límite no la toca: medida ahí, daría cero y saldría técnica. El
    costo está en otro lado y se mide en su lugar, que es la superficie del lote
    —de ahí salen las cifras de L04 y L07—. La familia se sigue midiendo, no se
    cree: lo único que cambia es sobre qué se mide. */
export type CambioDelLimite = {
  lotes: PoligonoLimite[];
  /** Hectáreas de los lotes elegidos, antes y después. */
  haAntes: number;
  haDespues: number;
};

/** ¿La reparación mueve la superficie del lote más allá de la tolerancia?
    Es el `esTecnica` del límite: la misma cuenta, sobre las hectáreas del lote. */
export function mueveElLote(c: CambioDelLimite | undefined, tolerancia: number): boolean {
  if (!c) return false;
  if (!(c.haAntes > 0)) return Math.abs(c.haDespues) > 0;
  return Math.abs(c.haDespues - c.haAntes) / c.haAntes > tolerancia;
}

/* ---------- utilidades de geometría ---------- */

const copiar = (m: Mapa): Mapa => ({
  registros: m.registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => [...a]) })),
  dosis: [...m.dosis],
});

/** Douglas-Peucker sobre un anillo cerrado. La tolerancia va en grados. */
export function simplificarAnillo(anillo: Anillo, tolerancia: number): Anillo {
  if (anillo.length <= 4) return anillo;
  const puntos = anillo.slice(0, -1);

  const distancia = (p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const largo = Math.hypot(dx, dy);
    if (largo === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / largo;
  };

  const dp = (ps: readonly (readonly [number, number])[]): (readonly [number, number])[] => {
    if (ps.length < 3) return [...ps];
    let peor = 0;
    let indice = 0;
    for (let i = 1; i < ps.length - 1; i++) {
      const d = distancia(ps[i]!, ps[0]!, ps[ps.length - 1]!);
      if (d > peor) {
        peor = d;
        indice = i;
      }
    }
    if (peor <= tolerancia) return [ps[0]!, ps[ps.length - 1]!];
    return [...dp(ps.slice(0, indice + 1)).slice(0, -1), ...dp(ps.slice(indice))];
  };

  const salida = dp(puntos);
  // un polígono necesita 3 vértices distintos más el cierre
  if (salida.length < 3) return anillo;
  return [...salida, salida[0] as [number, number]] as Anillo;
}

/** 1. Agrupar en multiparte por dosis. No toca ni un vértice: solo junta objetos.

    Agrupa por la tupla entera: con siembra y fertilización juntas, dos polígonos
    solo se pueden unir si coinciden en los dos productos (D-130). Por eso con dos
    productos quedan más grupos que con uno, y P04 se vuelve más fácil de tocar. */
function agruparMultiparte(m: Mapa): Mapa {
  const porDosis = new Map<string, { anillos: Anillo[]; dosis: Dosis; numero: number }>();
  for (let i = 0; i < m.registros.length; i++) {
    const r = m.registros[i] as Registro;
    const d = m.dosis[i] ?? [];
    const clave = claveDosis(d);
    const ya = porDosis.get(clave);
    if (ya) ya.anillos.push(...r.anillos);
    else porDosis.set(clave, { anillos: [...r.anillos], dosis: d, numero: r.numero });
  }
  const registros: Registro[] = [];
  const dosis: Dosis[] = [];
  let n = 1;
  for (const g of porDosis.values()) {
    registros.push({ numero: n++, tipo: 5, anillos: g.anillos });
    dosis.push([...g.dosis]);
  }
  return { registros, dosis };
}

/** 3. Simplificar con tolerancia. Saca vértices y mueve un poco los bordes. */
function simplificar(m: Mapa, toleranciaMetros: number): Mapa {
  const tol = toleranciaMetros / 111320;
  return {
    registros: m.registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => simplificarAnillo(a, tol)) })),
    dosis: [...m.dosis],
  };
}

/** 4. Reducir clases de dosis. Cambia la dosis, no la geometría.

    Con varios productos reduce TODOS a la misma cantidad de clases. Reducir uno
    solo no baja la cantidad de combinaciones distintas, que es lo que hace falta
    para que agrupar en multiparte sirva de algo, y además agregaría una pregunta
    más a una pantalla donde cada opción cuesta leerla. */
function reducirClases(m: Mapa, cuantas: number): Mapa {
  const cuantosP = cuantosProductos(m);
  let salida = m;
  for (let p = 0; p < cuantosP; p++) salida = reducirUnProducto(salida, cuantas, p);
  return salida === m ? copiar(m) : salida;
}

function reducirUnProducto(m: Mapa, cuantas: number, p: number): Mapa {
  const valores = [...new Set(m.dosis.map((d) => d[p]).filter((d): d is number => d !== null && d !== undefined))].sort(
    (a, b) => a - b,
  );
  if (valores.length <= cuantas) return m;

  // k clases por cuantiles, y cada una toma la dosis media de su grupo ponderada
  // por superficie: así el producto total se mueve lo menos posible
  const grupos: number[][] = Array.from({ length: cuantas }, () => []);
  valores.forEach((v, i) => {
    const g = Math.min(cuantas - 1, Math.floor((i * cuantas) / valores.length));
    (grupos[g] as number[]).push(v);
  });

  const hectareasDe = new Map<number, number>();
  for (let i = 0; i < m.registros.length; i++) {
    const d = (m.dosis[i] ?? [])[p];
    if (d === null || d === undefined) continue;
    hectareasDe.set(d, (hectareasDe.get(d) ?? 0) + aHectareas(areaDelRegistro(m.registros[i] as Registro)));
  }

  const nuevaDosis = new Map<number, number>();
  for (const g of grupos) {
    if (g.length === 0) continue;
    let suma = 0;
    let ha = 0;
    for (const v of g) {
      const h = hectareasDe.get(v) ?? 0;
      suma += v * h;
      ha += h;
    }
    const media = ha > 0 ? suma / ha : (g.reduce((a, b) => a + b, 0) / g.length);
    for (const v of g) nuevaDosis.set(v, Math.round(media * 100) / 100);
  }

  return {
    registros: m.registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => [...a]) })),
    dosis: m.dosis.map((tupla) =>
      tupla.map((d, j) => (j !== p || d === null || d === undefined ? (d ?? null) : (nuevaDosis.get(d) ?? d))),
    ),
  };
}


/** 14. Remuestrear al ancho de trabajo.

    **El problema.** Una prescripción dibujada para un dron, con celdas de 4 m,
    no la puede ejecutar un equipo terrestre de 24 m de botalón: el barral aplica
    UNA dosis en todo su ancho. Las celdas finas no se pierden, se promedian solas
    dentro de la máquina, y lo que se aplica deja de ser lo que dice el mapa. M01
    detecta ese desajuste; esta reparación lo arregla.

    **Qué hace, y qué NO hace.** Agrupa los registros en celdas del ancho de
    trabajo y le pone a todos los de una celda la misma dosis: la media ponderada
    por superficie de lo que había. **La geometría no se toca.** Solo cambian las
    dosis, así que la superficie tratada queda igual al milímetro y el producto
    total se mueve lo mínimo que permite la media ponderada.

    Se eligió así, y no recortando contra una grilla nueva, porque recortar
    cambiaría el contorno del trabajo: la huella pasaría a ser un escalonado
    pegado a la grilla, y eso es mover superficie para resolver un problema de
    dosis. Cambiar solo la dosis alcanza, porque el equipo ya no ve variación por
    debajo de su ancho.

    **Limitación conocida, a propósito.** La celda es cuadrada, del ancho de
    trabajo. En un terrestre la celda real no es cuadrada: a lo ancho manda el
    botalón, pero a lo largo manda la velocidad por el tiempo de respuesta del
    controlador, que suele dar menos. Una celda cuadrada es la opción
    conservadora: nunca promete una resolución que la máquina no tenga, aunque
    puede tirar detalle longitudinal que sí podría ejecutar. Afinar eso pide dos
    datos más por trabajo —velocidad y tiempo de respuesta— y queda pendiente.

    El centroide decide a qué celda va cada registro. Uno que cae justo sobre el
    borde entra en una sola celda, no en las dos; con celdas del ancho de un
    botalón y registros mucho más chicos, el error de borde es despreciable al
    lado del que se está corrigiendo. */
export type CriterioRemuestreo = 'mayor' | 'menor' | 'promedio' | 'dominante';

/** La dosis que queda en una celda, segun el criterio.

    `hectareasPorDosis` trae cuanta superficie ocupa cada valor dentro de la celda.
    Nunca llega vacio: el que llama ya descarto las celdas sin dosis. */
function resolverCelda(
  hectareasPorDosis: ReadonlyMap<number, number>,
  criterio: CriterioRemuestreo,
  paso: number | null,
): number {
  const valores = [...hectareasPorDosis.keys()];
  if (criterio === 'mayor') return Math.max(...valores);
  if (criterio === 'menor') return Math.min(...valores);

  if (criterio === 'dominante') {
    /* La que mas superficie cubre. Empate: la menor, para no subir la dosis por
       un desempate que la persona no eligio. */
    let mejor = valores[0] as number;
    let mejorHa = hectareasPorDosis.get(mejor) ?? 0;
    for (const v of valores) {
      const ha = hectareasPorDosis.get(v) ?? 0;
      if (ha > mejorHa || (ha === mejorHa && v < mejor)) {
        mejor = v;
        mejorHa = ha;
      }
    }
    return mejor;
  }

  // promedio ponderado por superficie: el unico que conserva el producto total
  let suma = 0;
  let ha = 0;
  for (const v of valores) {
    const h = hectareasPorDosis.get(v) ?? 0;
    suma += v * h;
    ha += h;
  }
  const media = ha > 0 ? suma / ha : (valores.reduce((a, b) => a + b, 0) / valores.length);
  /* El escalon solo se aplica al promedio. Es el unico criterio que inventa un
     valor que no estaba en el mapa, asi que es el unico que necesita caer en un
     multiplo de lo que el controlador sabe entregar. Redondear los otros tres
     moveria una dosis original a un valor que nadie puso. */
  if (paso !== null && paso > 0) return Math.round(media / paso) * paso;
  return Math.round(media * 100) / 100;
}

function remuestrear(
  m: Mapa,
  anchoM: number,
  criterio: CriterioRemuestreo,
  pasos: readonly (number | null)[] = [],
): Mapa {
  if (!(anchoM > 0) || m.registros.length === 0) return copiar(m);

  const celdaDe = celdasDe(m.registros, anchoM);
  const cuantosP = cuantosProductos(m);
  /* Por celda y por producto: cuanta superficie ocupa cada valor de dosis. */
  const celdas = new Map<string, Map<number, number>[]>();

  for (let i = 0; i < m.registros.length; i++) {
    const r = m.registros[i] as Registro;
    const clave = celdaDe[i] ?? '';
    if (clave === '') continue;
    let acc = celdas.get(clave);
    if (!acc) {
      acc = Array.from({ length: cuantosP }, () => new Map<number, number>());
      celdas.set(clave, acc);
    }
    const ha = aHectareas(Math.abs(areaDelRegistro(r)));
    for (let p = 0; p < cuantosP; p++) {
      const d = (m.dosis[i] ?? [])[p];
      if (d === null || d === undefined) continue;
      const porDosis = acc[p] as Map<number, number>;
      porDosis.set(d, (porDosis.get(d) ?? 0) + ha);
    }
  }

  /* Una celda con un solo valor se resuelve a ese valor con cualquier criterio.
     Se memoriza por celda y producto para no repetir la cuenta por registro. */
  const resuelto = new Map<string, (number | null)[]>();

  return {
    registros: m.registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => [...a]) })),
    dosis: m.dosis.map((tupla, i) => {
      const clave = celdaDe[i] ?? '';
      const acc = celdas.get(clave);
      if (!acc) return tupla.map((d) => d ?? null);
      let ya = resuelto.get(clave);
      if (!ya) {
        ya = acc.map((porDosis, p) =>
          porDosis.size === 0 ? null : resolverCelda(porDosis, criterio, pasos[p] ?? null),
        );
        resuelto.set(clave, ya);
      }
      return tupla.map((d, p) => (d === null || d === undefined ? null : (ya[p] ?? d)));
    }),
  };
}

/** 5. Intercambiar latitud y longitud. */
function intercambiarEjes(m: Mapa): Mapa {
  return {
    registros: m.registros.map((r) => ({
      ...r,
      anillos: r.anillos.map((a) => a.map(([x, y]) => [y, x] as const)),
    })),
    dosis: [...m.dosis],
  };
}

/** 6. Recortar las dosis al mínimo y máximo del equipo.

    Solo toca el PRIMER producto. El rango que declara el perfil es el de un canal
    —hoy `atributos` es uno solo— y aplicárselo al fertilizante porque es el rango
    de la sembradora sería inventar un dato de monitor (regla 6, P-43). */
function recortarRango(m: Mapa, minimo: number | undefined, maximo: number | undefined): Mapa {
  return {
    registros: m.registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => [...a]) })),
    dosis: m.dosis.map((tupla) => tupla.map((d, j) => {
      if (j !== 0 || d === null || d === undefined) return d ?? null;
      let v = d;
      if (minimo !== undefined && v < minimo) v = minimo;
      if (maximo !== undefined && v > maximo) v = maximo;
      return v;
    })),
  };
}

/** 7. Reproyectar a WGS84 desde el WKT que declara el archivo. */
function reproyectar(m: Mapa, wktOrigen: string): Mapa {
  const transformar = proj4(wktOrigen, 'EPSG:4326');
  return {
    registros: m.registros.map((r) => ({
      ...r,
      anillos: r.anillos.map(
        (a) =>
          a.map(([x, y]) => {
            const p = transformar.forward([x, y]) as number[];
            // proj4 devuelve un array suelto: se comprueba antes de confiar en él
            if (typeof p[0] !== 'number' || typeof p[1] !== 'number') {
              throw new Error('la reproyección devolvió una coordenada que no es un número');
            }
            return [p[0], p[1]] as const;
          }) as Anillo,
      ),
    })),
    dosis: [...m.dosis],
  };
}

/** 8. Convertir la dosis a la unidad que pide el equipo.

    No toca ni un vértice: multiplica la columna de dosis por el factor y deja el
    mapa en la otra unidad. El total en la unidad base no cambia —el factor es el
    mismo con el que se calcula el total— salvo el redondeo a dos decimales, que es
    el que se escribe en el archivo.

    Solo toca el PRIMER producto. La unidad que declara el perfil es la de un canal
    —hoy `atributos` es uno solo— y aplicársela al fertilizante porque es la de la
    sembradora sería inventar un dato de monitor (regla 6, P-43). */
function convertirUnidad(m: Mapa, factor: number): Mapa {
  return {
    registros: m.registros.map((r) => ({ ...r, anillos: r.anillos.map((a) => [...a]) })),
    dosis: m.dosis.map((tupla) =>
      tupla.map((d, j) => (j !== 0 || d === null || d === undefined ? (d ?? null) : dosisConvertida(d, factor))),
    ),
  };
}

/* ---------- el catálogo ---------- */

export type Entorno = {
  perfil: Perfil | null;
  /** Tolerancia para considerar técnico un cambio. TODO(P-03). */
  toleranciaTecnica: number;
  /** Margen para unir manchones cercanos, en metros. */
  /** Tolerancia de simplificación, en metros. */
  toleranciaSimplificacion: number;
  /** WKT del archivo, si lo trae, para poder reproyectar. */
  wktOrigen?: string;

  /** Cuántos solapes son de la MISMA dosis. Unir solo puede con esos: con los de
      dosis distinta el mapa cambia de forma y el bloqueo sigue ahí, así que
      ofrecer la opción es ofrecer un botón que no arregla nada (D-214). */
  solapesIguales?: number;

  /** La conversión de unidad que haría falta: de la unidad en la que están las
      dosis del mapa de trabajo a la que pide el equipo.

      Va solo cuando las dos difieren y la conversión se puede hacer. Lo arma
      `entornoDe`, que es el único que conoce el estado: acá no se deduce nada. */
  conversion?: { de: string; a: string; distanciaSurco: number | null };

  /** Lotes y exclusiones, cuando hay limite cargado y respondido. */
  lotes?: readonly PoligonoLimite[];
  exclusiones?: readonly PoligonoLimite[];
  /** TODO(P-29): por debajo de esto, un pedazo que quedo tras recortar es una
      astilla que no sirve llevar al monitor. Propuesta sin confirmar. */
  fragmentoMinimoHa: number;

  /** El ancho de trabajo del equipo, en metros. Lo escribe la persona por trabajo
      (D-222). Es el tamaño de celda del remuestreo: no sale de ningún perfil
      porque no es una propiedad del modelo. */
  anchoDeTrabajo?: number;

  /** El escalón del controlador de caudal por producto, en la unidad de cada uno.
      El remuestreo redondea a este paso. Sin esto, promediar celda por celda
      devuelve un valor distinto por celda: medido con el archivo de Gon, 3 dosis
      se convertían en 81, y eso rompe el tope de dosis de equipos como el XAG.
      Redondear al escalón no es un apaño: el controlador solo sabe entregar
      múltiplos de ese paso, así que es la dosis que de verdad va a salir. */
  incrementos?: readonly (number | null)[];
};

const OPCIONES: Record<IdReparacion, Opcion> = {
  'arreglar-geometria': {
    id: 'arreglar-geometria',
    titulo: 'repGeoT',
    detalle: 'repGeoD',
    familiaDeclarada: 'con-costo',
    resuelve: ['G04'],
    nota: 'repGeoN',
  },
  'agrupar-multiparte': {
    id: 'agrupar-multiparte',
    titulo: 'oAT',
    detalle: 'oAD',
    familiaDeclarada: 'tecnica',
    resuelve: ['P04'],
    nota: 'oAN',
  },
  simplificar: {
    id: 'simplificar',
    titulo: 'repSimpT',
    detalle: 'repSimpD',
    familiaDeclarada: 'con-costo',
    resuelve: ['P04'],
  },
  'reducir-clases': {
    id: 'reducir-clases',
    titulo: 'repClaT',
    detalle: 'repClaD',
    familiaDeclarada: 'con-costo',
    resuelve: ['P04'],
  },
  'agrandar-al-ancho': {
    /* La otra familia de respuesta a M01. Los remuestreos cambian la DOSIS de cada
       zona angosta; esta cambia su GEOMETRÍA y deja la dosis intacta. Cuál sirve
       depende de si el mapa es continuo o de manchones, y eso lo sabe quien mira
       el lote, no el conversor: van las dos con su costo al lado (D-237). */
    id: 'agrandar-al-ancho',
    titulo: 'repAnchoT',
    detalle: 'repAnchoD',
    familiaDeclarada: 'con-costo',
    resuelve: ['M01'],
  },
  'remuestrear-mayor': {
    id: 'remuestrear-mayor',
    titulo: 'repRemMayorT',
    detalle: 'repRemMayorD',
    familiaDeclarada: 'con-costo',
    resuelve: ['M01'],
  },
  'remuestrear-menor': {
    id: 'remuestrear-menor',
    titulo: 'repRemMenorT',
    detalle: 'repRemMenorD',
    familiaDeclarada: 'con-costo',
    resuelve: ['M01'],
  },
  'remuestrear-promedio': {
    id: 'remuestrear-promedio',
    titulo: 'repRemPromedioT',
    detalle: 'repRemPromedioD',
    familiaDeclarada: 'con-costo',
    resuelve: ['M01'],
  },
  'remuestrear-dominante': {
    id: 'remuestrear-dominante',
    titulo: 'repRemDominanteT',
    detalle: 'repRemDominanteD',
    familiaDeclarada: 'con-costo',
    resuelve: ['M01'],
  },
  'intercambiar-ejes': {
    id: 'intercambiar-ejes',
    titulo: 'repEjesT',
    detalle: 'repEjesD',
    familiaDeclarada: 'con-costo',
    resuelve: ['G03'],
  },
  'recortar-rango': {
    id: 'recortar-rango',
    titulo: 'repRangoT',
    detalle: 'repRangoD',
    familiaDeclarada: 'con-costo',
    resuelve: ['M04'],
  },
  reproyectar: {
    id: 'reproyectar',
    titulo: 'repProyT',
    detalle: 'repProyD',
    familiaDeclarada: 'tecnica',
    resuelve: ['G02'],
  },
  'convertir-unidad': {
    id: 'convertir-unidad',
    titulo: 'repUniT',
    detalle: 'repUniD',
    /* Cambia la dosis de todas las zonas, así que no se aplica sola (regla 3).
       Igual se mide como todas: lo declarado no alcanza. */
    familiaDeclarada: 'con-costo',
    resuelve: ['P09'],
    nota: 'repUniN',
  },
  'recortar-al-limite': {
    id: 'recortar-al-limite',
    titulo: 'oRecortarT',
    detalle: 'oRecortarD',
    familiaDeclarada: 'con-costo',
    resuelve: ['L05'],
  },
  'quitar-sobre-exclusiones': {
    id: 'quitar-sobre-exclusiones',
    titulo: 'oExclT',
    detalle: 'oExclD',
    familiaDeclarada: 'con-costo',
    resuelve: ['L06'],
  },
  'eliminar-fragmentos': {
    /* Solo para L05, que es lo que deja astillas al recortar. Bajar polígonos es
       un efecto de paso, pero las palancas de P04 son las cuatro que lista
       docs/01 §6 y no se agrega una quinta por la ventana. */
    id: 'eliminar-fragmentos',
    titulo: 'oFragT',
    detalle: 'oFragD',
    familiaDeclarada: 'con-costo',
    resuelve: ['L05'],
  },
  'unir-solapados': {
    id: 'unir-solapados',
    titulo: 'oSolapT',
    detalle: 'oSolapD',
    familiaDeclarada: 'tecnica',
    resuelve: ['G07'],
  },
  'quitar-huecos-del-limite': {
    /* La única que repara el límite. Se declara con costo porque agranda el lote
       medido, y después se comprueba sobre las hectáreas del lote como todas. */
    id: 'quitar-huecos-del-limite',
    titulo: 'oSinHuecosT',
    detalle: 'oSinHuecosD',
    familiaDeclarada: 'con-costo',
    resuelve: ['L08'],
    nota: 'oSinHuecosN',
  },
};

/** Cuánto se mueve el total al redondear las dosis convertidas, en relativo.

    El factor de conversión es exacto, así que todo lo que se mueva el total sale
    del redondeo a los dos decimales que escribe el archivo. Casi siempre es cero
    o casi: 300.000 sem/ha con 52 cm son 15,6 sem/m, que entran justos. Pero con
    dosis chicas puede ser todo: 6 sem/ha son 0,00031 sem/m, y escritos con dos
    decimales son cero.

    `null` = no se puede medir, porque falta algún factor o el total era cero. */
export function perdidaAlRedondear(
  r: Resultado,
  factorAntes: number | null,
  factorDespues: number | null,
): { antes: number; despues: number; relativo: number } | null {
  if (!r.cambiaUnidad || factorAntes === null || factorDespues === null) return null;
  const antes = delProducto(r.presupuesto.antes, 0).producto * factorAntes;
  const despues = delProducto(r.presupuesto.despues, 0).producto * factorDespues;
  if (!(Math.abs(antes) > 0)) return null;
  return { antes, despues, relativo: (despues - antes) / antes };
}

/** Cuántos fragmentos mínimos deja una reparación. Se muestra junto al costo para
    que la persona sepa que después va a tener que decidir sobre ellos. */
export const fragmentosQueDeja = (r: Resultado, e: Entorno) =>
  contarFragmentos(r.mapa, e.fragmentoMinimoHa);

/** Aplica una reparación y mide lo que costó. No cambia el mapa que recibe. */
export function aplicar(id: IdReparacion, m: Mapa, e: Entorno): Resultado {
  const antes = medir(m);
  let nuevo: Mapa;
  let cambiaUnidad: Conversion | undefined;
  let cambiaLimite: CambioDelLimite | undefined;

  switch (id) {
    case 'arreglar-geometria':
      nuevo = arreglarGeometria(m);
      break;
    case 'agrupar-multiparte':
      nuevo = agruparMultiparte(m);
      break;
    case 'simplificar':
      nuevo = simplificar(m, e.toleranciaSimplificacion);
      break;
    case 'agrandar-al-ancho':
      if (!(e.anchoDeTrabajo && e.anchoDeTrabajo > 0))
        throw new Error('agrandar al ancho necesita el ancho de trabajo');
      nuevo = agrandarAlAncho(m, e.anchoDeTrabajo);
      break;
    case 'reducir-clases':
      nuevo = reducirClases(m, 3);
      break;
    case 'remuestrear-mayor':
      nuevo = remuestrear(m, e.anchoDeTrabajo ?? 0, 'mayor', e.incrementos ?? []);
      break;
    case 'remuestrear-menor':
      nuevo = remuestrear(m, e.anchoDeTrabajo ?? 0, 'menor', e.incrementos ?? []);
      break;
    case 'remuestrear-promedio':
      nuevo = remuestrear(m, e.anchoDeTrabajo ?? 0, 'promedio', e.incrementos ?? []);
      break;
    case 'remuestrear-dominante':
      nuevo = remuestrear(m, e.anchoDeTrabajo ?? 0, 'dominante', e.incrementos ?? []);
      break;
    case 'intercambiar-ejes':
      nuevo = intercambiarEjes(m);
      break;
    case 'recortar-rango':
      nuevo = recortarRango(m, e.perfil?.atributos.minimo, e.perfil?.atributos.maximo);
      break;
    case 'reproyectar':
      if (!e.wktOrigen) throw new Error('reproyectar necesita el WKT del archivo');
      nuevo = reproyectar(m, e.wktOrigen);
      break;
    case 'convertir-unidad': {
      const c = e.conversion;
      if (!c) throw new Error('convertir la unidad necesita saber de cuál a cuál');
      const puede = sePuedeConvertir(c.de, c.a, c.distanciaSurco);
      if (!puede.se) throw new Error(`no se puede convertir de ${c.de} a ${c.a}: ${puede.porque}`);
      nuevo = convertirUnidad(m, puede.factor);
      cambiaUnidad = { de: c.de, a: c.a, factor: puede.factor, distanciaSurco: c.distanciaSurco };
      break;
    }
    case 'recortar-al-limite':
      nuevo = recortarAlLimite(m, e.lotes ?? []);
      break;
    case 'quitar-sobre-exclusiones':
      nuevo = quitarSobreExclusiones(m, e.exclusiones ?? []);
      break;
    case 'eliminar-fragmentos':
      nuevo = eliminarFragmentos(m, e.fragmentoMinimoHa);
      break;
    case 'unir-solapados':
      nuevo = unirSolapadosDeIgualDosis(m);
      break;
    case 'quitar-huecos-del-limite': {
      const lotes = e.lotes ?? [];
      if (lotes.length === 0) throw new Error('quitar los huecos necesita el límite del lote');
      const nuevosLotes = sinHuecosEnElContorno(lotes);
      // la prescripción no se toca: la copia es para no devolver el mismo objeto
      nuevo = copiar(m);
      /* Las dos mediciones salen de la misma proyección aunque se preparen aparte:
         sacar los huecos solo quita vértices de ADENTRO del contorno, así que la
         caja que define la proyección es la misma y las hectáreas se comparan. */
      cambiaLimite = {
        lotes: nuevosLotes,
        haAntes: superficieDeLotes(prepararMedicion(m.registros, lotes, [])),
        haDespues: superficieDeLotes(prepararMedicion(m.registros, nuevosLotes, [])),
      };
      break;
    }
  }

  const p = presupuesto(antes, medir(nuevo));
  return {
    opcion: OPCIONES[id],
    mapa: nuevo,
    presupuesto: p,
    /* La familia se mide, no se cree. Para las del límite se mide sobre las
       hectáreas del lote, que es donde está el costo: el mapa vuelve igual. */
    familia:
      esTecnica(p, e.toleranciaTecnica) && !mueveElLote(cambiaLimite, e.toleranciaTecnica)
        ? 'tecnica'
        : 'con-costo',
    ...(cambiaUnidad ? { cambiaUnidad } : {}),
    ...(cambiaLimite ? { cambiaLimite } : {}),
  };
}

/** Qué reparaciones tiene sentido ofrecer para los bloqueos que hay.
    El orden es el de las palancas de docs/01 §6. */
export function opcionesPara(ids: readonly string[], e: Entorno): Opcion[] {
  /* El orden es el de las palancas de docs/01 6 y docs/06 6: primero las
     tecnicas, despues las del limite, y al final las que tocan la prescripcion
     entera. */
  const orden: IdReparacion[] = [
    'arreglar-geometria',
    'unir-solapados',
    'agrupar-multiparte',
    'simplificar',
    'reducir-clases',
    'agrandar-al-ancho',
    'remuestrear-mayor',
    'remuestrear-menor',
    'remuestrear-promedio',
    'remuestrear-dominante',
    'intercambiar-ejes',
    'reproyectar',
    'convertir-unidad',
    'recortar-rango',
    'quitar-huecos-del-limite',
    'quitar-sobre-exclusiones',
    'recortar-al-limite',
    'eliminar-fragmentos',
  ];
  return orden
    .map((id) => OPCIONES[id])
    .filter((o) => o.resuelve.some((r) => ids.includes(r)))
    .filter((o) => (o.id === 'reproyectar' ? Boolean(e.wktOrigen) : true))
    /* Unir los de igual dosis no toca los de dosis distinta. Si no hay ninguno de
       los primeros, la opción no resuelve nada: cambia la forma del mapa, el
       bloqueo queda igual, y la persona aprieta y «no pasa nada» (D-214). */
    .filter((o) => (o.id === 'unir-solapados' ? (e.solapesIguales ?? 0) > 0 : true))
    /* Sin ancho de trabajo no hay celda, así que el remuestreo devolvería el mapa
       igual. Ofrecerlo sería ofrecer un botón que no hace nada; además M01
       tampoco se evalúa sin ancho, así que esto casi nunca se nota: está para que
       no dependa de ese «casi». */
    /* Sin ancho de trabajo no hay con qué: ni el remuestreo sabe el tamaño de
       celda ni agrandar sabe hasta dónde. */
    .filter((o) =>
      o.id.startsWith('remuestrear') || o.id === 'agrandar-al-ancho'
        ? (e.anchoDeTrabajo ?? 0) > 0
        : true,
    )
    .filter((o) => (o.id === 'convertir-unidad' ? Boolean(e.conversion) : true))
    .filter((o) => (o.id === 'recortar-al-limite' ? (e.lotes?.length ?? 0) > 0 : true))
    .filter((o) => (o.id === 'quitar-sobre-exclusiones' ? (e.exclusiones?.length ?? 0) > 0 : true))
    /* Sin huecos no hay nada que sacar. El mapa vuelve igual, así que el filtro de
       «no cambia nada» de la pantalla no la puede descartar: tiene que salir acá. */
    .filter((o) =>
      o.id === 'quitar-huecos-del-limite' ? hayHuecosEnElContorno(e.lotes ?? []) : true,
    )
    .filter((o) =>
      o.id === 'recortar-rango'
        ? e.perfil?.atributos.minimo !== undefined || e.perfil?.atributos.maximo !== undefined
        : true,
    );
}

export const OPCION = (id: IdReparacion): Opcion => OPCIONES[id];
