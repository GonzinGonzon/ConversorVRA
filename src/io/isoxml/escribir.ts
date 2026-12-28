/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El TASKDATA.XML, con zonas de polígono (D-244).

   Sale UN archivo de texto y ningún binario. La cadena del formato es:

     TSK  la tarea
      └ TZN  una zona por polígono: lleva el polígono y el valor
         ├ PLN/LSG/PNT  la geometría, tal cual, sin rasterizar
         └ PDV          cuánto aplicar, en entero ISOBUS (ver ddi.ts)

   Se escribe la versión 3.3 y no la 4.3 a propósito: 3.3 la leen también las
   terminales viejas, que son las que más lo necesitan, y todo lo que usamos
   —TZN con PLN adentro, PDV, VPN, PDT— ya existe en 3.3.

   Los nombres de atributo son letras (PLN.A, PNT.C...) y no palabras. Están
   verificados uno por uno contra la referencia del formato, no de memoria: una
   letra cambiada es un archivo que el monitor no abre.

   **El tope de 255 zonas no es nuestro, es del formato**: TZN.A va de 0 a 254.
   Y como una TZN lleva UN polígono, eso limita la prescripción a 254 polígonos
   más la zona de afuera: un registro de varias partes son varias zonas (D-264). Un mapa de manchones de los que vimos (956 polígonos)
   no entra, y acá NO se recorta ni se junta por las nuestras: se dice que no
   entra y la persona decide con cuál reparación bajarlo, que para eso están. */
import type { Anillo } from '../shp';
import { partesDe } from '../partes';
import type { Mensaje } from '../../i18n/index';
import { aEnteroIsobus, traducir } from './ddi';

/** El código de zona es de un byte: 0 a 254. El 0 se reserva para la zona de
    afuera del mapa, así que quedan 254 para los polígonos. */
export const ZONA_AFUERA = 0;
export const TOPE_ZONAS = 254;

export type ZonaParaEscribir = {
  /** Todos los anillos del registro: puede traer varias partes, y cada una sus islas. */
  anillos: readonly Anillo[];
  /** En la unidad que declaró la persona, sin convertir. */
  dosis: number;
};

export type OpcionesIsoXml = {
  zonas: readonly ZonaParaEscribir[];
  /** El id de nuestra lista de unidades: 'L/ha', 'kg/ha'... */
  unidad: string;
  /** Nombre del producto. Si no hay, se usa la unidad, que al menos dice qué es. */
  producto: string;
  /** Nombre del lote y su superficie, para el PFD. */
  lote: string;
  areaM2: number;
  /** Nombre de la tarea, lo que la terminal muestra en la lista. */
  tarea: string;
  /** Qué aplicar donde no hay zona, en la misma unidad. `null` = no se declaró. */
  fueraDeZona: number | null;
  /** Versión de la app, para que el archivo diga quién lo escribió. */
  version: string;
};

export type ResultadoIsoXml =
  | { clase: 'ok'; xml: string }
  /** Una dosis no se puede escribir en este formato. No sale el archivo: salteando
      esa zona, el equipo pasaba por ahí sin aplicar y nada lo decía (D-264). */
  | { clase: 'dosis-que-no-entra'; motivo: Mensaje }
  | { clase: 'no-entra-en-zonas'; cuantas: number; tope: number }
  | { clase: 'unidad-sin-traduccion'; unidad: string }
  | { clase: 'sin-zonas' };

/** Texto que va adentro de un atributo XML. */
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** El formato corta los nombres en 32 caracteres; mejor cortarlos nosotros que
    que lo haga la terminal por la mitad de una palabra. */
function corto(s: string, n = 32): string {
  const limpio = s.trim();
  return limpio.length <= n ? limpio : limpio.slice(0, n - 1).trimEnd() + '…';
}

/** Siete decimales son poco más de un centímetro. Más es ruido y archivo. */
const coord = (n: number): string => n.toFixed(7);

/** El DDI va en hexadecimal de cuatro dígitos. */
const hexDdi = (ddi: number): string => ddi.toString(16).toUpperCase().padStart(4, '0');

/** Un anillo a su LSG. El punto de cierre repetido del shapefile NO se escribe:
    en ISO-XML el anillo se cierra solo. */
function lsg(anillo: Anillo, tipo: 1 | 2, sangria: string): string {
  const puntos = [...anillo];
  const a = puntos[0];
  const z = puntos[puntos.length - 1];
  if (puntos.length > 1 && a && z && a[0] === z[0] && a[1] === z[1]) puntos.pop();
  const filas = puntos
    .map((p) => `${sangria}  <PNT A="2" C="${coord(p[1])}" D="${coord(p[0])}"/>`)
    .join('\n');
  return `${sangria}<LSG A="${tipo}">\n${filas}\n${sangria}</LSG>`;
}

export function escribirIsoXml(op: OpcionesIsoXml): ResultadoIsoXml {
  if (op.zonas.length === 0) return { clase: 'sin-zonas' };

  const t = traducir(op.unidad);
  if (!t) return { clase: 'unidad-sin-traduccion', unidad: op.unidad };

  const partes = op.zonas.flatMap((z) =>
    partesDe(z.anillos).map((p) => ({ contorno: p.exterior, islas: p.huecos, dosis: z.dosis })),
  );
  if (partes.length === 0) return { clase: 'sin-zonas' };
  if (partes.length > TOPE_ZONAS) {
    return { clase: 'no-entra-en-zonas', cuantas: partes.length, tope: TOPE_ZONAS };
  }

  const zonas: string[] = [];
  /** El valor de una zona, o por qué no se puede escribir. */
  const pdv = (dosis: number): { fila: string } | { motivo: Mensaje } => {
    const c = aEnteroIsobus(dosis, op.unidad);
    if (c.clase === 'ok')
      return { fila: `      <PDV A="${hexDdi(t.ddi)}" B="${c.valor}" C="PDT1" E="VPN1"/>\n` };
    /* Con cifras significativas: esta frase habla justo de una dosis que en otra
       unidad queda en cero, y con dos decimales se leería «0». */
    const d = { n: dosis, u: op.unidad, cifras: 8 };
    return {
      motivo: { clave: c.clase === 'se-redondea-a-cero' ? 'aj.isoCero' : 'aj.isoFuera', vars: { d } },
    };
  };
  const nombreDeZona = (dosis: number): string => esc(corto(`${dosis} ${op.unidad}`));

  /* La zona 0 es lo que el equipo aplica donde no hay ninguna otra. Se escribe solo
     si la persona lo declaró: antes la tarea la nombraba siempre y no estaba. */
  if (op.fueraDeZona !== null) {
    const p = pdv(op.fueraDeZona);
    if ('motivo' in p) return { clase: 'dosis-que-no-entra', motivo: p.motivo };
    zonas.push(
      `    <TZN A="${ZONA_AFUERA}" B="${nombreDeZona(op.fueraDeZona)}">\n${p.fila}    </TZN>`,
    );
  }

  for (const [i, z] of partes.entries()) {
    const p = pdv(z.dosis);
    if ('motivo' in p) return { clase: 'dosis-que-no-entra', motivo: p.motivo };
    const lineas = [
      lsg(z.contorno, 1, '        '),
      ...z.islas.map((isla) => lsg(isla, 2, '        ')),
    ].join('\n');
    zonas.push(
      `    <TZN A="${i + 1}" B="${nombreDeZona(z.dosis)}">\n` +
        `      <PLN A="2">\n${lineas}\n      </PLN>\n` +
        p.fila +
        `    </TZN>`,
    );
  }

  /* El VPN es lo que hace que en la pantalla del equipo se lea «150.00 kg/ha» y
     no «15000». La escala es exactamente el inverso del factor con que se
     convirtió: si una cosa cambia y la otra no, el número que se muestra deja de
     ser el que se aplica, y eso es peor que no mostrar nada. */
  const escala = 1 / t.factor;

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<ISO11783_TaskData VersionMajor="3" VersionMinor="3" ` +
    `ManagementSoftwareManufacturer="Espinal" ` +
    `ManagementSoftwareVersion="${esc(corto(op.version))}" ` +
    `DataTransferOrigin="1">\n` +
    `  <PDT A="PDT1" B="${esc(corto(op.producto || op.unidad))}"/>\n` +
    `  <VPN A="VPN1" B="0" C="${escala}" D="2" E="${esc(corto(op.unidad))}"/>\n` +
    `  <PFD A="PFD1" C="${esc(corto(op.lote))}" D="${Math.max(0, Math.round(op.areaM2))}"/>\n` +
    `  <TSK A="TSK1" B="${esc(corto(op.tarea))}" E="PFD1" G="1"${op.fueraDeZona === null ? '' : ` H="${ZONA_AFUERA}"`}>\n` +
    zonas.join('\n') +
    `\n  </TSK>\n` +
    `</ISO11783_TaskData>\n`;

  return { clase: 'ok', xml };
}
