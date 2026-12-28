/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los datos del informe de auditoría (docs/01 §9 y docs/06 §7).

   Una sola estructura, de la que salen el JSON y el PDF: si fueran dos armados
   distintos, un día dirían cosas distintas.

   Dos cosas que el informe declara siempre, se hayan usado o no:
   - el modo experto, leído de la bitácora y no del interruptor (D-45);
   - las verificaciones que NO se hicieron, con el motivo (D-37, D-46).

   Nada de acá mira el reloj salvo `generadoEl`, que se pasa desde afuera: así dos
   corridas con la misma entrada dan el mismo informe. */

import {
  equiposDeLaBitacora,
  huboBloqueosSalteados,
  huboVariosEquipos,
  seUsoModoExperto,
  type Entrada,
} from '../engine/bitacora';
import { resumenParaElInforme, type Auditoria } from '../engine/motor';
import { totalDeProducto } from '../engine/reglas';
import { baseDe, esPorDistancia } from '../config/unidades';
import { METODO_SUPERFICIE } from '../io/geometria';
import { delProducto, type Cifras } from '../engine/mapa';
import type { Operacion } from '../profiles/esquema';
import type { Contexto, Hallazgo, Motivo, NoVerificable } from '../engine/contexto';
import type { Exportacion } from '../io/exportar';
import type { CampoDePerfil, Perfil } from '../profiles/esquema';
import { selloVisible } from '../profiles/verificacion';
import { decirDato } from '../i18n/formato';
import type { Mensaje } from '../i18n/index';

export type Informe = {
  version: 1;
  /** Fecha de generación. La pasa quien llama, para poder fijarla en las pruebas. */
  generadoEl: string;
  app: { nombre: string; version: string };

  /** Arriba de todo: lo que no se puede pasar por alto (docs/01 §7). */
  avisosDestacados: string[];

  equipo: {
    id: string;
    nombre: string;
    versionDelPerfil: string;
    /** SHA-256 del perfil con las claves ordenadas. Ata el informe a estos datos. */
    huellaDelPerfil: string | null;
    /** El estado que declara el perfil. */
    verificacion: string;
    /** Versión con la que se probó el perfil, si la declara. */
    versionProbada: string | null;
    /** Meses enteros desde la prueba, si el perfil tiene fecha. */
    mesesDesdeLaPrueba: number | null;
    /** La versión declarada no es la probada. Se documenta: el sello no cambia. */
    otraVersion: boolean;
    /** Firmware o app que declaró la persona, si lo declaró. */
    firmwareDeclarado: string | null;
    carpeta: string | null;
    requisitos: string[];
    fuentes: { nombre: string; enlace?: string; fecha?: string }[];
  } | null;

  entrada: {
    nombre: string;
    formato: string;
    crs: Mensaje;
    crsDeclaradoAMano: boolean;
    /* Con qué codificación se leyó el texto del .dbf y de dónde salió esa
       decisión. Va en el informe por el mismo motivo que el CRS declarado a
       mano: quien revise el archivo en el monitor tiene que poder saber si un
       nombre con acento lo leímos o lo adivinamos. */
    codificacion: { nombre: string; segun: string };
    huellas: Record<string, string>;
  };

  datos: {
    /** Qué se aplicó: pulverización, siembra o fertilización. La declara la
        persona en el paso 1 (D-234) y va al informe porque cambia cómo se lee
        todo lo demás: la unidad, el total y si hubo caldo. */
    tarea: Operacion;
    columna: string;
    /** La unidad en la que están las dosis del archivo que se exportó. Si hubo
        conversión, es la de destino, y `conversionDeUnidad` dice de dónde salió. */
    unidad: string;
    /** Solo cuando la dosis está por metro de surco. */
    distanciaSurcoCm: number | null;
    clase: 'mezcla' | 'producto';
    dosisFueraDeZona: number | null;
    totalEsperado: number | null;
    /** El rango del marbete que cargó la persona, contra el que comparó A03.
        Va en el informe para que se vea contra qué se juzgó la dosis: sin esto,
        un aviso de A03 no se podría releer meses después. `null` = no lo cargó. */
    marbeteMinimo: number | null;
    marbeteMaximo: number | null;

    /** La conversión de unidad, si se aplicó una (M9, bloque 2).

        Va entera —unidad original, unidad de destino, factor y distanciamiento—
        porque es lo que deja volver a hacer la cuenta: con el factor y la unidad
        original, cualquiera puede comprobar que el total no cambió. Un número de
        dosis distinto al del archivo de entrada sin nada que explique de dónde
        salió es justo lo que esta reparación viene a evitar. */
    conversionDeUnidad: {
      de: string;
      a: string;
      factor: number;
      distanciaSurcoCm: number | null;
    } | null;
  };

  /* `producto` es la cuenta cruda (dosis × hectáreas) y `total` es esa cuenta
     llevada a la unidad en la que se mide de verdad: litros, kilos o semillas.
     Con L/ha son iguales; con sem/m no, y `total` es null si falta el
     distanciamiento entre surcos. */
  totales: Omit<Cifras, 'porProducto'> & {
    metodoDeSuperficie: string;
    /** Del PRIMER producto: es el que resume el informe arriba de todo. */
    total: number | null;
    unidadDelTotal: string;
    producto: number;
    dosisMedia: number;
    /** Una línea por producto. Con uno solo repite lo de arriba (D-130). */
    porProducto: {
      columna: string;
      /** Cómo se llama la columna en el archivo que se exportó. */
      columnaEnElArchivo: string;
      unidad: string;
      dosisFueraDeZona: number | null;
      producto: number;
      dosisMedia: number;
      total: number | null;
      unidadDelTotal: string;
    }[];
  };

  limite: {
    estado: 'no-cargado' | 'usado' | 'descartado';
    porque?: string;
    formato?: string;
    huella?: string;
    crs?: string;
    poligonos?: number;
    exclusiones?: number;
    lotesElegidos?: number;
    /** ¿Se escribió junto a la prescripción? No va si la persona no lo quiso, o si
        quedó con un problema sin resolver (D-266). */
    enLaSalida?: boolean;
    hectareasDelLote?: number;
    /** Se sacaron los huecos del contorno porque el equipo no los admite (L08,
        P-53). Va en el informe porque sin esto las hectáreas del lote de acá no se
        podrían conciliar con las del archivo original: el lote medido es más grande
        justo por la superficie de los huecos. Los huecos se siguen escribiendo como
        exclusiones aparte, así que el obstáculo no se perdió. */
    sinHuecos?: boolean;
    ignorados?: Record<string, number>;
  };

  hallazgos: {
    id: string;
    severidad: string;
    alcance: string;
    confirmado: boolean;
    /** De qué producto habla, cuando la operación lleva más de uno (D-130). */
    producto?: string;
  }[];

  /** Las reglas que no se pudieron correr, con el motivo. */
  verificacionesNoRealizadas: { id: string; motivo: Motivo; campo?: CampoDePerfil }[];

  reglas: { revisadas: number; conHallazgo: number; limpias: number; noVerificables: number };

  modoExperto: { seUso: boolean; decisiones: number; responsable: string | null };

  bitacora: Entrada[];

  salida: {
    base: string;
    carpeta: string | null;
    ajustes: Mensaje[];
    archivos: { ruta: string; huella: string }[];
  } | null;
};

export type OpcionesInforme = {
  contexto: Contexto;
  /** Huella del perfil, calculada afuera porque el hash es asincrónico. */
  huellaDelPerfil: string | null;
  firmwareDeclarado: string | null;
  auditoria: Auditoria;
  bitacora: readonly Entrada[];
  confirmadas: ReadonlySet<string>;
  exportacion: Exportacion | null;
  responsable: string;
  nombreDeLaApp: string;
  versionDeLaApp: string;
  generadoEl: Date;
};

/* El informe nombra el archivo y la columna. Son del usuario: el informe es suyo
   y lo comparte él (decisión de Gon, P-33). No hay casilla para taparlos. */

export function armarInforme(op: OpcionesInforme): Informe {
  const { contexto: c, auditoria: a } = op;

  /* Lo que va arriba de todo: un bloqueo salteado y un límite descartado son las
     dos cosas que alguien que lea el informe después tiene que ver primero.

     Van como código y no como oración armada: el JSON es dato y no tiene que
     cambiar con el idioma de la pantalla. El PDF los traduce (`avisos()`). */
  const avisosDestacados: string[] = [];
  if (huboBloqueosSalteados(op.bitacora)) avisosDestacados.push('bloqueo-salteado');
  /* El mismo archivo se preparó para más de un equipo y la bitácora los trae a los
     dos: quien lea este informe tiene que saberlo antes de leer las decisiones. */
  if (huboVariosEquipos(op.bitacora)) {
    avisosDestacados.push(`varios-equipos:${equiposDeLaBitacora(op.bitacora).join(', ')}`);
  }
  if (c.limite.clase === 'descartado') {
    avisosDestacados.push(`limite-descartado:${c.limite.porque}`);
  }

  return {
    version: 1,
    generadoEl: op.generadoEl.toISOString(),
    app: { nombre: op.nombreDeLaApp, version: op.versionDeLaApp },
    avisosDestacados,
    equipo: datosDelEquipo(c.perfil, op),
    entrada: {
      nombre: c.lectura.conjunto.base,
      formato: 'shapefile',
      crs: c.lectura.crsTexto,
      crsDeclaradoAMano: c.lectura.crs.clase === 'declarado',
      codificacion: {
        nombre: c.lectura.dbf.codificacion.nombre,
        segun: c.lectura.dbf.codificacion.segun,
      },
      huellas: c.lectura.huellas as Record<string, string>,
    },
    datos: {
      tarea: c.tarea,
      columna: c.columna,
      unidad: c.unidad,
      distanciaSurcoCm: esPorDistancia(c.unidad) ? c.distanciaSurco : null,
      clase: c.clase,
      dosisFueraDeZona: c.fueraDeZona,
      totalEsperado: c.totalEsperado,
      marbeteMinimo: c.marbeteMinimo,
      marbeteMaximo: c.marbeteMaximo,
      conversionDeUnidad: c.conversion
        ? {
            de: c.conversion.de,
            a: c.conversion.a,
            factor: c.conversion.factor,
            distanciaSurcoCm: c.conversion.distanciaSurco,
          }
        : null,
    },
    totales: {
      objetos: c.cifras.objetos,
      partes: c.cifras.partes,
      vertices: c.cifras.vertices,
      hectareas: c.cifras.hectareas,
      metodoDeSuperficie: METODO_SUPERFICIE,
      total: totalDeProducto(c),
      unidadDelTotal: baseDe(c.unidad),
      producto: delProducto(c.cifras, 0).producto,
      dosisMedia: delProducto(c.cifras, 0).dosisMedia,
      porProducto: c.productos.map((p, i) => {
        const cp = { ...c, ...p, indiceProducto: i };
        return {
          columna: p.columna,
          columnaEnElArchivo: op.exportacion?.columnas[i] ?? p.columna,
          unidad: p.unidad,
          dosisFueraDeZona: p.fueraDeZona,
          producto: delProducto(c.cifras, i).producto,
          dosisMedia: delProducto(c.cifras, i).dosisMedia,
          total: totalDeProducto(cp),
          unidadDelTotal: baseDe(p.unidad),
        };
      }),
    },
    limite: datosDelLimite(c, op.exportacion),
    hallazgos: a.hallazgos
      .filter((h) => !h.id.startsWith('no-verificable'))
      .map((h: Hallazgo) => ({
        id: h.id,
        severidad: h.sev,
        alcance: h.alcance ?? 'todo',
        confirmado: op.confirmadas.has(h.id),
        ...(h.producto ? { producto: h.producto } : {}),
      })),
    verificacionesNoRealizadas: a.noVerificables.map((x: NoVerificable) => ({
      id: x.id,
      motivo: x.motivo,
      ...(x.campo ? { campo: x.campo } : {}),
    })),
    reglas: resumenParaElInforme(a),
    modoExperto: {
      seUso: seUsoModoExperto(op.bitacora),
      decisiones: op.bitacora.filter((e) => e.modo === 'experto').length,
      // el responsable se escribe a mano y SOLO va al informe (docs/01 §7)
      responsable: op.responsable.trim() || null,
    },
    bitacora: [...op.bitacora],
    salida: op.exportacion
      ? {
          base: op.exportacion.base,
          carpeta: op.exportacion.carpeta,
          ajustes: op.exportacion.ajustes,
          archivos: op.exportacion.archivos.map((x) => ({
            ruta: x.ruta,
            huella: x.huella,
          })),
        }
      : null,
  };
}

function datosDelEquipo(p: Perfil | null, op: OpcionesInforme): Informe['equipo'] {
  if (!p) return null;
  /* Los meses desde la prueba salen de la fecha del informe y no del reloj: dos
     corridas con la misma entrada tienen que dar el mismo informe. */
  const sello = selloVisible(p, { firmware: op.firmwareDeclarado, hoy: op.generadoEl });
  return {
    id: p.id,
    nombre: `${p.marca} ${p.modelos.join(' / ')}`,
    versionDelPerfil: p.version,
    huellaDelPerfil: op.huellaDelPerfil,
    verificacion: p.verificacion.estado,
    versionProbada: sello.probada,
    mesesDesdeLaPrueba: sello.meses,
    otraVersion: sello.otraVersion,
    firmwareDeclarado: op.firmwareDeclarado,
    carpeta: p.salida.carpeta ?? null,
    requisitos: p.requisitosExternos ?? [],
    fuentes: p.fuentes.map((f) => ({
      nombre: f.nombre,
      ...(f.enlace ? { enlace: f.enlace } : {}),
      ...(f.fecha ? { fecha: f.fecha } : {}),
    })),
  };
}

function datosDelLimite(c: Contexto, x: Exportacion | null): Informe['limite'] {
  if (c.limite.clase === 'no-cargado') return { estado: 'no-cargado' };
  if (c.limite.clase === 'descartado') {
    return { estado: 'descartado', porque: c.limite.porque };
  }
  const l = c.limite;
  return {
    estado: 'usado',
    formato: l.leido.formato,
    huella: l.leido.huella,
    crs: l.leido.crs.clase,
    poligonos: l.leido.poligonos.length,
    exclusiones: l.exclusiones.length,
    lotesElegidos: l.lotes.length,
    ...(x ? { enLaSalida: x.baseLimite !== undefined } : {}),
    ...(l.medida ? { hectareasDelLote: redondear(l.medida.haLote) } : {}),
    ...(l.sinHuecos ? { sinHuecos: true } : {}),
    ignorados: { ...l.leido.ignorados },
  };
}

/** Dos decimales. Las cifras del informe no llevan más precisión de la que tienen. */
const redondear = (n: number): number => Math.round(n * 100) / 100;

/** JSON del informe. Las claves salen en orden fijo, así que dos corridas con la
    misma entrada dan el mismo texto y la misma huella.

    Lo lee un programa, y no cambia con el idioma de la pantalla (D-79): los
    mensajes que el PDF traduce acá van en castellano, con la forma de siempre. */
export const informeComoJson = (i: Informe): string =>
  JSON.stringify(
    {
      ...i,
      entrada: { ...i.entrada, crs: decirDato(i.entrada.crs) },
      salida: i.salida && { ...i.salida, ajustes: i.salida.ajustes.map(decirDato) },
    },
    null,
    2,
  );
