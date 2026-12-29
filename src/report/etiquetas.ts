/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los nombres de las cosas, en el idioma elegido.

   Un solo lugar que traduce severidades, estados de verificación y motivos: el
   informe en PDF, la pantalla y la hoja imprimible dicen lo mismo con las mismas
   palabras, que es lo que pide docs/02 («una misma acción se llama igual en el
   botón y en el aviso»). */

import type { Clave, Variables } from '../i18n/index';
import type { Motivo, Severidad } from '../engine/contexto';
import type { CampoDePerfil } from '../profiles/esquema';
import { esReparacion, OPCION } from '../engine/reparaciones';

export type T = (clave: Clave, vars?: Variables) => string;

export const CLAVE_SEVERIDAD: Record<Severidad, Clave> = {
  bloquea: 'lvB',
  advierte: 'lvW',
  informa: 'lvI',
  listo: 'lvO',
};

export const CLAVE_VERIFICACION: Record<string, Clave> = {
  documentado: 'mDoc',
  verificado: 'mVer',
  confirmado: 'mConf',
  discrepante: 'mDisc',
  desactualizado: 'mOld',
};

/** Por qué una regla no se pudo correr (D-37, D-46). */
export const CLAVE_MOTIVO: Record<Motivo, Clave> = {
  'sin-dato-de-perfil': 'rep.motivoPerfil',
  'sin-limite': 'noEvalSin',
  'falta-L02': 'noEvalL02',
  'sin-superficie': 'noEvalSinSup',
  'solapes-calculandose': 'noEvalCalc',
  'solapes-sin-comparar': 'noEvalSolapes',
  'limite-midiendose': 'noEvalMide',
  'limite-sin-medir': 'noEvalNoMide',
  'falta-ancho': 'noEvalAncho',
  'falta-fecha': 'noEvalFecha',
  'falta-incremento': 'noEvalPaso',
  'falta-tarea': 'noEvalTarea',
  'falta-wgs84': 'noEvalMetros',
  'limite-descartado': 'noEvalDesc',
};

/** Cada dato del perfil que alguna regla necesita, con su nombre en pantalla.
    El informe también lo usa: antes imprimía la ruta del campo (`salida.carpeta`),
    que le dice algo a quien escribe el perfil y nada a quien lee el informe. */
export const CLAVE_CAMPO: Record<CampoDePerfil, Clave> = {
  operaciones: 'campo.operaciones',
  'salida.carpeta': 'campo.carpeta',
  'salida.largoNombre': 'campo.largo',
  'salida.formatos': 'campo.formatos',
  'geometria.crs': 'campo.crs',
  'geometria.limite': 'campo.limite',
  'geometria.limiteSinHuecos': 'campo.limiteHuecos',
  'geometria.multiparte': 'campo.multiparte',
  'atributos.columnaDosis': 'campo.columna',
  'atributos.unidad': 'campo.unidad',
  'atributos.rango': 'campo.rango',
  ceroYFueraDeZona: 'campo.cero',
};

export const CLAVE_CLASE = { mezcla: 'kMix', producto: 'kProd' } as const;

/** De qué habla una entrada de la bitácora, con el nombre que se ve en pantalla (D-255).

    La entrada guarda un identificador —`agrupar-multiparte`— y así tiene que seguir:
    es lo que lee un programa y entra en la huella. Lo que cambia es cómo se muestra,
    en la pantalla y en el PDF. El código de una regla («P12») queda como está, porque
    es el mismo que se ve en Revisión; y lo que no se reconoce, también. */
export const sobreLegible = (sobre: string, t: T): string =>
  esReparacion(sobre)
    ? t(OPCION(sobre).titulo)
    : sobre === 'verificacion'
      ? t('fEqT')
      : sobre === 'limite'
        ? t('log.sobreLimite')
        : sobre;

/** Qué prueba cada figura del mapa de prueba, en orden. */
export const CLAVE_FIGURA: readonly Clave[] = ['hoja.f1', 'hoja.f2', 'hoja.f3', 'hoja.f4', 'hoja.f5'];
