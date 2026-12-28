/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Varios equipos en una pasada (M9, bloque 4).

   El caso: la misma prescripción va a dos terminales distintos. Volver a cargar el
   archivo y a declarar la columna, la unidad y el distanciamiento es trabajo
   repetido en el que se puede escribir otra cosa sin querer.

   Las dos cosas que se prueban acá son las dos que pueden salir mal:

   - que una reparación del primer equipo se arrastre al segundo, que es el error
     silencioso que este camino podría introducir;
   - que la bitácora siga entera. No se corta al cambiar de equipo —cortarla
     perdería la cadena de huellas, que es lo único que la hace valer algo— así que
     el informe del segundo trae decisiones del primero, y tiene que decirlo. */

import { describe, expect, it } from 'vitest';
import { auditar } from '../src/engine/motor';
import { REGLAS } from '../src/engine/reglas';
import {
  equiposDeLaBitacora,
  huboOtroEquipo,
  huboVariosEquipos,
  registrar,
  revisarCadena,
  type Entrada,
} from '../src/engine/bitacora';
import { ESTADO_INICIAL, paraOtroEquipo, type Estado } from '../src/app/flujo';
import { contextoDe } from '../src/app/auditoria';
import { armarInforme } from '../src/report/datos';
import { renglonesDelInforme, avisos } from '../src/report/pdf';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas, type Lectura } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import { traductor } from '../src/i18n/index';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import { METODO_SUPERFICIE } from '../src/io/geometria';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';
import type { Diccionario } from '../src/i18n/index';

const AREA = CONFIG.areaDeTrabajo;
const t = traductor(esAR as Diccionario);

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
];

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

async function archivo(): Promise<Lectura> {
  const e = escribirShapefile(
    [6, 9, 12].map((d, i) => ({
      anillos: [cuadrado(-66 + i * 0.02, -33.5, 0.01)],
      atributos: { ID: i + 1, dosis: d },
    })),
    CAMPOS,
    { prj: WKT_WGS84 },
  );
  return leerEntradas(
    [
      { nombre: 'lote.shp', datos: e.shp },
      { nombre: 'lote.shx', datos: e.shx },
      { nombre: 'lote.dbf', datos: e.dbf },
      { nombre: 'lote.prj', datos: e.prj as Uint8Array },
    ],
    { area: AREA },
  );
}

const perfilDe = (id: string) => ({ id, version: '0.3.0', verificacion: 'documentado' });

/** Una bitácora como la que deja una pasada completa con un equipo. */
async function bitacoraDe(...equipos: string[]): Promise<readonly Entrada[]> {
  let b: readonly Entrada[] = [];
  for (const [i, id] of equipos.entries()) {
    if (i > 0) {
      b = await registrar(b, {
        modo: 'normal',
        tipo: 'otro-equipo',
        sobre: equipos[i - 1] as string,
        detalle: 'se empieza de nuevo',
        perfil: perfilDe(equipos[i - 1] as string),
      });
    }
    b = await registrar(b, {
      modo: 'normal',
      tipo: 'reparacion-aplicada',
      sobre: 'agrupar-multiparte',
      detalle: 'agrupar por dosis',
      perfil: perfilDe(id),
    });
  }
  return b;
}

/* ==================== lo que se conserva y lo que se reinicia ==================== */

describe('empezar de nuevo para otro equipo', () => {
  /** Un estado como queda al terminar una pasada: con todo puesto. */
  async function terminado(): Promise<Estado> {
    const lectura = await archivo();
    return {
      ...ESTADO_INICIAL,
      lectura,
      tipo: 'maquina',
      equipo: 'cuffia-ag9500',
      firmware: '4.2',
      columna: 'dosis',
      unidad: 'sem/ha',
      distanciaSurco: 52,
      clase: 'producto',
      fueraDeZona: 0,
      totalEsperado: 780000,
      mapa: { registros: lectura.shp.registros, dosis: [[6], [9], [12]] },
      aplicadas: ['agrupar-multiparte'],
      conversion: { de: 'sem/ha', a: 'sem/m', factor: 0.000052, distanciaSurco: 52 },
      confirmadas: new Set(['M05']),
      salteados: new Set(['P04']),
      justificacion: 'lo probé parado y anduvo',
      modoExperto: true,
      responsable: 'Gon',
      exportado: true,
      alcanzado: 7,
      bitacora: await bitacoraDe('cuffia-ag9500'),
    };
  }

  it('el archivo y lo que se declaró sobre él siguen', async () => {
    const antes = await terminado();
    const despues: Estado = { ...antes, ...paraOtroEquipo(antes) };

    expect(despues.lectura).toBe(antes.lectura);
    expect(despues.columna).toBe('dosis');
    expect(despues.unidad).toBe('sem/ha');
    expect(despues.distanciaSurco).toBe(52);
    expect(despues.clase).toBe('producto');
    expect(despues.fueraDeZona).toBe(0);
    expect(despues.totalEsperado).toBe(780000);
    expect(despues.limite).toBe(antes.limite);
    // el modo experto y el responsable son de la persona, no del equipo
    expect(despues.modoExperto).toBe(true);
    expect(despues.responsable).toBe('Gon');
  });

  it('ninguna reparación del primer equipo se arrastra al segundo', async () => {
    const antes = await terminado();
    const despues: Estado = { ...antes, ...paraOtroEquipo(antes) };

    expect(despues.equipo).toBe(null);
    expect(despues.firmware).toBe('');
    expect(despues.mapa).toBe(null);
    expect(despues.aplicadas).toEqual([]);
    /* La conversión es la más peligrosa: con el mapa en cero y la conversión
       puesta, las dosis volverían a la unidad declarada con el estado diciendo que
       están en la otra. */
    expect(despues.conversion).toBe(null);
    expect([...despues.confirmadas]).toEqual([]);
    expect([...despues.salteados]).toEqual([]);
    expect(despues.justificacion).toBe('');
    expect(despues.exportado).toBe(false);
    expect(despues.salida).toBe(null);
    expect(despues.entrega).toBe(null);
  });

  it('el mapa de trabajo se rearma desde el archivo, sin las reparaciones', async () => {
    const antes = await terminado();
    const despues: Estado = { ...antes, ...paraOtroEquipo(antes) };
    const c = contextoDe(despues);
    // los tres polígonos del archivo, no el agrupado en uno
    expect(c?.mapa.registros).toHaveLength(3);
    expect(c?.mapa.dosis).toEqual([[6], [9], [12]]);
    // y sin equipo elegido, las reglas de perfil no corren
    expect(auditar(c!, REGLAS).hallazgos.some((h) => h.id === 'P09')).toBe(false);
  });

  it('la bitácora no se corta: no está entre lo que se reinicia', async () => {
    const antes = await terminado();
    expect(paraOtroEquipo(antes)).not.toHaveProperty('bitacora');
    expect({ ...antes, ...paraOtroEquipo(antes) }.bitacora).toBe(antes.bitacora);
  });
});

/* ==================== la bitácora sabe por cuántos equipos pasó ==================== */

describe('la bitácora con más de un equipo', () => {
  it('los lista en orden y sin repetir', async () => {
    const b = await bitacoraDe('cuffia-ag9500', 'trimble-fmx-tmx2050');
    expect(equiposDeLaBitacora(b)).toEqual(['cuffia-ag9500', 'trimble-fmx-tmx2050']);
    expect(huboVariosEquipos(b)).toBe(true);
    expect(huboOtroEquipo(b)).toBe(true);
  });

  it('con uno solo, no hay nada que avisar', async () => {
    const b = await bitacoraDe('cuffia-ag9500');
    expect(equiposDeLaBitacora(b)).toEqual(['cuffia-ag9500']);
    expect(huboVariosEquipos(b)).toBe(false);
    expect(huboOtroEquipo(b)).toBe(false);
  });

  it('la cadena de huellas sigue entera después del cambio', async () => {
    const b = await bitacoraDe('cuffia-ag9500', 'trimble-fmx-tmx2050');
    expect(b).toHaveLength(3);
    expect(await revisarCadena(b)).toEqual([]);
  });
});

/* ==================== el informe lo declara ==================== */

describe('el informe del segundo equipo', () => {
  async function informeCon(...equipos: string[]) {
    const e: Estado = {
      ...ESTADO_INICIAL,
      lectura: await archivo(),
      columna: 'dosis',
      unidad: 'L/ha',
    };
    const c = contextoDe(e)!;
    return armarInforme({
      contexto: c,
      huellaDelPerfil: null,
      firmwareDeclarado: null,
      auditoria: auditar(c, REGLAS),
      bitacora: await bitacoraDe(...equipos),
      confirmadas: new Set(),
      exportacion: null,
      responsable: '',
      nombreDeLaApp: 'prueba',
      versionDeLaApp: '0',
      generadoEl: new Date('2026-12-06T12:00:00Z'),
    });
  }

  it('avisa arriba de todo que el archivo pasó por más de un equipo, y por cuáles', async () => {
    const i = await informeCon('cuffia-ag9500', 'trimble-fmx-tmx2050');
    expect(i.avisosDestacados).toContain('varios-equipos:cuffia-ag9500, trimble-fmx-tmx2050');
    // y el PDF lo escribe como una oración, no como un código
    const texto = avisos(i, t).join(' ');
    expect(texto).toContain('cuffia-ag9500, trimble-fmx-tmx2050');
    expect(texto).not.toContain('varios-equipos:');
  });

  it('con un solo equipo no avisa nada', async () => {
    const i = await informeCon('cuffia-ag9500');
    expect(i.avisosDestacados.some((a) => a.startsWith('varios-equipos'))).toBe(false);
  });

  it('cada decisión dice de qué equipo es, y solo cuando hay más de uno', async () => {
    const dos = renglonesDelInforme(await informeCon('cuffia-ag9500', 'trimble-fmx-tmx2050'), t, 'es-AR')
      .map((x) => x.texto)
      .join('\n');
    expect(dos).toContain('cuffia-ag9500 ·');
    expect(dos).toContain('trimble-fmx-tmx2050 ·');

    /* Con un solo equipo la línea queda como siempre: repetir el mismo id en cada
       decisión sería ruido en el informe que lee todo el mundo. */
    const uno = renglonesDelInforme(await informeCon('cuffia-ag9500'), t, 'es-AR')
      .map((x) => x.texto)
      .join('\n');
    expect(uno).toContain('Reparación aplicada · Agrupar por dosis (multiparte)');
    expect(uno).not.toContain('cuffia-ag9500 ·');
  });

  it('el PDF nombra la reparación en su idioma, y el dato sigue siendo el identificador', async () => {
    /* D-255. El JSON no se traduce (D-79): lo lee un programa, y el identificador
       además entra en la huella de la entrada. */
    const i = await informeCon('cuffia-ag9500');
    const pdf = renglonesDelInforme(i, traductor(en as Diccionario), 'en')
      .map((x) => x.texto)
      .join('\n');
    expect(pdf).toContain('Repair applied · Group by rate (multipart)');
    expect(pdf).not.toContain('agrupar-multiparte');
    expect(i.bitacora[0]?.sobre).toBe('agrupar-multiparte');
  });

  it('el PDF escribe el método de superficie en su idioma, y es el que se usa', async () => {
    const i = await informeCon('cuffia-ag9500');
    const renglon = (d: unknown, idioma: 'es-AR' | 'en') =>
      renglonesDelInforme(i, traductor(d as Diccionario), idioma).find((x) => x.texto.includes('WGS84'))?.texto;
    // atado a la constante: si cambia el método, el texto traducido no puede quedar viejo
    expect(renglon(esAR, 'es-AR')).toBe(`Método de superficie: ${METODO_SUPERFICIE}`);
    expect(renglon(en, 'en')).toBe('Area method: authalic latitude on the WGS84 ellipsoid');
  });
});
