/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lector de KML y KMZ.

   Lo más importante de este archivo no es lo que lee, es **lo que no pide**
   (D-56 y regla 2 del proyecto): un KML puede traer `NetworkLink`, íconos y
   superposiciones de imagen que apuntan a servidores. Acá no se sigue ninguno.
   Se cuentan y se informan. Un KMZ se abre en el dispositivo con fflate y solo se
   mira el `.kml` de adentro; los íconos y las imágenes se descartan sin cargarlos.

   El `DOMParser` del navegador no resuelve entidades XML externas, así que esa vía
   tampoco sale a la red. Igual se revisa que el documento no declare un DOCTYPE con
   entidades, y si lo hace se rechaza: no vale la pena interpretarlo.

   CRS: KML es siempre WGS84 en orden longitud, latitud y altitud, por especificación
   (D-57). No hay otro posible, así que no se pregunta ni se adivina. */

import { unzipSync } from 'fflate';
import {
  cerrar,
  ErrorDeLimite,
  SIN_IGNORADOS,
  type Ignorados,
  type PoligonoLimite,
} from './modelo';
import type { Anillo } from '../shp';

/** Elementos que apuntan afuera. Se cuentan y se ignoran, nunca se siguen. */
const REMOTOS = ['NetworkLink', 'GroundOverlay', 'PhotoOverlay', 'ScreenOverlay', 'Icon', 'Link'];

export type LecturaKml = {
  poligonos: PoligonoLimite[];
  ignorados: Ignorados;
  avisos: string[];
  lineasCerradas: { nombre: string | null; anillo: Anillo; cerrado: boolean }[];
};

/** Lee las coordenadas de un `<coordinates>`: «lon,lat[,alt] lon,lat[,alt] …». */
export function leerCoordenadas(texto: string): { anillo: Anillo; conAltura: boolean } {
  const puntos: [number, number][] = [];
  let conAltura = false;
  for (const trozo of texto.trim().split(/\s+/)) {
    if (!trozo) continue;
    const partes = trozo.split(',');
    if (partes.length < 2) continue;
    const lon = Number(partes[0]);
    const lat = Number(partes[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (partes.length > 2 && partes[2] !== '' && Number(partes[2]) !== 0) conAltura = true;
    puntos.push([lon, lat]);
  }
  return { anillo: puntos, conAltura };
}

const textoDe = (el: Element, etiqueta: string): string | null => {
  const hijo = el.getElementsByTagName(etiqueta)[0];
  return hijo?.textContent?.trim() ?? null;
};

/** Nombre del `<Placemark>` que contiene a este elemento, si lo hay. */
function nombreCercano(el: Element): string | null {
  let actual: Element | null = el;
  while (actual) {
    if (actual.tagName === 'Placemark' || actual.tagName === 'Folder' || actual.tagName === 'Document') {
      const n = [...actual.children].find((c) => c.tagName === 'name')?.textContent?.trim();
      if (n) return n;
    }
    actual = actual.parentElement;
  }
  return null;
}

export function leerKml(texto: string, crearDocumento: (xml: string) => Document): LecturaKml {
  if (/<!DOCTYPE[^>]*\[/i.test(texto)) {
    throw new ErrorDeLimite(
      'El archivo declara entidades XML propias.',
      'No se interpretan: un documento así puede apuntar a archivos del sistema. Exportalo de nuevo desde el programa que lo generó.',
    );
  }

  const doc = crearDocumento(texto);
  const error = doc.getElementsByTagName('parsererror')[0];
  if (error) {
    throw new ErrorDeLimite(
      'El archivo KML está mal formado.',
      error.textContent?.trim().slice(0, 200) ?? '',
    );
  }
  if (doc.getElementsByTagName('Polygon').length === 0 && doc.getElementsByTagName('kml').length === 0) {
    throw new ErrorDeLimite('El archivo no parece un KML.', 'No tiene la etiqueta <kml>.');
  }

  const ignorados: Ignorados = { ...SIN_IGNORADOS };
  const avisos: string[] = [];

  for (const etiqueta of REMOTOS) {
    // se cuentan, no se siguen: ni un pedido de red por el contenido de un archivo
    ignorados.remotos += doc.getElementsByTagName(etiqueta).length;
  }
  ignorados.puntos = doc.getElementsByTagName('Point').length;

  const poligonos: PoligonoLimite[] = [];
  let n = 1;

  for (const poli of [...doc.getElementsByTagName('Polygon')]) {
    const externo = poli.getElementsByTagName('outerBoundaryIs')[0];
    const crudoExterior = externo ? textoDe(externo, 'coordinates') : null;
    if (!crudoExterior) {
      ignorados.vacias++;
      continue;
    }
    const ext = leerCoordenadas(crudoExterior);
    if (ext.conAltura) ignorados.conAltura++;
    if (ext.anillo.length < 3) {
      ignorados.vacias++;
      continue;
    }

    const huecos: Anillo[] = [];
    for (const interno of [...poli.getElementsByTagName('innerBoundaryIs')]) {
      const crudo = textoDe(interno, 'coordinates');
      if (!crudo) continue;
      const h = leerCoordenadas(crudo);
      if (h.conAltura) ignorados.conAltura++;
      if (h.anillo.length >= 3) huecos.push(cerrar(h.anillo));
    }

    poligonos.push({
      n: n++,
      exterior: cerrar(ext.anillo),
      huecos,
      nombre: nombreCercano(poli),
    });
  }

  /* Una ruta dibujada a mano en lugar de un polígono es el caso más común de KML
     mal armado (F-B21). Se guardan para ofrecer convertirlas, con confirmación. */
  const lineasCerradas: LecturaKml['lineasCerradas'] = [];
  for (const linea of [...doc.getElementsByTagName('LineString')]) {
    ignorados.lineas++;
    const crudo = textoDe(linea, 'coordinates');
    if (!crudo) continue;
    const { anillo } = leerCoordenadas(crudo);
    if (anillo.length < 3) continue;
    const a = anillo[0] as readonly [number, number];
    const z = anillo[anillo.length - 1] as readonly [number, number];
    lineasCerradas.push({
      nombre: nombreCercano(linea),
      anillo,
      cerrado: a[0] === z[0] && a[1] === z[1],
    });
  }

  if (ignorados.remotos > 0) {
    avisos.push(`Se ignoraron ${ignorados.remotos} elementos que apuntan a otros archivos.`);
  }

  return { poligonos, ignorados, avisos, lineasCerradas };
}

/** Saca el .kml de un .kmz. Lo demás del zip (íconos, imágenes) no se toca. */
export function kmlDesdeKmz(datos: Uint8Array): string {
  let contenido: Record<string, Uint8Array>;
  try {
    contenido = unzipSync(datos);
  } catch (e) {
    throw new ErrorDeLimite(
      'No se pudo abrir el .kmz.',
      e instanceof Error ? e.message : 'archivo dañado',
    );
  }
  const nombres = Object.keys(contenido).filter((x) => x.toLowerCase().endsWith('.kml'));
  if (nombres.length === 0) {
    throw new ErrorDeLimite('El .kmz no trae ningún .kml adentro.', '');
  }
  // por convención el principal es doc.kml; si no está, el primero por orden
  const elegido = nombres.find((x) => x.toLowerCase().endsWith('doc.kml')) ?? nombres.sort()[0]!;
  return new TextDecoder('utf-8').decode(contenido[elegido] as Uint8Array);
}
