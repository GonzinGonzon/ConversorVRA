/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Todo lo que pasa al apretar «Exportar archivos», en orden (docs/01 §5 y §9).

   1. Se escribe la prescripción con los nombres y la columna que pide el equipo.
   2. Se escribe el mapa de prueba al lado.
   3. Se arma el informe, que incluye la huella de cada archivo del paso 1 y 2.
   4. El informe sale en PDF y en JSON y se suma a la lista.
   5. La lista se entrega al destino elegido.

   El orden importa: el informe declara las huellas de la salida, así que tiene que
   armarse DESPUÉS de escribirla. Por eso el informe no lleva su propia huella: un
   archivo no puede contener su propio SHA-256.

   La fecha entra por parámetro y no se lee del reloj acá: así una prueba puede
   fijarla y comparar dos corridas byte a byte (F-R15). */

import { NOMBRE, VERSION } from '../config/app';
import { armarInforme, informeComoJson, type Informe } from '../report/datos';
import { auditoriaDe, contextoCon, mapaDeTrabajo, perfilDe, productosDe } from './auditoria';
import { exportar, type ArchivoDeSalida, type Exportacion } from '../io/exportar';
import { huella } from '../io/huella';
import { informeComoPdf } from '../report/pdf';
import { nombreDe } from '../profiles/cargar';
import { huellaDePerfil } from '../profiles/verificacion';
import { frenanElLimite, saleElLimite } from './puerta';
import { hechaCon, type HechaCon } from './salida-vigente';
import type { DatosHoja } from '../ui/HojaDePrueba';
import type { Estado } from './flujo';
import type { Figura } from '../io/mapa-de-prueba';
import type { Idioma } from '../i18n/index';
import type { T } from '../report/etiquetas';

export type Salida = {
  exportacion: Exportacion;
  informe: Informe;
  /** La prescripción, el mapa de prueba y el informe en los dos formatos. */
  archivos: ArchivoDeSalida[];
  /** Lo que necesita la hoja imprimible. */
  hoja: DatosHoja;
  /** Con qué se hizo, para saber si sigue valiendo (`salida-vigente.ts`). */
  hechaCon: HechaCon;
};

export async function generarSalida(
  e: Estado,
  t: T,
  idioma: Idioma,
  ahora: Date,
): Promise<Salida | null> {
  const mapa = mapaDeTrabajo(e);
  if (!mapa) return null;
  const contexto = contextoCon(e, mapa);
  if (!contexto) return null;

  const perfil = perfilDe(e);
  /* El límite viaja al equipo si la persona lo cargó y contestó qué es cada
     polígono: es lo que muchos monitores piden aparte (P-31). */
  const limite =
    e.limite.clase === 'cargado' && saleElLimite(e)
      ? { lotes: e.limite.lotes, exclusiones: e.limite.exclusiones }
      : null;

  const exportacion = await exportar({
    mapa,
    perfil,
    fecha: ahora,
    /* El nombre del lote sale del límite, que es opcional: primero el que traen
       los atributos del polígono elegido y, si no traen, el del archivo. Sin
       límite no hay lote y el nombre arranca por la fecha (D-163). Con un problema
       en el límite tampoco: puede ser el de otro lote, y le pondría su nombre. */
    nombreDelLote:
      e.limite.clase === 'cargado' && frenanElLimite(e).length === 0
        ? (e.limite.lotes[0]?.nombre ?? e.limite.leido.nombre)
        : null,
    nombreOriginal: e.lectura?.conjunto.base ?? 'prescripcion',
    columnas: productosDe(e).map((p) => p.columna),
    /* Para el ISO-XML, que guarda la dosis en su propia unidad (D-244).

       La tarea va con su id interno («fertilizacion») y NO con el texto traducido
       a propósito: el nombre entra al archivo, y si dependiera del idioma elegido
       la misma prescripción daría bytes distintos en castellano y en inglés. Eso
       rompería la huella del informe, que es lo único que prueba qué se llevó al
       lote. Un nombre en un idioma vale menos que un archivo reproducible. */
    unidad: productosDe(e)[0].unidad,
    tarea: e.tarea,
    fueraDeZona: productosDe(e)[0].fueraDeZona,
    conMapaDePrueba: e.conMapaDePrueba,
    ...(limite ? { limite } : {}),
  });

  const informe = armarInforme({
    contexto,
    huellaDelPerfil: perfil ? await huellaDePerfil(perfil) : null,
    firmwareDeclarado: e.firmware.trim() || null,
    auditoria: auditoriaDe(e),
    bitacora: e.bitacora,
    confirmadas: e.confirmadas,
    exportacion,
    responsable: e.responsable,
    nombreDeLaApp: NOMBRE,
    versionDeLaApp: VERSION,
    generadoEl: ahora,
  });

  /* El informe va en la raíz y no en la carpeta del equipo: el monitor lee esa
     carpeta y no tiene nada que hacer con un PDF. */
  const archivos = [...exportacion.archivos];
  const json = new TextEncoder().encode(informeComoJson(informe));
  const pdf = await informeComoPdf(informe, t, idioma);
  archivos.push({
    ruta: `informe_${exportacion.base}.json`,
    datos: json,
    huella: await huella(json),
  });
  archivos.push({
    ruta: `informe_${exportacion.base}.pdf`,
    datos: pdf,
    huella: await huella(pdf),
  });

  return {
    exportacion,
    informe,
    archivos,
    hoja: datosDeLaHoja(e, exportacion, perfil),
    hechaCon: hechaCon(e, idioma),
  };
}

function datosDeLaHoja(
  e: Estado,
  x: Exportacion,
  perfil: ReturnType<typeof perfilDe>,
): DatosHoja {
  const shp = x.archivos.find((a) => a.ruta.endsWith(`${x.base}.shp`));
  return {
    equipo: perfil ? nombreDe(perfil) : null,
    archivo: `${x.base}.shp`,
    /* Los productos DE TRABAJO y las columnas como quedaron escritas: la hoja
       describe el archivo que se acaba de escribir. Con dos productos iba solo el
       primero, y el segundo se cargaba en el monitor de memoria (D-266). */
    productos: productosDe(e).map((p, i) => ({
      columna: x.columnas[i] ?? p.columna,
      unidad: p.unidad,
      fueraDeZona: p.fueraDeZona,
    })),
    figuras: figurasDe(x),
    huella: shp?.huella ?? null,
  };
}

/** Las figuras que se escribieron. Si no hubo mapa de prueba, la hoja no lo lista. */
function figurasDe(x: Exportacion): Figura[] {
  return x.figuras ? [...x.figuras] : [];
}
