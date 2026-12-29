/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Esquema de un perfil de equipo. La estructura es la de docs/01-direccion-v0.2.md §4.

   Regla que manda sobre todo lo demás (regla 6 del proyecto): **no se inventan
   datos de monitores.** Por eso casi todos los campos son opcionales: un campo que
   no tiene fuente queda sin poner, y la regla que lo necesita informa que no pudo
   verificarse. Nunca se rellena con un valor «razonable».

   Un perfil tampoco arranca nunca como Verificado ni Confirmado: eso exige la
   prueba parado con evidencia. */

import type { EstadoSello } from '../ui/Sello';
import type { Clave, Mensaje, Variables } from '../i18n/index';

export type TipoEquipo = 'monitor' | 'dron' | 'avion';
export type Operacion = 'pulverizacion' | 'siembra' | 'fertilizacion';
export type FormatoSalida = 'shapefile' | 'iso-xml' | 'geojson' | 'kml' | 'geotiff' | 'json';
export type Medio = 'usb' | 'microsd' | 'nube' | 'app';

/** Los datos del perfil que alguna regla ★ necesita para poder correr.

    Son nombres de campo y no textos: las reglas los declaran en `pideDelPerfil` y
    `datosQueFaltan()` devuelve los que el perfil no trae, así que los dos lados
    hablan del mismo campo y un nombre mal escrito no compila. */
export type CampoDePerfil =
  | 'operaciones'
  | 'salida.carpeta'
  | 'salida.largoNombre'
  | 'salida.formatos'
  | 'geometria.crs'
  | 'geometria.limite'
  | 'geometria.limiteSinHuecos'
  | 'geometria.multiparte'
  | 'atributos.columnaDosis'
  | 'atributos.unidad'
  | 'atributos.rango'
  | 'ceroYFueraDeZona';

export const CAMPOS_DE_PERFIL: readonly CampoDePerfil[] = [
  'operaciones',
  'salida.carpeta',
  'salida.largoNombre',
  'salida.formatos',
  'geometria.crs',
  'geometria.limite',
  'geometria.limiteSinHuecos',
  'geometria.multiparte',
  'atributos.columnaDosis',
  'atributos.unidad',
  'atributos.rango',
  'ceroYFueraDeZona',
];

/** Qué cuenta el límite del perfil: objetos, partes o vértices (docs/01 §4). */
export type UnidadLimite = 'objetos' | 'partes' | 'vertices';

/* El orden de confianza de una fuente, de mayor a menor (aprendizajes de VRA,
   `_metodologia-comun.md` §25): un archivo del propio cliente que YA SE EJECUTÓ en
   campo manda sobre la documentación del fabricante, que puede estar
   desactualizada o ser de otra línea de producto. Pasó de verdad: una guía
   declaraba `Ferti1`/`Ferti2`/`Siembra` con la densidad en sem/10 m y el archivo
   que la cadena venía usando traía `c`/`Densidad`/`Ferti` en sem/m.

     1. archivo-ejecutado   un archivo del cliente que ya corrió en el lote
     2. prueba-propia       lo probamos nosotros contra el equipo
     3. guia-de-formatos    una plataforma que exporta a ese terminal
     4. manual / foro       la documentación del fabricante o un foro */
export type Fuente = {
  tipo: 'manual' | 'guia-de-formatos' | 'foro' | 'prueba-propia' | 'archivo-ejecutado';
  nombre: string;
  enlace?: string;
  fecha?: string;
  nota?: string;
};

export type Verificacion = {
  estado: EstadoSello;
  versionProbada?: string;
  fecha?: string;
  evidencia?: string;
  /** Cuáles de las cinco pruebas del mapa de prueba se hicieron (docs/01 §8). */
  pruebas?: (1 | 2 | 3 | 4 | 5)[];
  /** Por qué el estado es «discrepante», si lo es. */
  discrepancia?: string;
};

export type Perfil = {
  id: string;
  /** Versión del perfil. Cambia cada vez que cambia un dato. */
  version: string;

  marca: string;
  modelos: string[];
  tipo: TipoEquipo;
  /** Las tareas para las que este equipo tiene documentada una PRESCRIPCIÓN
      variable: no las que la máquina puede hacer (D-235).

      La diferencia importa y no es sutil. Un Agras T100 esparce semilla: lo dice
      DJI. Pero su manual nombra «variable rate» una sola vez, dentro de
      «4.3 Spraying Operation», y el capítulo de operación no tiene sección de
      esparcido. O sea: la máquina siembra, y el conversor no tiene con qué
      armarle una prescripción de siembra que el equipo vaya a leer.

      Como el conversor hace prescripciones y nada más, esta es la lectura útil.
      La otra haría que el aviso dijera «este equipo no siembra», que es falso.

      Sin declarar = no lo averiguamos. No es «no lo hace».

      Con las terminales universales el razonamiento parecía ser que la tarea la
      pone el implemento y no la pantalla, así que una lista cerrada inventaría un
      dato del monitor. Investigarlas lo desmintió (D-239): tres de las cuatro lo
      documentan ellas mismas, y escribirlo es copiar al fabricante, no inventar.
      Müller lo dice de las dos maneras a la vez, en la misma página: el mapa trae
      «a product (fertilizer, seed, pesticide)» Y la terminal se lo pasa al
      computador del implemento «regardless of their manufacturer». Las dos cosas
      son ciertas; la que importa acá es la primera, porque la pregunta es si la
      pantalla sabe leer una prescripción para esa tarea. */
  operaciones?: Operacion[];
  firmwareProbado?: string;

  salida: {
    /** Etiqueta corta del equipo para el nombre del archivo de salida: «AG9500»,
        «TMX» (D-163). La elige quien arma el perfil y no es un dato del monitor:
        no describe ninguna capacidad, así que no necesita fuente (regla 6). Sin
        ella se usa la marca, que siempre está. */
    etiqueta?: string;
    formatos?: FormatoSalida[];
    /** Ruta exacta dentro del medio. Sin dato = no se sabe dónde va. */
    carpeta?: string;
    /** Ruta del límite del lote, cuando va en una carpeta distinta de la
        prescripción. En el T100: la prescripción en `DJI/Rx` y el límite en
        `DJI/ShapeFile` (P-40). */
    carpetaLimite?: string;
    medio?: Medio[];
    /** Largo máximo del nombre de archivo que acepta el equipo. */
    largoNombre?: number;
    /** Patrón que tiene que cumplir el nombre, si el perfil lo declara. */
    patronNombre?: string;
  };

  geometria: {
    /** Código EPSG que pide el equipo. */
    crs?: number;
    multiparte?: boolean;
    /** El límite del lote tiene que ser SOLO el anillo exterior: el equipo no
        admite huecos.

        En el T100 los anillos interiores daban «las líneas de perímetro del campo
        se entrecruzan» y no se podía planificar la ruta; con solo el exterior,
        salió. Los obstáculos van aparte, como referencia, y se marcan en el
        control (P-50, aprobado por Gon). */
    limiteSinHuecos?: boolean;
    limite?: { unidad: UnidadLimite; valor: number };
    /** Tamaño de celda en metros, si el equipo pide grilla. */
    celdaGrilla?: number;
  };

  atributos: {
    /** Nombre que el equipo espera en la columna de dosis. */
    columnaDosis?: string;
    /** El equipo deja elegir la columna de dosis al importar, y se desentiende de
        las demás.

        Cambia qué significa que el nombre no coincida: con un terminal que te deja
        elegir, un nombre distinto no impide nada y bloquear sería frenar un archivo
        que iba a andar (Gon, 01-12-2026). Sin dato, se mantiene el bloqueo, que es
        lo conservador. */
    eligeColumna?: boolean;
    /** La unidad que pide el equipo, cuando es una sola. Vale para las tareas de
        `operaciones`; si el perfil no las declara, para todas. Se lee con
        `unidadDelEquipo`, nunca directo. */
    unidad?: string;
    /** La unidad de cada tarea, cuando no es la misma: la siembra en semillas por
        metro y el fertilizante en kilos por hectárea (D-269, P-43). La tarea que no
        está queda sin declarar. Va en lugar de `unidad`, no además. */
    unidadPorTarea?: Partial<Record<Operacion, string>>;
    /** El equipo pide la dosis en números enteros, sin coma (D-268, P-57). Sin dato
        se escriben dos decimales como mínimo.

        Con una lista, solo en esas tareas: un equipo puede pedir el fertilizante en
        kilos enteros y leer 3,85 semillas por metro (D-271). Se lee con
        `pideEnteros`. */
    dosisEntera?: boolean | Operacion[];
    factorEscala?: number;
    incremento?: number;
    minimo?: number;
    maximo?: number;
  };

  ceroYFueraDeZona: {
    aceptaCero?: boolean;
    /** Qué hace el equipo donde el mapa no tiene dato. */
    cortaFueraDeZona?: boolean;
  };

  requisitosExternos?: string[];
  pasosEnElMonitor?: string[];

  fuentes: Fuente[];
  verificacion: Verificacion;
};

/* --- validación --- */

export type ProblemaDePerfil = { campo: string; problema: Mensaje };

const ESTADOS_INICIALES: EstadoSello[] = ['documentado', 'discrepante', 'desactualizado'];

/** Revisa que un perfil cumpla lo que el proyecto exige. No completa nada. */
export function validarPerfil(p: Perfil): ProblemaDePerfil[] {
  const malos: ProblemaDePerfil[] = [];
  const pedir = (campo: string, ok: boolean, clave: Clave, vars?: Variables) => {
    if (!ok) malos.push({ campo, problema: vars ? { clave, vars } : { clave } });
  };

  pedir('id', /^[a-z0-9-]+$/.test(p.id), 'perf.id');
  pedir('version', /^\d+\.\d+\.\d+$/.test(p.version), 'perf.version');
  pedir('marca', p.marca.trim().length > 0, 'perf.marca');
  pedir('modelos', p.modelos.length > 0, 'perf.modelos');

  // regla 6: todo dato lleva fuente
  pedir('fuentes', p.fuentes.length > 0, 'perf.fuentes');

  // un perfil nunca arranca verificado: eso exige la prueba parado con evidencia
  const v = p.verificacion;
  if (!ESTADOS_INICIALES.includes(v.estado)) {
    pedir(
      'verificacion.evidencia',
      Boolean(v.evidencia && v.fecha && v.versionProbada),
      'perf.evidencia',
      { e: v.estado },
    );
    pedir(
      'verificacion.pruebas',
      Boolean(v.pruebas && v.pruebas.length > 0),
      'perf.pruebas',
      { e: v.estado },
    );
  }
  if (v.estado === 'discrepante') {
    pedir('verificacion.discrepancia', Boolean(v.discrepancia), 'perf.discrepancia');
  }

  if (p.geometria.limite) {
    pedir(
      'geometria.limite.valor',
      p.geometria.limite.valor > 0,
      'perf.limite',
    );
  }
  if (p.atributos.columnaDosis) {
    pedir(
      'atributos.columnaDosis',
      p.atributos.columnaDosis.length <= 10,
      'perf.columna',
    );
  }
  // con las dos, no se sabe cuál manda en la tarea que falta
  pedir(
    'atributos.unidadPorTarea',
    !(p.atributos.unidad && p.atributos.unidadPorTarea),
    'perf.unidadDoble',
  );
  if (p.atributos.minimo !== undefined && p.atributos.maximo !== undefined) {
    pedir('atributos', p.atributos.minimo <= p.atributos.maximo, 'perf.rango');
  }

  return malos;
}

/** Sello que corresponde mostrar. Nunca sube de lo que dice el perfil. */
export const selloDe = (p: Perfil): EstadoSello => p.verificacion.estado;

/** La unidad que pide el equipo para una tarea. `undefined` = el perfil no la declara, y
    eso no es ni «cualquiera» ni «otra» (D-269).

    La unidad única no se le aplica a una tarea que el perfil no documenta: el AG9500
    declara sem/m para sembrar, y con eso se frenaba una fertilización en kg/ha. */
export function unidadDelEquipo(p: Perfil, tarea: Operacion): string | undefined {
  const { unidad, unidadPorTarea } = p.atributos;
  if (unidadPorTarea) return unidadPorTarea[tarea];
  return !p.operaciones?.length || p.operaciones.includes(tarea) ? unidad : undefined;
}

/** ¿El equipo pide la dosis en números enteros para esta tarea? Si el perfil lo dice
    por tarea y la tarea no se sabe, no se afirma. */
export function pideEnteros(p: Perfil | null, tarea: Operacion | undefined): boolean {
  const d = p?.atributos.dosisEntera;
  return Array.isArray(d) ? tarea !== undefined && d.includes(tarea) : d === true;
}

/** Lo que el perfil NO declara, para que las reglas sepan qué no pueden verificar. Con
    `tarea`, lo que falta para esa tarea. */
export function datosQueFaltan(p: Perfil, tarea?: Operacion): CampoDePerfil[] {
  const faltan: CampoDePerfil[] = [];
  if (!p.salida.carpeta) faltan.push('salida.carpeta');
  if (!p.salida.largoNombre) faltan.push('salida.largoNombre');
  if (!p.salida.formatos?.length) faltan.push('salida.formatos');
  if (p.geometria.crs === undefined) faltan.push('geometria.crs');
  if (!p.geometria.limite) faltan.push('geometria.limite');
  if (p.geometria.multiparte === undefined) faltan.push('geometria.multiparte');
  if (!p.atributos.columnaDosis) faltan.push('atributos.columnaDosis');
  const { unidad, unidadPorTarea } = p.atributos;
  const hayUnidad = tarea
    ? unidadDelEquipo(p, tarea)
    : unidad || Object.values(unidadPorTarea ?? {}).some(Boolean);
  if (!hayUnidad) faltan.push('atributos.unidad');
  if (p.atributos.minimo === undefined && p.atributos.maximo === undefined)
    faltan.push('atributos.rango');
  if (p.ceroYFueraDeZona.cortaFueraDeZona === undefined) faltan.push('ceroYFueraDeZona');
  return faltan;
}
