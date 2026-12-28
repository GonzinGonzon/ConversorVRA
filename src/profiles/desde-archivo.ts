/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Armar el perfil de un equipo desde un archivo que YA ANDUVO en él (M9, bloque 3).

   De dónde sale la idea: de los aprendizajes de VRA. Una guía de formatos declaraba
   `Ferti1`/`Ferti2`/`Siembra` con la densidad en sem/10 m, y el archivo que la
   cadena venía usando de verdad traía `c`/`Densidad`/`Ferti` en sem/m. El archivo
   ejecutado le ganó al manual. Por eso `archivo-ejecutado` es la fuente de más
   confianza del esquema.

   **La regla que manda acá** (regla 6 del proyecto y D-135): lo que el archivo
   muestra es una OBSERVACIÓN, nunca un límite. Que un archivo de 312 polígonos haya
   andado dice que el equipo acepta 312; no dice cuál es el máximo. Escribir 312 en
   `geometria.limite` convertiría un dato que no tenemos en una regla que bloquea.
   Los conteos van en la nota de la fuente, que es donde pertenecen.

   Lo mismo al revés: si el archivo NO trae multiparte, no se aprendió que el equipo
   no lo acepte; se aprendió nada. Por eso los campos booleanos solo se escriben
   cuando el archivo trae la prueba, y nunca en `false`. */

import type { Lectura } from '../io/leer';
import { resumirColumna } from '../io/leer';
import { epsgDe } from '../io/prj';
import { decirDato } from '../i18n/formato';
import type { Mensaje } from '../i18n/index';
import { clasificarPorContencion } from '../io/limite/contencion';
import type { Fuente, Perfil, TipoEquipo } from './esquema';

/** Lo que se puede leer de un archivo que ya anduvo.

    Está separado del perfil a propósito: primero se observa, después se decide qué
    de lo observado se puede afirmar del equipo. */
export type Observado = {
  /** Código EPSG, si el `.prj` lo declara. `null` = no lo dice, y no se deduce. */
  epsg: number | null;
  /** Cómo describe la app el sistema de coordenadas, para mostrarlo. */
  crsTexto: Mensaje;
  /** La columna de dosis que eligió la persona, tal cual se llama en el archivo. */
  columnaDosis: string;
  /** El archivo trae al menos un registro con dos partes separadas. */
  traeMultiparte: boolean;
  /** El archivo trae al menos un registro con un hueco. */
  traeHuecos: boolean;
  /** El archivo trae al menos una dosis en cero. */
  traeCero: boolean;
  /** Para la nota de la fuente, no para el perfil. */
  objetos: number;
  partes: number;
  vertices: number;
  /** Nombre base del archivo y su largo, que tampoco es un máximo. */
  nombre: string;
};

export function observarArchivo(l: Lectura, columna: string): Observado {
  let partes = 0;
  let vertices = 0;
  let traeMultiparte = false;
  let traeHuecos = false;

  for (const r of l.shp.registros) {
    partes += r.anillos.length;
    for (const a of r.anillos) vertices += a.length;
    /* Multiparte y huecos no se distinguen por el orden de los anillos: se
       clasifican por contención, igual que el límite del lote. Tomar el primero
       como exterior y los demás como huecos daba partes enteras por huecos. */
    const { poligonos } = clasificarPorContencion(r.anillos);
    if (poligonos.length > 1) traeMultiparte = true;
    if (poligonos.some((p) => p.huecos.length > 0)) traeHuecos = true;
  }

  const tieneColumna = l.dbf.campos.some((c) => c.nombre === columna);
  const resumen = tieneColumna && columna ? resumirColumna(l, columna) : null;

  return {
    epsg: epsgDe(l.crs),
    crsTexto: l.crsTexto,
    columnaDosis: columna,
    traeMultiparte,
    traeHuecos,
    traeCero: resumen ? resumen.valores.some((v) => v === 0) : false,
    objetos: l.shp.registros.length,
    partes,
    vertices,
    nombre: l.conjunto.base,
  };
}

/** Lo que declara la persona sobre el equipo. El archivo no lo trae. */
export type DatosDeclarados = {
  marca: string;
  /** Un modelo por línea o separados por coma. */
  modelos: string;
  tipo: TipoEquipo;
  /** Opcionales: si quedan vacíos, el campo del perfil queda vacío (regla 6). */
  unidad: string;
  carpeta: string;
  firmware: string;
  nota: string;
};

export const DECLARADOS_VACIOS: DatosDeclarados = {
  marca: '',
  modelos: '',
  tipo: 'monitor',
  unidad: '',
  carpeta: '',
  firmware: '',
  nota: '',
};

const modelosDe = (texto: string): string[] =>
  texto
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter((x) => x.length > 0);

/** Id del perfil: `propio-` más la marca y el primer modelo.

    El prefijo no es decorativo. Un perfil armado acá no puede pisar a uno del
    repositorio —`perfilPorId` encontraría dos cosas distintas con el mismo id— y
    quien lea el informe tiene que poder ver de un vistazo que el equipo lo armó la
    persona y no el proyecto. */
export function idDesdeDatos(d: DatosDeclarados): string {
  const crudo = `${d.marca} ${modelosDe(d.modelos)[0] ?? ''}`;
  const limpio = crudo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `propio-${limpio || 'equipo'}`;
}

/** Qué le falta a los datos declarados para poder armar el perfil. */
export function queFaltaDeclarar(d: DatosDeclarados): ('marca' | 'modelos')[] {
  const faltan: ('marca' | 'modelos')[] = [];
  if (d.marca.trim().length === 0) faltan.push('marca');
  if (modelosDe(d.modelos).length === 0) faltan.push('modelos');
  return faltan;
}

/** La nota de la fuente: lo que el archivo mostró, con las cifras.

    Acá van los conteos y el nombre, que NO son campos del perfil. Quien mañana lea
    el perfil tiene que poder saber de qué archivo salió y qué tamaño tenía, sin que
    eso se haya convertido en un límite. */
export function notaDeLaFuente(o: Observado): string {
  return [
    `${o.objetos} objetos`,
    `${o.partes} partes`,
    `${o.vertices} vértices`,
    `columna «${o.columnaDosis}»`,
    decirDato(o.crsTexto),
    o.traeMultiparte ? 'con multiparte' : 'sin multiparte',
    o.traeHuecos ? 'con huecos' : 'sin huecos',
    o.traeCero ? 'con dosis en cero' : 'sin dosis en cero',
  ].join(' · ');
}

/** El perfil que sale de un archivo que ya anduvo, más lo que declaró la persona.

    Lo que entra y lo que no:

    - `geometria.crs`: el EPSG del `.prj`, si lo declara. El equipo leyó ese archivo,
      así que acepta ese sistema. Sin EPSG en el `.prj` queda vacío: no se deduce.
    - `atributos.columnaDosis`: el nombre que traía la columna. Anduvo con ese nombre.
    - `geometria.multiparte`: **solo `true`**, y solo si el archivo trae multiparte.
      Que no traiga no prueba que el equipo no lo acepte.
    - `ceroYFueraDeZona.aceptaCero`: igual, **solo `true`** y solo con dosis en cero.
    - `atributos.unidad` y `salida.carpeta`: los declara la persona, que es quien
      llevó el archivo al equipo. Vacíos si no los declara.

    Lo que NO entra, aunque se pueda contar: `geometria.limite` (312 objetos que
    anduvieron no son un máximo de 312), `salida.largoNombre` (el largo de ESTE
    nombre no es el máximo) y `atributos.rango` (las dosis de este archivo no son el
    rango del equipo). Van a la nota de la fuente.

    El sello es «documentado» y no se mueve de ahí: subirlo exige las cinco pruebas
    del mapa de prueba (`docs/09`), que son otra cosa que un archivo que anduvo. */
export function perfilDesdeArchivo(o: Observado, d: DatosDeclarados, hoy: string): Perfil {
  const fuente: Fuente = {
    tipo: 'archivo-ejecutado',
    nombre: `archivo propio «${o.nombre}», ya ejecutado en el equipo`,
    fecha: hoy,
    nota: notaDeLaFuente(o),
  };

  return {
    id: idDesdeDatos(d),
    version: '0.1.0',
    marca: d.marca.trim(),
    modelos: modelosDe(d.modelos),
    tipo: d.tipo,
    ...(d.firmware.trim() ? { firmwareProbado: d.firmware.trim() } : {}),

    salida: {
      /* El archivo entró como shapefile y anduvo: eso sí se observó. */
      formatos: ['shapefile'],
      ...(d.carpeta.trim() ? { carpeta: d.carpeta.trim() } : {}),
    },

    geometria: {
      ...(o.epsg !== null ? { crs: o.epsg } : {}),
      ...(o.traeMultiparte ? { multiparte: true } : {}),
    },

    atributos: {
      ...(o.columnaDosis ? { columnaDosis: o.columnaDosis } : {}),
      ...(d.unidad ? { unidad: d.unidad } : {}),
    },

    ceroYFueraDeZona: {
      ...(o.traeCero ? { aceptaCero: true } : {}),
    },

    fuentes: [fuente, ...(d.nota.trim() ? [notaPropia(d.nota.trim(), hoy)] : [])],
    verificacion: { estado: 'documentado', fecha: hoy },
  };
}

/** Lo que la persona quiera agregar, como fuente aparte y con su tipo real. */
const notaPropia = (nota: string, hoy: string): Fuente => ({
  tipo: 'prueba-propia',
  nombre: 'lo que declaró quien armó el perfil',
  fecha: hoy,
  nota,
});

/** El perfil como archivo, para bajarlo.

    Se baja y se vuelve a cargar en vez de guardarse en el dispositivo: la regla 1
    dice que lo único que se guarda es el idioma y el tema. Si los perfiles se
    pueden guardar o no es decisión de Gon (P-55). */
export const perfilComoJson = (p: Perfil): string => `${JSON.stringify(p, null, 2)}\n`;

export const nombreDelArchivoDePerfil = (p: Perfil): string => `${p.id}-${p.version}.json`;
