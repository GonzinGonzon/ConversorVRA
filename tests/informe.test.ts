/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El informe de auditoría y la entrega (M5, docs/01 §9 y docs/06 §7).

   Lo que se prueba acá:
   - F-R14: el informe trae la sección del límite del lote y la de verificaciones
     no realizadas, en los tres estados posibles del límite;
   - F-R15: la misma entrada da las mismas huellas, también en el PDF;
   - que lo que se declara arriba de todo sea lo que no se puede pasar por alto;
   - que el PDF no se rompa con un nombre de archivo en otro alfabeto. */

import { describe, expect, it } from 'vitest';
import { armarInforme, informeComoJson, type Informe } from '../src/report/datos';
import { avisos, informeComoPdf, partir, renglonesDelInforme, seguro } from '../src/report/pdf';
import { auditoriaDe, contextoDe } from '../src/app/auditoria';
import { generarSalida } from '../src/app/exportacion';
import { unZip } from '../src/app/destinos';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { mapaDe } from '../src/engine/mapa';
import { registrar } from '../src/engine/bitacora';
import { huella } from '../src/io/huella';
import { huellaDePerfil } from '../src/profiles/verificacion';
import { CONFIG, NOMBRE, VERSION } from '../src/config/app';
import { IDIOMAS, traductor, type Diccionario, type Idioma } from '../src/i18n/index';
import { unzipSync } from 'fflate';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';

const AREA = CONFIG.areaDeTrabajo;
const CUANDO = new Date('2026-03-15T14:30:00.000Z');

const DICCIONARIOS: Record<Idioma, Diccionario> = {
  'es-AR': esAR as Diccionario,
  en: en as Diccionario,
  'pt-BR': ptBR as Diccionario,
};
const t = traductor(DICCIONARIOS['es-AR']);

async function estadoDeEjemplo(parche: Partial<Estado> = {}): Promise<Estado> {
  const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 24 }), { area: AREA });
  const mapa = mapaDe(lectura, [resumirColumna(lectura, 'dosis')]);
  return {
    ...ESTADO_INICIAL,
    equipo: null,
    lectura,
    mapa,
    columna: 'dosis',
    unidad: 'L/ha',
    fueraDeZona: 0,
    ...parche,
  };
}

async function informeDeEjemplo(parche: Partial<Estado> = {}): Promise<Informe> {
  const e = await estadoDeEjemplo(parche);
  const contexto = contextoDe(e);
  if (!contexto) throw new Error('sin contexto');
  return armarInforme({
    contexto,
    huellaDelPerfil: contexto.perfil ? await huellaDePerfil(contexto.perfil) : null,
    firmwareDeclarado: e.firmware.trim() || null,
    auditoria: auditoriaDe(e),
    bitacora: e.bitacora,
    confirmadas: e.confirmadas,
    exportacion: null,
    responsable: e.responsable,
    nombreDeLaApp: NOMBRE,
    versionDeLaApp: VERSION,
    generadoEl: CUANDO,
  });
}

/* ==================== lo que el informe declara ==================== */

describe('el informe declara lo que tiene que declarar', () => {
  it('lleva la versión de la app, no una escrita a mano', async () => {
    const i = await informeDeEjemplo();
    expect(i.app.version).toBe(VERSION);
    expect(i.app.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  /* M6: el informe declara el perfil con su huella, y si el sello que se mostró es
     peor que el que declara el perfil, dice las dos cosas y por qué. */
  it('declara el perfil, su huella y el firmware que declaró la persona', async () => {
    const i = await informeDeEjemplo({ equipo: 'cuffia-ag9500', firmware: '1.0' });
    expect(i.equipo?.id).toBe('cuffia-ag9500');
    expect(i.equipo?.huellaDelPerfil).toMatch(/^[0-9a-f]{64}$/);
    expect(i.equipo?.firmwareDeclarado).toBe('1.0');
    // el sello es el del perfil: la app no lo cambia
    expect(i.equipo?.verificacion).toBe('documentado');
    expect(i.equipo?.otraVersion).toBe(false);
  });

  it('el PDF nombra el dato de perfil que falta, no la ruta del campo', async () => {
    const i = await informeDeEjemplo({ equipo: 'cuffia-ag9500' });
    const faltan = i.verificacionesNoRealizadas.filter((v) => v.campo);
    expect(faltan.length).toBeGreaterThan(0);
    const texto = renglonesDelInforme(i, t, 'es-AR')
      .map((r) => r.texto)
      .join(' ');
    expect(texto).toContain(t('campo.carpeta'));
    expect(texto).not.toContain('salida.carpeta');
  });

  it('sin límite del lote: la sección dice «no cargado» (F-R14)', async () => {
    const i = await informeDeEjemplo();
    expect(i.limite.estado).toBe('no-cargado');
    const texto = renglonesDelInforme(i, t, 'es-AR').map((r) => r.texto);
    expect(texto).toContain(t('repLimT'));
    expect(texto).toContain(t('repLimNone'));
  });

  it('sin límite del lote: las reglas que lo necesitan quedan declaradas (F-R14)', async () => {
    const i = await informeDeEjemplo();
    expect(i.verificacionesNoRealizadas.length).toBeGreaterThan(0);
    for (const v of i.verificacionesNoRealizadas) {
      expect(v.motivo, `${v.id} sin motivo`).toBeTruthy();
    }
    const texto = renglonesDelInforme(i, t, 'es-AR').map((r) => r.texto);
    expect(texto).toContain(t('repNoEval'));
    // el motivo se escribe, no solo el id de la regla
    const primera = i.verificacionesNoRealizadas[0]!;
    expect(texto.some((x) => x.startsWith(`${primera.id}:`) && x.length > primera.id.length + 4)).toBe(
      true,
    );
  });

  it('una regla no evaluada no cuenta como regla en orden (D-37)', async () => {
    const i = await informeDeEjemplo();
    const ids = new Set(i.verificacionesNoRealizadas.map((v) => v.id));
    for (const h of i.hallazgos) expect(ids.has(h.id)).toBe(false);
    /* Las cifras del informe tienen que cerrar: si no, faltan reglas y no se sabe
       dónde fueron. */
    expect(i.reglas.revisadas).toBe(
      i.reglas.conHallazgo + i.reglas.limpias + i.reglas.noVerificables,
    );
    expect(i.reglas.noVerificables).toBe(i.verificacionesNoRealizadas.length);
  });

  it('el modo experto sale de la bitácora y no del interruptor (D-45)', async () => {
    const base = await estadoDeEjemplo();
    const bitacora = await registrar(base.bitacora, {
      tipo: 'bloqueo-salteado',
      sobre: 'G01',
      detalle: 'se siguió igual',
      justificacion: 'es una prueba y lo sé',
      modo: 'experto',
    });
    /* El interruptor apagado DESPUÉS de saltear: el informe lo tiene que seguir
       diciendo, que es justo para lo que existe la bitácora. */
    const i = await informeDeEjemplo({ bitacora, modoExperto: false });
    expect(i.modoExperto.seUso).toBe(true);
    expect(i.modoExperto.decisiones).toBe(1);
    expect(i.avisosDestacados).toContain('bloqueo-salteado');
  });

  it('los avisos van arriba de todo y en el idioma elegido', async () => {
    const base = await estadoDeEjemplo();
    const bitacora = await registrar(base.bitacora, {
      tipo: 'bloqueo-salteado',
      sobre: 'G01',
      detalle: 'se siguió igual',
      justificacion: 'es una prueba y lo sé',
      modo: 'experto',
    });
    const i = await informeDeEjemplo({ bitacora });
    const renglones = renglonesDelInforme(i, t, 'es-AR');
    const aviso = renglones.findIndex((r) => r.texto.startsWith(t('rep.attn')));
    const equipo = renglones.findIndex((r) => r.texto === t('rep.equipo'));
    expect(aviso).toBeGreaterThanOrEqual(0);
    expect(aviso, 'el aviso tiene que ir antes que el resto').toBeLessThan(equipo);
    expect(avisos(i, t)).toEqual([t('rep.skipped')]);
  });

  /* P-33, decidido por Gon: el informe nombra el archivo y la columna. Son del
     usuario, y el informe es suyo. */
  it('el informe nombra el archivo y la columna', async () => {
    const i = await informeDeEjemplo();
    expect(i.entrada.nombre).toBe('lote_ejemplo');
    expect(i.datos.columna).toBe('dosis');
    expect(Object.keys(i.entrada.huellas).length).toBeGreaterThan(0);
  });

  it('el informe declara con qué codificación se leyó el texto del .dbf', async () => {
    /* Va al lado del CRS y por el mismo motivo que ahí dice «declarado a mano»:
       quien revise el archivo en el monitor tiene que poder saber si un nombre
       con acento lo leímos o lo dedujimos (D-175). El archivo de ejemplo lo
       escribe nuestro propio escritor, que ahora deja su `.cpg`, así que es
       también la prueba de que ese `.cpg` llega hasta acá. */
    const i = await informeDeEjemplo();
    expect(i.entrada.codificacion).toEqual({ nombre: 'latin1', segun: 'cpg' });

    const renglones = renglonesDelInforme(i, t, 'es-AR').map((r) => r.texto);
    const linea = renglones.find((x) => x.startsWith('Texto del .dbf:'));
    expect(linea).toBe(`Texto del .dbf: latin1 (${t('rep.textoCpg')})`);
  });

  it('el JSON no cambia con el idioma de la pantalla: es dato', async () => {
    const i = await informeDeEjemplo();
    const json = informeComoJson(i);
    for (const clave of ['rep.attn', 'repLimNone', 'rep.equipo'] as const) {
      expect(json).not.toContain(DICCIONARIOS['es-AR'][clave]);
    }
  });
});

/* ==================== los tres idiomas ==================== */

describe('el informe sale en el idioma elegido (regla 10)', () => {
  it('ningún renglón queda sin traducir en ningún idioma', async () => {
    const i = await informeDeEjemplo();
    for (const idioma of IDIOMAS) {
      const ti = traductor(DICCIONARIOS[idioma]);
      const renglones = renglonesDelInforme(i, ti, idioma);
      expect(renglones.length).toBeGreaterThan(20);
      // una clave sin traducir se vería como el nombre de la clave
      for (const r of renglones) {
        expect(r.texto, `clave cruda en ${idioma}`).not.toMatch(/^(rep|hoja|x)\.[a-zA-Z]+$/);
        expect(r.texto, `undefined en ${idioma}`).not.toContain('undefined');
      }
    }
  });

  it('el título cambia de idioma', async () => {
    const i = await informeDeEjemplo();
    const titulos = IDIOMAS.map(
      (idioma) => renglonesDelInforme(i, traductor(DICCIONARIOS[idioma]), idioma)[0]?.texto,
    );
    expect(new Set(titulos).size).toBe(3);
  });
});

/* ==================== reproducible (F-R15) ==================== */

describe('misma entrada, mismas huellas', () => {
  it('el JSON es idéntico en dos corridas', async () => {
    const a = informeComoJson(await informeDeEjemplo());
    const b = informeComoJson(await informeDeEjemplo());
    expect(a).toBe(b);
  });

  it('el PDF da los mismos bytes en dos corridas', async () => {
    const i = await informeDeEjemplo();
    const a = await informeComoPdf(i, t, 'es-AR');
    const b = await informeComoPdf(i, t, 'es-AR');
    expect(await huella(a)).toBe(await huella(b));
  });

  it('el PDF cambia si cambia el informe', async () => {
    const i = await informeDeEjemplo();
    const p = { ...i.totales.porProducto[0]!, columna: 'OTRA' };
    const otro: Informe = { ...i, totales: { ...i.totales, porProducto: [p] } };
    const a = await informeComoPdf(i, t, 'es-AR');
    const b = await informeComoPdf(otro, t, 'es-AR');
    expect(await huella(a)).not.toBe(await huella(b));
  });

  it('el PDF se abre y pagina solo cuando el texto no entra', async () => {
    const pdf = await informeComoPdf(await informeDeEjemplo(), t, 'es-AR');
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const { PDFDocument } = await import('pdf-lib');
    const leido = await PDFDocument.load(pdf);
    expect(leido.getPageCount()).toBeGreaterThan(1);
    expect(leido.getTitle()).toContain(t('rep.title'));
  });

  it('el .zip de la salida es idéntico en dos corridas', async () => {
    const archivos = [
      { ruta: 'a/uno.shp', datos: new Uint8Array([1, 2, 3]), huella: 'x' },
      { ruta: 'dos.dbf', datos: new Uint8Array([4, 5]), huella: 'y' },
    ];
    expect(await huella(unZip(archivos))).toBe(await huella(unZip(archivos)));
  });

  it('el .zip guarda cada archivo en su ruta y sin tocar los bytes', () => {
    const archivos = [
      { ruta: 'AgGPS/Prescriptions/lote.shp', datos: new Uint8Array([9, 8, 7]), huella: 'x' },
      { ruta: 'informe_lote.json', datos: new TextEncoder().encode('{"a":1}'), huella: 'y' },
    ];
    const dentro = unzipSync(unZip(archivos));
    expect(Object.keys(dentro).sort()).toEqual([
      'AgGPS/Prescriptions/lote.shp',
      'informe_lote.json',
    ]);
    expect([...(dentro['AgGPS/Prescriptions/lote.shp'] as Uint8Array)]).toEqual([9, 8, 7]);
  });
});

/* ==================== la salida completa ==================== */

describe('la salida: prescripción, mapa de prueba e informe', () => {
  it('lleva la prescripción, el mapa de prueba y el informe en los dos formatos', async () => {
    const e = await estadoDeEjemplo();
    const s = await generarSalida(e, t, 'es-AR', CUANDO);
    expect(s).not.toBeNull();
    const rutas = s!.archivos.map((a) => a.ruta);
    /* Una sola .shp: la prescripcion. El mapa de prueba ya no sale solo (D-208),
       porque terminaba adentro de la carpeta que el monitor lee como recetas. */
    expect(rutas.filter((r) => r.endsWith('.shp')).length).toBe(1);
    expect(rutas.some((r) => r.includes('_prueba'))).toBe(false);
    expect(rutas.some((r) => r.endsWith('.pdf'))).toBe(true);
    expect(rutas.some((r) => r.endsWith('.json'))).toBe(true);
    // el informe va en la raíz: el monitor no tiene nada que hacer con un PDF
    for (const r of rutas.filter((x) => x.endsWith('.pdf') || x.endsWith('.json'))) {
      expect(r).not.toContain('/');
    }
  });

  it('cada huella del informe es la del archivo que se escribió', async () => {
    const e = await estadoDeEjemplo();
    const s = (await generarSalida(e, t, 'es-AR', CUANDO))!;
    for (const a of s.exportacion.archivos) {
      expect(await huella(a.datos), a.ruta).toBe(a.huella);
      const enElInforme = s.informe.salida?.archivos.find((x) => x.ruta === a.ruta);
      expect(enElInforme?.huella, `${a.ruta} no figura en el informe`).toBe(a.huella);
    }
  });

  it('la hoja imprimible dice lo que hay que tocar, y sin mapa de prueba no lista figuras', async () => {
    const e = await estadoDeEjemplo();
    const s = (await generarSalida(e, t, 'es-AR', CUANDO))!;
    /* Sin mapa de prueba no hay figuras que tildar; el resto de la hoja (columna,
       unidad, fuera de zona, huella) sigue siendo lo que la persona lleva al lote. */
    expect(s.hoja.figuras).toHaveLength(0);
    expect(s.hoja.productos).toEqual([{ columna: 'dosis', unidad: 'L/ha', fueraDeZona: 0 }]);
    expect(s.hoja.huella).toMatch(/^[0-9a-f]{64}$/);
  });

  it('dos corridas con la misma entrada dan las mismas huellas (F-R15)', async () => {
    const e = await estadoDeEjemplo();
    const a = (await generarSalida(e, t, 'es-AR', CUANDO))!;
    const b = (await generarSalida(e, t, 'es-AR', CUANDO))!;
    expect(a.archivos.map((x) => `${x.ruta} ${x.huella}`)).toEqual(
      b.archivos.map((x) => `${x.ruta} ${x.huella}`),
    );
  });
});

/* ==================== el dibujo del PDF ==================== */

describe('el texto entra en la página', () => {
  const fuente = { widthOfTextAtSize: (s: string, tam: number) => s.length * tam * 0.5 };

  it('un renglón vacío queda como un espacio', () => {
    expect(partir('', fuente, 10, 100)).toEqual(['']);
  });

  it('parte en palabras y no pierde ninguna', () => {
    const texto = 'uno dos tres cuatro cinco seis siete ocho nueve diez';
    const lineas = partir(texto, fuente, 10, 100);
    expect(lineas.length).toBeGreaterThan(1);
    expect(lineas.join(' ').split(/\s+/)).toEqual(texto.split(' '));
  });

  it('una huella de 64 caracteres se parte y no se pierde nada', () => {
    const h = 'a'.repeat(64);
    const lineas = partir(h, fuente, 10, 100);
    expect(lineas.length).toBeGreaterThan(1);
    expect(lineas.join('')).toBe(h);
  });

  it('los acentos y los signos de los tres idiomas pasan enteros', () => {
    const texto = 'Verificación · «límite» – ação, não, português';
    expect(seguro(texto)).toBe(texto);
  });

  it('un nombre en otro alfabeto no rompe el informe', async () => {
    expect(seguro('勘定.shp')).toBe('??.shp');
    const i = await informeDeEjemplo();
    const otro: Informe = { ...i, entrada: { ...i.entrada, nombre: '勘定' } };
    const pdf = await informeComoPdf(otro, t, 'es-AR');
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
