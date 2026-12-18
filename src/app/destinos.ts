/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* A dónde van los archivos (docs/01 §5, docs/04 M5).

   Cuatro destinos y un orden de preferencia honesto: si el navegador deja escribir
   en una carpeta, se escribe en la carpeta que elige la persona (el pendrive o la
   tarjeta); si no, se baja un .zip. Lo que NO se hace es prometer el pendrive y
   dejar los archivos en Descargas sin decirlo: el resultado dice qué pasó de
   verdad y la pantalla muestra eso, no la intención.

   Nada de acá sale a la red. El .zip se arma en el dispositivo con fflate, y
   compartir usa el propio sistema operativo, que es el que decide a dónde va. */

import { zipSync } from 'fflate';
import type { ArchivoDeSalida } from '../io/exportar';

export type Destino = 'usb' | 'sd' | 'compartir' | 'descargar';

export type Resultado =
  | { clase: 'carpeta'; carpeta: string; archivos: number }
  | { clase: 'zip'; nombre: string; archivos: number; porque?: 'sin-api' | 'fallo' }
  | { clase: 'compartido'; archivos: number }
  | { clase: 'cancelado' }
  | { clase: 'error'; detalle: string };

/* --- lo que el navegador ofrece ---------------------------------------- */

/** Escritura directa en una carpeta (File System Access). Chrome y Edge sí; Firefox
    y Safari no, y ahí el .zip no es un plan B sino el camino normal. */
export const hayCarpeta = (): boolean =>
  typeof window !== 'undefined' && typeof ventana().showDirectoryPicker === 'function';

/** Compartir archivos. En celular casi siempre; en escritorio casi nunca. */
export function hayCompartir(archivos: readonly ArchivoDeSalida[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  const n = navigator as Navegador;
  if (typeof n.canShare !== 'function') return false;
  try {
    return n.canShare({ files: [comoArchivo(unZip(archivos), 'prueba.zip')] });
  } catch {
    return false;
  }
}

/** Qué va a pasar si se aprieta Exportar con este destino. Para decirlo ANTES. */
export function loQueVaAPasar(destino: Destino, archivos: readonly ArchivoDeSalida[]): 'carpeta' | 'zip' | 'compartir' {
  if (destino === 'compartir') return hayCompartir(archivos) ? 'compartir' : 'zip';
  if (destino === 'descargar') return 'zip';
  return hayCarpeta() ? 'carpeta' : 'zip';
}

/* --- entrega ------------------------------------------------------------ */

export type OpcionesEntrega = {
  archivos: readonly ArchivoDeSalida[];
  /** Nombre del .zip, sin extensión. */
  base: string;
  /** Fecha de los archivos dentro del .zip. Fija, para que el .zip también sea
      reproducible: con la hora del reloj, dos corridas darían .zip distintos. */
  fecha: Date;
};

export async function entregar(destino: Destino, op: OpcionesEntrega): Promise<Resultado> {
  if (op.archivos.length === 0) return { clase: 'error', detalle: 'sin archivos' };

  if (destino === 'compartir') {
    if (!hayCompartir(op.archivos)) return descargarZip(op, 'sin-api');
    return compartir(op);
  }
  if (destino === 'descargar') return descargarZip(op);
  if (!hayCarpeta()) return descargarZip(op, 'sin-api');
  return aLaCarpeta(op);
}

/** Escribe en la carpeta que elige la persona, creando las subcarpetas del perfil. */
async function aLaCarpeta(op: OpcionesEntrega): Promise<Resultado> {
  let raiz: Directorio;
  try {
    raiz = await ventana().showDirectoryPicker!({ mode: 'readwrite', id: 'prescripciones' });
  } catch (err) {
    // cancelar no es un error: la persona cerró el selector y no pasó nada
    if (esCancelacion(err)) return { clase: 'cancelado' };
    return descargarZip(op, 'fallo');
  }

  try {
    for (const archivo of op.archivos) {
      const partes = archivo.ruta.split('/');
      const nombre = partes.pop() as string;
      let dir = raiz;
      for (const carpeta of partes) {
        dir = await dir.getDirectoryHandle(carpeta, { create: true });
      }
      const handle = await dir.getFileHandle(nombre, { create: true });
      const flujo = await handle.createWritable();
      await flujo.write(copia(archivo.datos));
      await flujo.close();
    }
  } catch {
    /* A mitad de camino: la tarjeta se llenó, se sacó el pendrive, o no dio
       permiso de escritura. Se baja el .zip para que no quede a medias y se dice
       por qué. */
    return descargarZip(op, 'fallo');
  }

  return { clase: 'carpeta', carpeta: raiz.name, archivos: op.archivos.length };
}

async function compartir(op: OpcionesEntrega): Promise<Resultado> {
  const nombre = `${op.base}.zip`;
  const archivo = comoArchivo(unZip(op.archivos, op.fecha), nombre);
  try {
    await navigator.share({ files: [archivo], title: nombre });
    return { clase: 'compartido', archivos: op.archivos.length };
  } catch (err) {
    if (esCancelacion(err)) return { clase: 'cancelado' };
    return descargarZip(op, 'fallo');
  }
}

function descargarZip(op: OpcionesEntrega, porque?: 'sin-api' | 'fallo'): Resultado {
  const nombre = `${op.base}.zip`;
  bajar(unZip(op.archivos, op.fecha), nombre, 'application/zip');
  return {
    clase: 'zip',
    nombre,
    archivos: op.archivos.length,
    ...(porque ? { porque } : {}),
  };
}

/* --- piezas ------------------------------------------------------------- */

/* El formato .zip guarda la fecha en el formato de MS-DOS, que solo llega de 1980
   a 2099, y fflate la convierte con la hora LOCAL. Así que el valor por omisión no
   puede ser la época (1970: fuera de rango, y zipSync tira error), ni el 1 de enero
   de 1980 a las 00:00 UTC, que en Argentina es el 31 de diciembre de 1979. Mediodía
   del 1 de febrero de 1980 entra en cualquier huso.

   Con una fecha fija, el .zip de dos corridas iguales da los mismos bytes en la
   misma máquina. Entre husos distintos cambia la marca de hora: lo que el informe
   declara son las huellas de los archivos de adentro, que no dependen del huso. */
const FECHA_MINIMA = new Date('1980-02-01T12:00:00Z');

/** Arma el .zip en memoria. */
export function unZip(
  archivos: readonly ArchivoDeSalida[],
  fecha = FECHA_MINIMA,
): Uint8Array {
  const dentro: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const a of archivos) dentro[a.ruta] = [copia(a.datos), { mtime: fecha }];
  return zipSync(dentro, { level: 6 });
}

/** Baja un archivo. El objeto URL se libera: si no, el blob queda en memoria. */
export function bajar(datos: Uint8Array, nombre: string, tipo: string): void {
  const url = URL.createObjectURL(new Blob([copia(datos) as BlobPart], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  /* No se revoca en el acto: en algunos navegadores la descarga todavía no
     empezó y se cancelaría. Un minuto alcanza y no deja el blob para siempre. */
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const comoArchivo = (datos: Uint8Array, nombre: string): File =>
  new File([copia(datos) as BlobPart], nombre, { type: 'application/zip' });

/** Una copia con buffer propio: una vista parcial rompe Blob y fflate. */
const copia = (u: Uint8Array): Uint8Array => new Uint8Array(u);

const esCancelacion = (err: unknown): boolean =>
  err instanceof DOMException && (err.name === 'AbortError' || err.name === 'NotAllowedError');

/* --- tipos del navegador ------------------------------------------------
   `showDirectoryPicker` no está en las definiciones estándar, así que se declara
   acá lo mínimo que se usa, en vez de poner `any` y perder el chequeo. */

type Escribible = { write: (d: Uint8Array) => Promise<void>; close: () => Promise<void> };
type Archivo = { createWritable: () => Promise<Escribible> };
type Directorio = {
  name: string;
  getDirectoryHandle: (n: string, o?: { create?: boolean }) => Promise<Directorio>;
  getFileHandle: (n: string, o?: { create?: boolean }) => Promise<Archivo>;
};
type Ventana = Window & {
  showDirectoryPicker?: (o?: { mode?: string; id?: string }) => Promise<Directorio>;
};
type Navegador = Navigator & { canShare?: (d: { files: File[] }) => boolean };

const ventana = (): Ventana => window as Ventana;
