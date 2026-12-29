/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Escritura de la salida, según lo que pide cada equipo (docs/01 §5, P01 a P03).

   Lo que cambia de un perfil a otro: la carpeta donde va el archivo, el largo
   máximo del nombre, cómo se llama la columna de dosis y el factor de escala.
   Lo que no cambia: nunca se inventa un dato que el perfil no declara. Si no dice
   carpeta, el archivo va en la raíz y el informe lo aclara.

   La salida es reproducible: misma entrada, mismo perfil y misma versión dan los
   mismos bytes y las mismas huellas. Por eso nada de acá mira el reloj. */

import { escribirShapefile, WKT_WGS84 } from './escribir';
import { escribirIsoXml } from './isoxml/escribir';
import { medir } from '../engine/mapa';
import { VERSION } from '../config/app';
import { escribirMapaDePrueba, opcionesSegunPerfil } from './mapa-de-prueba';
import { decimalesPara, LARGO_DOSIS } from './decimales';
import { huella } from './huella';
import type { Campo } from './dbf';
import type { Figura } from './mapa-de-prueba';
import type { Mapa } from '../engine/mapa';
import { pideEnteros, type Operacion, type Perfil } from '../profiles/esquema';
import { normalizarOrientacion } from './limite/contencion';
import type { PoligonoLimite } from './limite/modelo';
import { partesDe } from './partes';
import type { Anillo } from './shp';
import type { Mensaje } from '../i18n/index';

export type ArchivoDeSalida = {
  /** Ruta completa dentro del destino, con la carpeta del perfil si la declara. */
  ruta: string;
  datos: Uint8Array;
  huella: string;
};

export type Exportacion = {
  archivos: ArchivoDeSalida[];
  /** Nombre base que se usó, ya acortado si hizo falta. */
  base: string;
  /** La carpeta del perfil, o null si no la declara. */
  carpeta: string | null;
  /** Cómo quedó escrita cada columna de dosis, en el orden de los productos. */
  columnas: string[];
  /** Qué se cambió del nombre o de la columna para que el equipo lo acepte. */
  ajustes: Mensaje[];
  /** Las figuras del mapa de prueba, para la hoja imprimible. Falta si no se
      escribió el mapa de prueba. */
  figuras?: Figura[];
  /** Nombre base del mapa de prueba, para poder encontrar su huella sin adivinar
      el nombre desde afuera. Falta si no se escribió el mapa de prueba. */
  basePrueba?: string;
  /** Nombre base del límite del lote, si se escribió. */
  baseLimite?: string;
};

/** Un nombre que cualquier equipo acepte: sin acentos, sin espacios, sin símbolos. */
export function limpiarNombre(nombre: string): string {
  return (
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'prescripcion'
  );
}

/** Las partes del nombre de salida, en orden: lote, fecha y equipo.

    El esquema lo definió Gon: `Lote-aammdd-monitor`, y sin lote `aammdd-monitor`
    (D-163). Sirve para dos cosas a la vez: que en la pantalla del monitor se vea
    de qué lote y de qué día es el archivo, y que dos equipos no escriban la misma
    ruta cuando la misma prescripción se exporta para los dos (D-157).

    El nombre del lote sale del límite, que es opcional (regla 11): puede venir de
    los atributos del polígono (`FIELD_NAME`, `nombre`, `lote`) o, si no los trae,
    del nombre del archivo del límite. Sin límite cargado no hay lote, y el nombre
    arranca por la fecha. */
export type PartesDelNombre = { lote: string; fecha: string; equipo: string };

/** `aammdd` con la fecha LOCAL: el día que la persona está exportando, no el UTC,
    que de este lado del mundo puede ser el día siguiente. */
export function fechaCorta(d: Date): string {
  const dd = (n: number) => String(n).padStart(2, '0');
  return `${dd(d.getFullYear() % 100)}${dd(d.getMonth() + 1)}${dd(d.getDate())}`;
}

/** La etiqueta del equipo para el nombre. La declara el perfil; sin ella se usa la
    marca, que siempre está. No es un dato del monitor: es una etiqueta. */
export function etiquetaDelEquipo(perfil: Perfil | null): string {
  if (!perfil) return '';
  return limpiarNombre(perfil.salida.etiqueta?.trim() || perfil.marca);
}

export function nombreDeSalida(op: {
  lote: string | null;
  fecha: Date;
  perfil: Perfil | null;
  respaldo: string;
}): { nombre: string; partes: PartesDelNombre; ajustes: Mensaje[] } {
  const ajustes: Mensaje[] = [];
  const partes: PartesDelNombre = {
    lote: op.lote ? limpiarNombre(op.lote) : '',
    fecha: fechaCorta(op.fecha),
    equipo: etiquetaDelEquipo(op.perfil),
  };

  if (op.perfil && !op.perfil.salida.etiqueta?.trim()) {
    ajustes.push({ clave: 'aj.sinEtiqueta', vars: { e: partes.equipo } });
  }

  const nombre = [partes.lote, partes.fecha, partes.equipo].filter((x) => x.length > 0).join('-');
  /* Sin equipo elegido y sin límite, lo único que quedaría es la fecha. Ahí vale
     más el nombre del archivo que trajo la persona que un nombre que no dice nada. */
  if (!partes.lote && !partes.equipo) {
    return { nombre: limpiarNombre(op.respaldo), partes, ajustes };
  }
  return { nombre, partes, ajustes };
}

/** Acorta el nombre dejando enteros la fecha y el equipo, que es lo que distingue
    un archivo de otro. Si ni el sufijo entra, se corta todo. */
export function acortarElLote(
  armado: { nombre: string; partes: PartesDelNombre },
  largo: number,
): string {
  const { lote, fecha, equipo } = armado.partes;
  const sufijo = [fecha, equipo].filter((x) => x.length > 0).join('-');
  if (!lote || sufijo.length + 2 > largo) return acortar(armado.nombre, largo);
  const paraElLote = largo - sufijo.length - 1;
  return `${acortar(lote, paraElLote)}-${sufijo}`;
}

/** Nombre del mapa de prueba: el sufijo entra siempre, aunque el perfil apriete.

    Si el largo que declara el equipo no da ni para el sufijo corto, se usa el
    sufijo solo: vale más un nombre feo que dos archivos que se llaman igual. */
export function nombreDelMapa(base: string, largo: number): string {
  const largoSufijo = SUFIJO_PRUEBA.length;
  if (largo <= largoSufijo) return SUFIJO_PRUEBA.slice(0, Math.max(1, largo));
  return `${acortar(base, largo - largoSufijo)}${SUFIJO_PRUEBA}`;
}

/** Corto a propósito: tiene que sobrevivir a un perfil que limite a 8 caracteres. */
const SUFIJO_PRUEBA = '_PRB';

/** Acorta sin cortar al medio de una palabra si se puede. */
export function acortar(nombre: string, largo: number): string {
  if (nombre.length <= largo) return nombre;
  const corte = nombre.slice(0, largo);
  const guion = corte.lastIndexOf('_');
  return guion >= Math.floor(largo / 2) ? corte.slice(0, guion) : corte;
}

export type OpcionesExportar = {
  mapa: Mapa;
  perfil: Perfil | null;
  /** Nombre del lote, si se sabe: sale del límite del lote, que es opcional. Es la
      primera parte del nombre del archivo (D-163). */
  nombreDelLote?: string | null;
  /** El día de la exportación, para la fecha del nombre. Se pasa desde afuera y no
      se lee el reloj acá, así que dos corridas con la misma entrada dan el mismo
      archivo y la prueba puede fijarlo. */
  fecha: Date;
  /** Nombre base de la prescripción original. Es el respaldo del nombre de salida
      cuando no hay con qué armar el nuevo. */
  nombreOriginal: string;
  /** Columnas de dosis que eligió la persona en el paso Datos, una por producto.
      Casi siempre una sola; dos cuando la operación lleva siembra y fertilización
      en el mismo archivo (D-130). Todas se escriben: si se escribiera una sola, el
      archivo que llega al monitor perdería el otro producto. */
  columnas: readonly string[];
  /** Incluir el mapa de prueba junto a la prescripción. */
  conMapaDePrueba?: boolean;
  /** El límite del lote, si está cargado y respondido. Se escribe como archivo
      aparte: muchos equipos lo piden así para delimitar obstáculos y zonas de no
      aplicación (P-31, respuesta de Gon). */
  limite?: { lotes: readonly PoligonoLimite[]; exclusiones: readonly PoligonoLimite[] };
  /** La unidad del primer producto y la tarea declarada. Hacen falta para el
      ISO-XML, que guarda la dosis en SU unidad y necesita saber qué significa
      (D-244). El shapefile usa la tarea para saber si el equipo pide enteros (D-271). */
  unidad?: string;
  tarea?: Operacion;
  /** Lo que declaró la persona para fuera de las zonas, del primer producto. Lo usa
      el ISO-XML, que sí tiene dónde escribirlo. */
  fueraDeZona?: number | null;
};

/** Los anillos con el sentido que pide el formato: exteriores para un lado, agujeros
    para el otro. No mueve ningún vértice. */
function alDerecho(anillos: Anillo[]): { anillos: Anillo[]; dadosVuelta: number } {
  const antes = new Set(anillos);
  const orden = partesDe(anillos)
    .map(normalizarOrientacion)
    .flatMap((p) => [p.exterior, ...p.huecos]);
  const dadosVuelta = orden.filter((a) => !antes.has(a)).length;
  // si algún anillo quedó sin dueño, el registro va como vino: G04 ya lo marcó
  if (dadosVuelta === 0 || orden.length !== anillos.length) return { anillos, dadosVuelta: 0 };
  return { anillos: orden, dadosVuelta };
}

export async function exportar(op: OpcionesExportar): Promise<Exportacion> {
  const ajustes: Mensaje[] = [];
  const perfil = op.perfil;

  // --- nombre ---
  const armado = nombreDeSalida({
    lote: op.nombreDelLote ?? null,
    fecha: op.fecha,
    perfil,
    respaldo: op.nombreOriginal,
  });
  let base = armado.nombre;
  ajustes.push(...armado.ajustes);

  const largoMaximo = perfil?.salida.largoNombre;
  if (largoMaximo !== undefined && base.length > largoMaximo) {
    const antes = base;
    /* Se acorta el LOTE y no el final: la fecha y el equipo son lo que distingue
       un archivo del otro, y cortarlos devuelve el problema que este nombre vino a
       resolver (D-163). Si ni siquiera eso entra, se corta todo y se avisa. */
    base = acortarElLote(armado, largoMaximo);
    ajustes.push({ clave: 'aj.nombreCorto', vars: { a: antes.length, b: base.length } });
  }

  // --- columnas de dosis ---
  /* El límite de 10 caracteres es del formato .dbf, no del equipo: vale siempre.

     El nombre que espera el equipo se le aplica solo a la PRIMERA: el perfil
     declara un canal (`atributos` es uno solo), y ponerle ese nombre al
     fertilizante porque es el que espera la sembradora sería inventar un dato de
     monitor (regla 6, P-43). La segunda conserva su nombre y el informe lo dice. */
  const esperada = perfil?.atributos.columnaDosis;
  const usados = new Set<string>();
  const columnas = op.columnas.map((original, i) => {
    let columna = original;
    if (i === 0 && esperada && esperada !== columna) {
      columna = esperada;
      ajustes.push({ clave: 'aj.columnaNombre', vars: { c: esperada } });
    }
    if (columna.length > 10) {
      const antes = columna;
      columna = columna.slice(0, 10);
      ajustes.push({ clave: 'aj.columnaCorta', vars: { a: antes, b: columna } });
    }
    /* Dos columnas con el mismo nombre son una sola para el que lee: la segunda
       pisaba a la primera. Pasa al renombrar la dosis como la pide el equipo y al
       cortar dos nombres largos que empiezan igual (D-264). */
    if (usados.has(columna.toUpperCase())) {
      const antes = columna;
      for (let n = 2; usados.has(columna.toUpperCase()); n++) {
        columna = `${antes.slice(0, 9 - String(n).length)}_${n}`;
      }
      ajustes.push({ clave: 'aj.columnaRepetida', vars: { a: antes, b: columna } });
    }
    usados.add(columna.toUpperCase());
    return columna;
  });
  if (columnas.length > 1) {
    ajustes.push({ clave: 'aj.columnas', vars: { n: columnas.length, l: columnas.join(', ') } });
  }

  // --- factor de escala ---
  const factor = perfil?.atributos.factorEscala ?? 1;
  if (factor !== 1) ajustes.push({ clave: 'aj.factor', vars: { n: { n: factor, cifras: 4 } } });

  /* El factor de escala también es de un canal: se le aplica a la primera. */
  const valores = columnas.map((_, p) =>
    op.mapa.registros.map((_r, i) => (op.mapa.dosis[i]?.[p] ?? 0) * (p === 0 ? factor : 1)),
  );

  // el número de polígono cede su nombre si la dosis ya se llama así
  const numero = usados.has('ID') ? 'NUM_POL' : 'ID';
  const campos: Campo[] = [
    { nombre: numero, tipo: 'N', largo: 6, decimales: 0 },
    ...columnas.map((nombre, p) => ({
      nombre,
      tipo: 'N' as const,
      largo: LARGO_DOSIS,
      decimales: decimalesPara(
        valores[p] as number[],
        // la tarea declarada es la del primer producto
        pideEnteros(perfil, p === 0 ? op.tarea : undefined),
      ),
    })),
  ];

  let dadosVuelta = 0;
  const escrito = escribirShapefile(
    op.mapa.registros.map((r, i) => {
      const atributos: Record<string, number | string> = { [numero]: i + 1 };
      columnas.forEach((nombre, p) => {
        atributos[nombre] = valores[p]?.[i] ?? 0;
      });
      const o = alDerecho(r.anillos);
      dadosVuelta += o.dadosVuelta;
      return { anillos: o.anillos, atributos };
    }),
    campos,
    { prj: WKT_WGS84 },
  );
  if (dadosVuelta > 0) ajustes.push({ clave: 'aj.contornos', vars: { n: dadosVuelta } });

  /* Si algo del texto no entró en latin1, el .dbf salió en UTF-8 y hay que
     decirlo: el .cpg lo declara, pero un monitor que no lea el .cpg va a suponer
     latin1 y mostrar los acentos mal. Que la persona lo sepa antes de ir al lote
     y no después (P-71, D-190). */
  if (escrito.codificacion === 'utf8') ajustes.push({ clave: 'aj.utf8Rx' });

  const carpeta = perfil?.salida.carpeta ?? null;
  if (!carpeta) {
    ajustes.push({ clave: 'aj.sinCarpeta' });
  }

  /* El límite NO va en la carpeta de la prescripción.

     El monitor lee la carpeta de la Rx esperando prescripciones; un segundo
     shapefile ahí adentro se presta a que alguien aplique el límite como si fuera
     la receta. Quién espera qué carpeta lo dice el perfil y nadie más: para los
     dos DJI, la fuente del perfil separa `ShapeFile` (el límite de la misión) de
     `Rx` (las dosis). El campo `carpetaLimite` ya estaba declarado ahí, pero
     ningún código lo leía: estaba de adorno y todo caía junto (D-208).

     Cuando el perfil no declara dónde va, el límite queda en la RAÍZ y no en la
     carpeta del equipo. Inventarle una carpeta a un monitor del que no tenemos
     fuente sería peor que dejarlo afuera: la raíz es donde ya va el informe, no
     es parte de la estructura que el monitor lee, y el informe aclara dónde quedó
     (regla 6: ningún dato de equipo sin fuente). */
  const carpetaDelLimite = perfil?.salida.carpetaLimite ?? null;

  const archivos: ArchivoDeSalida[] = [];
  const agregar = async (nombre: string, datos: Uint8Array, donde: string | null = carpeta) => {
    archivos.push({
      ruta: donde ? `${donde}/${nombre}` : nombre,
      datos,
      huella: await huella(datos),
    });
  };

  await agregar(`${base}.shp`, escrito.shp);
  await agregar(`${base}.shx`, escrito.shx);
  await agregar(`${base}.dbf`, escrito.dbf);
  await agregar(`${base}.cpg`, escrito.cpg);
  if (escrito.prj) await agregar(`${base}.prj`, escrito.prj);

  // --- ISO-XML, si el equipo lo declara ---
  /* Sale ADEMÁS del shapefile, no en su lugar (D-244). El criterio del diseño era
     «el primer formato declarado que sepamos escribir», pero con eso el Case IH
     —que declara shapefile primero y después iso-xml— no iba a recibir nunca el
     TASKDATA, y la función quedaba de adorno. Los dos sirven y son mecanismos
     distintos del mismo equipo: el shapefile entra por la carpeta que lee el
     monitor, el TASKDATA por el controlador de tareas ISOBUS. Que estén los dos
     no le saca nada a nadie; que falte el que su terminal usa, sí. */
  if (perfil?.salida.formatos?.includes('iso-xml')) {
    const iso = armarIsoXml(op, base);
    if (iso.clase === 'ok') {
      await agregar('TASKDATA.XML', new TextEncoder().encode(iso.xml), 'TASKDATA');
    } else {
      ajustes.push(iso.motivo);
    }
  }

  // --- mapa de prueba ---
  let figuras: Figura[] | undefined;
  let nombreDelMapaDePrueba: string | undefined;
  /* El mapa de prueba NO sale salvo que lo pidan. Antes salía siempre y terminaba
     adentro de la carpeta de la Rx, donde el monitor busca prescripciones: cinco
     polígonos de juguete al lado de la receta de verdad (Gon, 17-12-2026). */
  if (op.conMapaDePrueba === true) {
    const centro = centroDe(op.mapa);
    if (centro) {
      const dosis = [...new Set(op.mapa.dosis.map((d) => d[0]).filter((d): d is number => d !== null && d !== undefined))];
      const prueba = escribirMapaDePrueba(opcionesSegunPerfil(perfil, centro, dosis, op.tarea));
      /* El sufijo se reserva ANTES de acortar. Con `acortar(`${base}_prueba`, 8)`
         el sufijo se truncaba entero y el mapa de prueba salía con el MISMO nombre
         que la receta, una copia en la raíz y otra en la carpeta del equipo: dos
         shapefile idénticos de nombre, uno con la dosis de verdad y otro con cinco
         polígonos de juguete. Es justo la confusión que esta opción vino a evitar. */
      const basePrueba = nombreDelMapa(base, largoMaximo ?? 60);
      /* A la raíz, nunca a la carpeta de la receta: son cinco polígonos de juguete
         y adentro de `Rx` cualquiera los puede aplicar creyendo que es la
         prescripción. */
      await agregar(`${basePrueba}.shp`, prueba.shp, null);
      await agregar(`${basePrueba}.shx`, prueba.shx, null);
      await agregar(`${basePrueba}.dbf`, prueba.dbf, null);
      await agregar(`${basePrueba}.cpg`, prueba.cpg, null);
      if (prueba.prj) await agregar(`${basePrueba}.prj`, prueba.prj, null);
      figuras = prueba.figuras;
      nombreDelMapaDePrueba = basePrueba;
    }
  }

  // --- límite del lote, como archivo aparte ---
  let nombreDelLimite: string | undefined;
  if (op.limite && (op.limite.lotes.length > 0 || op.limite.exclusiones.length > 0)) {
    const l = escribirLimite(op.limite);
    /* Con un nombre muy corto el sufijo se cortaba entero y el límite salía llamándose
       igual que la prescripción. Mismo caso que el mapa de prueba. */
    const conSufijo = acortar(`${base}_limite`, largoMaximo ?? 60);
    const baseLimite =
      conSufijo === base ? `${acortar(base, base.length - 4)}_LIM` : conSufijo;
    const d = carpetaDelLimite;
    await agregar(`${baseLimite}.shp`, l.shp, d);
    await agregar(`${baseLimite}.shx`, l.shx, d);
    await agregar(`${baseLimite}.dbf`, l.dbf, d);
    await agregar(`${baseLimite}.cpg`, l.cpg, d);
    if (l.prj) await agregar(`${baseLimite}.prj`, l.prj, d);
    nombreDelLimite = baseLimite;
    const cuantos = { l: op.limite.lotes.length, e: op.limite.exclusiones.length };
    ajustes.push(
      d ? { clave: 'aj.limCarpeta', vars: { d, ...cuantos } } : { clave: 'aj.limRaiz', vars: cuantos },
    );
    /* El del límite se avisa aparte porque es otro archivo con su propio .cpg, y
       es el que más fácil lo necesita: lleva el nombre del lote, que lo escribe
       una persona. El de la prescripción son números y el nombre de la columna. */
    if (l.codificacion === 'utf8') ajustes.push({ clave: 'aj.utf8Lim' });
  }

  return {
    archivos,
    base,
    carpeta,
    columnas,
    ajustes,
    ...(nombreDelLimite ? { baseLimite: nombreDelLimite } : {}),
    ...(figuras ? { figuras } : {}),
    ...(nombreDelMapaDePrueba ? { basePrueba: nombreDelMapaDePrueba } : {}),
  };
}

/* El límite va con una columna que dice qué es cada polígono. Un equipo que lee
   el límite para no aplicar sobre una laguna necesita distinguir el lote de la
   exclusión, y un nombre para saber cuál es cuál (P-31).

   Los huecos de un lote viajan como anillos del mismo polígono, que es como los
   lee cualquier SIG. */
const CAMPOS_LIMITE: Campo[] = [
  { nombre: 'tipo', tipo: 'C', largo: 10, decimales: 0 },
  { nombre: 'nombre', tipo: 'C', largo: 30, decimales: 0 },
];

function escribirLimite(limite: {
  lotes: readonly PoligonoLimite[];
  exclusiones: readonly PoligonoLimite[];
}) {
  const poligonos = [
    ...limite.lotes.map(normalizarOrientacion).map((p) => ({
      anillos: [p.exterior, ...p.huecos],
      atributos: { tipo: 'lote', nombre: p.nombre ?? '' },
    })),
    ...limite.exclusiones.map(normalizarOrientacion).map((p) => ({
      anillos: [p.exterior],
      atributos: { tipo: 'exclusion', nombre: p.nombre ?? '' },
    })),
  ];
  return escribirShapefile(poligonos, CAMPOS_LIMITE, { prj: WKT_WGS84 });
}

/** Centro de la caja del mapa, para poner el mapa de prueba cerca del lote. */
function centroDe(m: Mapa): { lon: number; lat: number } | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const r of m.registros)
    for (const a of r.anillos)
      for (const [x, y] of a) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  if (!Number.isFinite(minX)) return null;
  return { lon: (minX + maxX) / 2, lat: (minY + maxY) / 2 };
}

/* ---------- ISO-XML ---------- */

type IsoArmado = { clase: 'ok'; xml: string } | { clase: 'no'; motivo: Mensaje };

/** Arma el TASKDATA.XML, o dice por qué no se pudo.

    Nunca escribe un archivo a medias: si algo no se puede expresar, el archivo no
    sale y el informe dice el motivo. Un ISO-XML incompleto es peor que ninguno,
    porque el monitor lo abre igual y aplica lo que encuentra. */
function armarIsoXml(op: OpcionesExportar, base: string): IsoArmado {
  if (!op.unidad) {
    return { clase: 'no', motivo: { clave: 'aj.isoUnidad' } };
  }
  /* Dos productos necesitan dos PDV por zona, con su DDI y su producto cada uno.
     Todavía no está hecho, y escribir solo el primero sería perder el otro
     callado, que es justo lo que el shapefile se cuida de no hacer. */
  if (op.columnas.length > 1) {
    return { clase: 'no', motivo: { clave: 'aj.isoDos' } };
  }

  const zonas = op.mapa.registros
    .map((r, i) => ({ anillos: r.anillos, dosis: op.mapa.dosis[i]?.[0] ?? null }))
    .filter((z): z is { anillos: typeof z.anillos; dosis: number } => z.dosis !== null);

  const r = escribirIsoXml({
    zonas,
    unidad: op.unidad,
    producto: op.columnas[0] ?? op.unidad,
    lote: op.nombreDelLote ?? base,
    areaM2: medir(op.mapa).hectareas * 10_000,
    tarea: op.tarea ?? base,
    fueraDeZona: op.fueraDeZona ?? null,
    version: VERSION,
  });

  switch (r.clase) {
    case 'ok':
      return { clase: 'ok', xml: r.xml };
    case 'dosis-que-no-entra':
      return { clase: 'no', motivo: r.motivo };
    case 'no-entra-en-zonas':
      return { clase: 'no', motivo: { clave: 'aj.isoZonas', vars: { t: r.tope, n: r.cuantas } } };
    case 'unidad-sin-traduccion':
      return { clase: 'no', motivo: { clave: 'aj.isoSinUnidad', vars: { u: r.unidad } } };
    case 'sin-zonas':
      return { clase: 'no', motivo: { clave: 'aj.isoSinZonas' } };
  }
}
