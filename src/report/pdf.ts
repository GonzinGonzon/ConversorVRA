/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El informe en PDF.

   `pdf-lib` se carga con un import dinámico y no está en el paquete principal:
   pesa más que toda la app junta y se usa una sola vez, al final del flujo. Quien
   nunca descarga el informe no lo baja nunca.

   En el idioma elegido, como toda la app (regla 10): un informe en castellano
   mientras la pantalla está en portugués no le sirve a nadie. El JSON, en cambio,
   no se traduce: sus claves son datos.

   Tipografías: las del propio PDF (Helvetica), no las de la app. Incrustar Barlow
   y Atkinson pediría una segunda copia en TTF, porque el formato no lee woff2, y
   serían unos 200 kB más para un documento que se imprime y se archiva. La hoja
   «Probá parado», que es la que se cuelga en la cabina, sí sale con la tipografía
   de la app porque la imprime el navegador.

   Reproducible: las fechas del documento se fijan con la del informe, no con el
   reloj. Dos corridas con la misma entrada dan el mismo PDF. */

import {
  decir,
  dosis as fDosis,
  entero,
  factor as fFactor,
  fechaHora,
  hectareas,
} from '../i18n/formato';
import {
  CLAVE_CAMPO,
  CLAVE_CLASE,
  CLAVE_MOTIVO,
  CLAVE_SEVERIDAD,
  CLAVE_VERIFICACION,
  sobreLegible,
  type T,
} from './etiquetas';
import { CLAVE_TIPO } from '../app/bitacora-app';
import { huboVariosEquipos } from '../engine/bitacora';
import type { Idioma } from '../i18n/index';
import type { Informe } from './datos';
import type { Severidad } from '../engine/contexto';

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = 48;
const INTERLINEA = 13;

type Estilo = 'normal' | 'negrita' | 'titulo' | 'apoyo';

/** Un renglón con su estilo. La paginación se resuelve al dibujar. */
export type Renglon = { texto: string; estilo: Estilo; sangria: number };

const r = (texto: string, estilo: Estilo = 'normal', sangria = 0): Renglon => ({
  texto,
  estilo,
  sangria,
});

/** Arma los renglones del informe. Separado de dibujar, para poder probarlo sin
    generar un PDF: lo que se prueba es que el texto diga lo que tiene que decir. */
export function renglonesDelInforme(i: Informe, t: T, idioma: Idioma): Renglon[] {
  const l: Renglon[] = [];

  l.push(r(t('rep.title'), 'titulo'));
  l.push(r(t('rep.sub', { app: i.app.nombre, fecha: fechaHora(i.generadoEl, idioma) }), 'apoyo'));
  l.push(r(''));

  /* Arriba de todo, antes que nada: si se salteó un bloqueo o se descartó el
     límite, es lo primero que tiene que ver quien lea esto (docs/01 §7). */
  for (const aviso of avisos(i, t)) l.push(r(`${t('rep.attn')}: ${aviso}`, 'negrita'));
  if (i.avisosDestacados.length > 0) l.push(r(''));

  l.push(r(t('rep.equipo'), 'negrita'));
  if (i.equipo) {
    l.push(r(i.equipo.nombre, 'normal', 12));
    l.push(
      r(
        t('rep.perfilVer', {
          v: i.equipo.versionDelPerfil,
          estado: t(CLAVE_VERIFICACION[i.equipo.verificacion] ?? 'sinDato'),
        }),
        'apoyo',
        12,
      ),
    );
    /* Con qué se probó y qué declara el equipo que hay adelante. El informe no
       interpreta: si son versiones distintas lo dice, y el sello no cambia. */
    if (i.equipo.versionProbada) {
      l.push(
        r(
          t('rep.probadoCon', {
            v: i.equipo.versionProbada,
            n:
              i.equipo.mesesDesdeLaPrueba === null
                ? t('sinDato')
                : entero(i.equipo.mesesDesdeLaPrueba, idioma),
          }),
          'normal',
          12,
        ),
      );
    }
    if (i.equipo.firmwareDeclarado) {
      l.push(r(t('rep.fwDeclarado', { v: i.equipo.firmwareDeclarado }), 'normal', 12));
    }
    if (i.equipo.otraVersion) {
      l.push(
        r(
          t('mOtraVersion', {
            p: i.equipo.versionProbada ?? t('sinDato'),
            d: i.equipo.firmwareDeclarado ?? t('sinDato'),
          }),
          'normal',
          12,
        ),
      );
    }
    if (i.equipo.huellaDelPerfil) {
      l.push(r(t('rep.huellaPerfil', { h: i.equipo.huellaDelPerfil }), 'apoyo', 12));
    }
    if (i.equipo.carpeta) l.push(r(t('rep.carpetaEquipo', { c: i.equipo.carpeta }), 'normal', 12));
    for (const req of i.equipo.requisitos) l.push(r(t('rep.requisito', { r: req }), 'normal', 12));
    for (const f of i.equipo.fuentes) {
      l.push(r(`${t('fuentesT')}: ${f.nombre}${f.fecha ? ` (${f.fecha})` : ''}`, 'apoyo', 12));
    }
  } else {
    l.push(r(t('rep.sinEquipo'), 'normal', 12));
  }
  l.push(r(''));

  l.push(r(t('rep.entrada'), 'negrita'));
  l.push(r(`${i.entrada.nombre} · ${i.entrada.formato}`, 'normal', 12));
  l.push(
    r(
      t('rep.crs', {
        crs: decir(i.entrada.crs, t, idioma) + (i.entrada.crsDeclaradoAMano ? ` (${t('rep.crsMano')})` : ''),
      }),
      'normal',
      12,
    ),
  );
  l.push(
    r(
      t('rep.texto', {
        c:
          i.entrada.codificacion.segun === 'solo-ascii'
            ? t('rep.textoAscii')
            : `${i.entrada.codificacion.nombre} (${
                i.entrada.codificacion.segun === 'cpg' ? t('rep.textoCpg') : t('rep.textoBytes')
              })`,
      }),
      'normal',
      12,
    ),
  );
  for (const [ext, h] of Object.entries(i.entrada.huellas)) {
    l.push(r(`.${ext}  ${h}`, 'apoyo', 12));
  }
  l.push(r(''));

  l.push(r(t('rep.datos'), 'negrita'));
  /* Con dos productos, cada uno con su título: iba solo el primero, y del segundo el
     PDF no decía ni que existía (D-266). */
  const productos = i.totales.porProducto;
  const varios = productos.length > 1;
  const titulo = (n: number) => r(t('dProdN', { n: n + 1 }), 'normal', 12);
  const sangria = varios ? 24 : 12;
  const deQueColumna = (p: (typeof productos)[number]) => {
    l.push(r(t('rep.columna', { c: p.columna }), 'normal', sangria));
    if (p.columnaEnElArchivo !== p.columna)
      l.push(r(t('rep.columnaEscrita', { c: p.columnaEnElArchivo }), 'normal', sangria));
    l.push(r(t('rep.unidad', { u: p.unidad }), 'normal', sangria));
  };
  const fueraDeZona = (v: number | null) =>
    l.push(
      r(
        t('rep.fdz', { v: v === null ? t('rep.sinDefinir') : fDosis(v, idioma) }),
        'normal',
        sangria,
      ),
    );
  if (varios) l.push(titulo(0));
  if (productos[0]) deQueColumna(productos[0]);
  /* Si se convirtió la unidad, el informe dice de cuál a cuál, con qué factor y
     con qué distanciamiento: es lo que deja rehacer la cuenta desde el archivo de
     entrada y comprobar que el total no se movió. */
  const cv = i.datos.conversionDeUnidad;
  if (cv) {
    l.push(
      r(
        t('rep.conversion', { de: cv.de, a: cv.a, f: fFactor(cv.factor, idioma) }),
        'normal',
        sangria,
      ),
    );
    if (cv.distanciaSurcoCm !== null) {
      l.push(r(t('rep.conversionSurco', { n: entero(cv.distanciaSurcoCm, idioma) }), 'normal', sangria));
    }
  }
  // mezcla o producto solo se declara cuando la pregunta se hizo (P-38)
  if (i.datos.tarea === 'pulverizacion') {
    l.push(r(t('rep.indica', { clase: t(CLAVE_CLASE[i.datos.clase]) }), 'normal', sangria));
  }
  fueraDeZona(i.datos.dosisFueraDeZona);
  /* El rango del marbete solo se declara si lo cargaron: escribir «no definido»
     acá sugeriría que falta un dato que la app necesita, y no lo necesita. */
  if (i.datos.marbeteMinimo !== null || i.datos.marbeteMaximo !== null) {
    const min = i.datos.marbeteMinimo;
    const max = i.datos.marbeteMaximo;
    l.push(
      r(
        t('rep.marbete', {
          v:
            min !== null && max !== null
              ? `${fDosis(min, idioma)} \u2013 ${fDosis(max, idioma)}`
              : min !== null
                ? `\u2265 ${fDosis(min, idioma)}`
                : `\u2264 ${fDosis(max as number, idioma)}`,
        }),
        'normal',
        12,
      ),
    );
  }
  productos.slice(1).forEach((p, n) => {
    l.push(titulo(n + 1));
    deQueColumna(p);
    fueraDeZona(p.dosisFueraDeZona);
  });
  l.push(r(''));

  l.push(r(t('rep.totales'), 'negrita'));
  l.push(
    r(
      t('rep.conteos', {
        o: entero(i.totales.objetos, idioma),
        p: entero(i.totales.partes, idioma),
        v: entero(i.totales.vertices, idioma),
      }),
      'normal',
      12,
    ),
  );
  l.push(r(t('rep.sup', { ha: hectareas(i.totales.hectareas, idioma) }), 'normal', 12));
  /* El total va con SU unidad, que no es la de la dosis: una dosis en sem/m da un
     total en semillas. Y si no se puede calcular, se dice, no se pone un número. */
  for (const p of productos) {
    if (varios) l.push(r(p.columnaEnElArchivo, 'normal', 12));
    const d = fDosis(p.dosisMedia, idioma);
    l.push(
      r(
        p.total === null
          ? t('rep.prodSinSurco', { d, u: p.unidad })
          : t('rep.prod', {
              p: entero(Math.round(p.total), idioma),
              ub: p.unidadDelTotal,
              d,
              u: p.unidad,
            }),
        'normal',
        sangria,
      ),
    );
  }
  if (i.datos.distanciaSurcoCm !== null) {
    l.push(r(t('rep.surco', { n: entero(i.datos.distanciaSurcoCm, idioma) }), 'normal', 12));
  }
  // el JSON lleva el método como dato; acá se lee, así que va en el idioma del informe
  l.push(r(t('repAreaMethod'), 'apoyo', 12));
  l.push(r(''));

  l.push(r(t('repLimT'), 'negrita'));
  l.push(...limite(i, t, idioma));
  l.push(r(''));

  l.push(r(t('rep.revisado'), 'negrita'));
  l.push(
    r(
      /* Las cuatro cifras tienen que cerrar: revisadas = con hallazgo + en orden
         + no evaluadas. Sin la última, quien lea el informe ve que faltan reglas
         y no sabe dónde fueron. */
      t('rep.reglas', {
        n: entero(i.reglas.revisadas, idioma),
        h: entero(i.reglas.conHallazgo, idioma),
        l: entero(i.reglas.limpias, idioma),
        x: entero(i.reglas.noVerificables, idioma),
      }),
      'normal',
      12,
    ),
  );
  for (const h of i.hallazgos) {
    const partes = [t(CLAVE_SEVERIDAD[h.severidad as Severidad] ?? 'lvI')];
    if (h.alcance === 'limite') partes.push(t('rep.soloLimite'));
    if (h.confirmado) partes.push(t('rep.confirmado'));
    l.push(r(`${h.id}: ${partes.join(' · ')}`, 'normal', 12));
  }
  l.push(r(''));

  /* Las que no se pudieron correr van en su propia sección, no mezcladas con las
     que pasaron: una regla no evaluada no es una regla aprobada (D-37). */
  l.push(r(t('repNoEval'), 'negrita'));
  if (i.verificacionesNoRealizadas.length === 0) {
    l.push(r(t('rep.todoCorrio'), 'normal', 12));
  } else {
    for (const v of i.verificacionesNoRealizadas) {
      const motivo = t(CLAVE_MOTIVO[v.motivo] ?? 'sinDato');
      const campo = v.campo ? ` (${t(CLAVE_CAMPO[v.campo])})` : '';
      l.push(r(`${v.id}: ${motivo}${campo}`, 'normal', 12));
    }
  }
  l.push(r(''));

  l.push(r(t('rep.experto'), 'negrita'));
  l.push(
    r(
      i.modoExperto.seUso
        ? t('rep.expertoSi', { n: entero(i.modoExperto.decisiones, idioma) })
        : t('rep.expertoNo'),
      'normal',
      12,
    ),
  );
  if (i.modoExperto.responsable) {
    l.push(r(t('rep.responsable', { r: i.modoExperto.responsable }), 'normal', 12));
  }
  l.push(r(''));

  l.push(r(t('rep.bitacora'), 'negrita'));
  if (i.bitacora.length === 0) {
    l.push(r(t('rep.sinDecisiones'), 'normal', 12));
  } else {
    /* Con un solo equipo, cada línea queda como siempre. Con varios, cada decisión
       dice de cuál es: si no, el informe del segundo lista las reparaciones del
       primero sin ninguna forma de distinguirlas. */
    const varios = huboVariosEquipos(i.bitacora);
    for (const e of i.bitacora) {
      const modo = t(e.modo === 'experto' ? 'logModoExperto' : 'logModoNormal');
      const equipo = varios && e.perfil ? ` · ${e.perfil.id}` : '';
      const sobre = sobreLegible(e.sobre, t);
      l.push(r(`${e.n}. ${t(CLAVE_TIPO[e.tipo])} · ${sobre}${equipo} · ${modo}`, 'normal', 12));
      // el detalle de una reparación suele ser su nombre, que ya está en el renglón de arriba
      if (e.detalle !== sobre) l.push(r(e.detalle, 'apoyo', 20));
      if (e.justificacion) l.push(r(t('rep.justif', { j: e.justificacion }), 'apoyo', 20));
      l.push(
        r(
          `${fechaHora(e.fechaHora, idioma)} · ${t('rep.huella', { h: e.huellaPropia.slice(0, 16) })}…`,
          'apoyo',
          20,
        ),
      );
    }
  }
  l.push(r(''));

  if (i.salida) {
    l.push(r(t('rep.salida'), 'negrita'));
    if (i.salida.carpeta) l.push(r(t('rep.carpetaSalida', { c: i.salida.carpeta }), 'normal', 12));
    for (const aj of i.salida.ajustes) l.push(r(decir(aj, t, idioma), 'apoyo', 12));
    for (const a of i.salida.archivos) {
      l.push(r(a.ruta, 'normal', 12));
      l.push(r(a.huella, 'apoyo', 20));
    }
    l.push(r(''));
  }

  l.push(r(t('rep.tocar'), 'negrita'));
  // con el nombre que quedó en el archivo, que es el que muestra el monitor
  productos.forEach((p, n) => {
    if (varios) l.push(titulo(n));
    l.push(r(t('rep.columna', { c: p.columnaEnElArchivo }), 'normal', sangria));
    l.push(r(t('rep.unidad', { u: p.unidad }), 'normal', sangria));
    l.push(
      r(
        t('rep.fdz', {
          v:
            p.dosisFueraDeZona === null
              ? t('rep.enMonitor')
              : fDosis(p.dosisFueraDeZona, idioma),
        }),
        'normal',
        sangria,
      ),
    );
  });
  l.push(r(''));
  l.push(r(`${t('testT')}.`, 'negrita'));
  l.push(r(t('testD')));
  for (const [n, clave] of (['c1', 'c2', 'c3', 'c4', 'c5'] as const).entries()) {
    l.push(r(`${n + 1}. ${t(clave)}`, 'normal', 12));
  }

  return l;
}

/** Los avisos de arriba, traducidos. En `Informe` van como dato y no como texto,
    para que el JSON no dependa del idioma de la pantalla. */
export function avisos(i: Informe, t: T): string[] {
  return i.avisosDestacados.map((a) =>
    a === 'bloqueo-salteado'
      ? t('rep.skipped')
      : a.startsWith('limite-descartado:')
        ? t('rep.discarded', { motivo: a.slice('limite-descartado:'.length) })
        : a.startsWith('varios-equipos:')
          ? t('rep.variosEquipos', { v: a.slice('varios-equipos:'.length) })
          : a,
  );
}

function limite(i: Informe, t: T, idioma: Idioma): Renglon[] {
  const l = i.limite;
  if (l.estado === 'no-cargado') return [r(t('repLimNone'), 'normal', 12)];
  if (l.estado === 'descartado') {
    return [r(t('repLimDiscarded', { motivo: l.porque ?? '' }), 'normal', 12)];
  }
  const out: Renglon[] = [
    r(
      t('repLimUsed', {
        n: entero(l.poligonos ?? 0, idioma),
        ex: entero(l.exclusiones ?? 0, idioma),
        ha: hectareas(l.hectareasDelLote ?? 0, idioma),
      }),
      'normal',
      12,
    ),
    r(t('rep.limHuella', { f: l.formato ?? '', h: l.huella ?? '' }), 'apoyo', 12),
    r(
      t('rep.limPoligonos', {
        n: entero(l.poligonos ?? 0, idioma),
        l: entero(l.lotesElegidos ?? 0, idioma),
        e: entero(l.exclusiones ?? 0, idioma),
      }),
      'normal',
      12,
    ),
  ];
  /* Si se sacaron los huecos, hay que decirlo donde están las hectáreas del lote:
     sin esta línea, el número no cuadra con el archivo que trajo la persona. */
  if (l.sinHuecos) out.push(r(t('rep.limSinHuecos'), 'normal', 12));
  if (l.enLaSalida === false) out.push(r(t('rep.limNoSale'), 'normal', 12));
  const ignorados = Object.values(l.ignorados ?? {}).reduce((a, b) => a + b, 0);
  if (ignorados > 0) out.push(r(t('limIgnored', { n: entero(ignorados, idioma) }), 'apoyo', 12));
  return out;
}

/* --- dibujo ------------------------------------------------------------- */

/** Genera el PDF. Carga `pdf-lib` recién acá. */
export async function informeComoPdf(i: Informe, t: T, idioma: Idioma): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');

  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);

  /* Metadatos fijos: si llevaran la hora del sistema, dos corridas con la misma
     entrada darían PDF distintos y la huella del informe no probaría nada. */
  const cuando = new Date(i.generadoEl);
  doc.setTitle(`${t('rep.title')} · ${i.entrada.nombre}`);
  doc.setProducer(i.app.nombre);
  doc.setCreator(i.app.nombre);
  doc.setLanguage(idioma);
  doc.setCreationDate(cuando);
  doc.setModificationDate(cuando);

  const tinta = rgb(0, 0, 0);
  const gris = rgb(0.28, 0.29, 0.32);

  let pagina = doc.addPage([A4.ancho, A4.alto]);
  let y = A4.alto - MARGEN;

  for (const renglon of renglonesDelInforme(i, t, idioma)) {
    const tam = renglon.estilo === 'titulo' ? 18 : renglon.estilo === 'apoyo' ? 8 : 10;
    const fuente = renglon.estilo === 'normal' || renglon.estilo === 'apoyo' ? normal : negrita;
    const color = renglon.estilo === 'apoyo' ? gris : tinta;
    const alto = renglon.estilo === 'titulo' ? 24 : INTERLINEA;
    const ancho = A4.ancho - MARGEN * 2 - renglon.sangria;

    for (const linea of partir(seguro(renglon.texto), fuente, tam, ancho)) {
      if (y - alto < MARGEN) {
        pagina = doc.addPage([A4.ancho, A4.alto]);
        y = A4.alto - MARGEN;
      }
      y -= alto;
      if (linea) {
        pagina.drawText(linea, { x: MARGEN + renglon.sangria, y, size: tam, font: fuente, color });
      }
    }
  }

  return doc.save();
}

type Fuente = { widthOfTextAtSize: (texto: string, tam: number) => number };

/** Corta el texto en líneas que entren en el ancho. Un renglón vacío es un espacio. */
export function partir(texto: string, fuente: Fuente, tam: number, ancho: number): string[] {
  if (texto === '') return [''];
  const lineas: string[] = [];
  let actual = '';

  for (const palabra of texto.split(' ')) {
    const probar = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(probar, tam) <= ancho) {
      actual = probar;
      continue;
    }
    if (actual) lineas.push(actual);
    // una palabra sola más larga que el ancho (una huella) se parte a lo bruto
    if (fuente.widthOfTextAtSize(palabra, tam) > ancho) {
      let resto = palabra;
      while (fuente.widthOfTextAtSize(resto, tam) > ancho) {
        let corte = resto.length;
        while (corte > 1 && fuente.widthOfTextAtSize(resto.slice(0, corte), tam) > ancho) corte--;
        lineas.push(resto.slice(0, corte));
        resto = resto.slice(corte);
      }
      actual = resto;
    } else {
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/* Las tipografías del PDF escriben WinAnsi, que alcanza para los tres idiomas pero
   no para todo. Un nombre de archivo en cirílico o en chino haría fallar la
   generación entera, así que lo que no entra se reemplaza por «?»: mejor un
   informe con un nombre aproximado que ningún informe. Los espacios finos que
   mete el formato de números de algunos idiomas pasan a espacio común. */
const EXTRAS =
  '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const FINOS = /[     ⁠​﻿]/g;

export function seguro(texto: string): string {
  let salida = '';
  for (const c of texto.replace(FINOS, ' ')) {
    const cp = c.codePointAt(0) ?? 0;
    const entra = (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || EXTRAS.includes(c);
    salida += entra ? c : '?';
  }
  return salida;
}
