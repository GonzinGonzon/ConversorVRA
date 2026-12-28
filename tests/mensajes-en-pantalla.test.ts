/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Los mensajes del motor, adonde llegan: las pantallas y el informe (D-256).

   `mensajes-del-motor` prueba que cada frase existe en los tres idiomas. Esto prueba
   el cable: que cada lugar que muestra una la pase por el diccionario, y que el JSON
   del informe siga igual sea cual sea el idioma de la pantalla (D-79). */

import { h, render } from 'preact';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cargarLectura } from '../src/app/cargar';
import { generarSalida, type Salida } from '../src/app/exportacion';
import type { Cambiar } from '../src/app/cambios';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { estadoDe } from '../src/app/limite-app';
import { auditoriaDe, mapaDeTrabajo } from '../src/app/auditoria';
import { Archivo } from '../src/app/pantallas/Archivo';
import { EquipoPropio } from '../src/app/pantallas/EquipoPropio';
import { Reparaciones } from '../src/app/pantallas/Reparaciones';
import { Exportar, Revision } from '../src/app/pantallas/Pasos';
import { RecuadroLimite } from '../src/ui/LimiteDelLote';
import { CONFIG } from '../src/config/app';
import { resumirColumna, leerEntradas, type Lectura } from '../src/io/leer';
import { mapaDe } from '../src/engine/mapa';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerLimite } from '../src/io/limite/leer-limite';
import { informeComoJson } from '../src/report/datos';
import { renglonesDelInforme } from '../src/report/pdf';
import { observarArchivo, notaDeLaFuente } from '../src/profiles/desde-archivo';
import { interpolar, traductor, type Diccionario, type Idioma } from '../src/i18n/index';
import { medidasLegibles } from '../src/i18n/formato';
import { B0, limiteShapefile, rect } from './fixtures/limites';
import { nombreDeTipo, type Anillo } from '../src/io/shp';
import { ErrorConMensaje } from '../src/i18n/error';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';

const DIC: Record<Idioma, Diccionario> = {
  'es-AR': esAR as Diccionario,
  en: en as Diccionario,
  'pt-BR': ptBR as Diccionario,
};

const cuadrado = (x: number, y: number, l: number): Anillo => [
  [x, y], [x, y + l], [x + l, y + l], [x + l, y], [x, y],
];
const UTM20S =
  'PROJCS["WGS_1984_UTM_Zone_20S",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-63],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",10000000],UNIT["Meter",1]]';
const MONO: Anillo = [[-66, -33.5], [-65.99, -33.49], [-65.99, -33.5], [-66, -33.49], [-66, -33.5]];

/** Un shapefile con un dibujo cruzado, una fila borrada y el sistema que se pida. */
async function archivo(prj: string = WKT_WGS84): Promise<Lectura> {
  const s = escribirShapefile(
    [MONO, cuadrado(-65.9, -33.5, 0.01)].map((a, i) => ({ anillos: [a], atributos: { ID: i, dosis: 6 + i } })),
    [
      { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj },
  );
  const dbf = new Uint8Array(s.dbf);
  dbf[97] = 0x2a;
  return leerEntradas(
    [
      { nombre: 'lote.shp', datos: s.shp },
      { nombre: 'lote.shx', datos: s.shx },
      { nombre: 'lote.dbf', datos: dbf },
      { nombre: 'lote.prj', datos: new TextEncoder().encode(prj) },
    ],
    { area: CONFIG.areaDeTrabajo },
  );
}

const estado = async (extra: Partial<Estado> = {}): Promise<Estado> => {
  const lectura = extra.lectura ?? (await archivo());
  return {
    ...ESTADO_INICIAL,
    lectura,
    mapa: mapaDe(lectura, [resumirColumna(lectura, 'dosis')]),
    tipo: 'maquina',
    equipo: 'cuffia-ag9500',
    columna: 'dosis',
    unidad: 'L/ha',
    fueraDeZona: 0,
    ...extra,
  };
};

let caja: HTMLElement | null = null;
afterEach(() => {
  if (caja) render(null, caja);
  caja = null;
});
const leido = () => (caja?.textContent ?? '').replace(/\s+/g, ' ');

/** Monta un componente y devuelve lo que se lee en pantalla. */
function montar(
  componente: unknown,
  e: Estado,
  idioma: Idioma,
  set: Cambiar = () => undefined,
): string {
  caja ??= document.createElement('div');
  render(
    h(componente as never, {
      e,
      set,
      ir: () => undefined,
      abrirGuia: () => undefined,
      t: traductor(DIC[idioma]),
      idioma,
    } as never),
    caja,
  );
  return leido();
}

/** Aprieta el botón que dice eso y espera a que la pantalla conteste. */
async function apretar(dice: string): Promise<string> {
  const boton = [...caja!.querySelectorAll('button')].find((b) => b.textContent?.includes(dice));
  expect(boton, `no hay un botón «${dice}»`).toBeDefined();
  boton!.click();
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
  return leido();
}

/** Elige archivos en un `<input type="file">` y espera a que la pantalla lo cuente. */
async function elegir(cual: number, archivos: File[]): Promise<string> {
  const entrada = caja!.querySelectorAll('input[type=file]')[cual] as HTMLInputElement;
  Object.defineProperty(entrada, 'files', { value: archivos, configurable: true });
  entrada.dispatchEvent(new Event('change', { bubbles: true }));
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
  return leido();
}
const comoFile = (nombre: string, datos: Uint8Array | string): File =>
  new File([datos as BlobPart], nombre);

describe('un archivo que no se puede leer', () => {
  const conError = async (): Promise<Estado> => {
    let e: Estado = { ...ESTADO_INICIAL };
    await cargarLectura(
      (p) => (e = { ...e, ...p }),
      () => leerEntradas([{ nombre: 'notas.txt', datos: new Uint8Array() }], { area: CONFIG.areaDeTrabajo }),
    );
    return e;
  };

  it('se explica en el idioma de la pantalla', async () => {
    const x = montar(Archivo, await conError(), 'en');
    expect(x).toContain('There is no shapefile among the files.');
    expect(x).toContain('Received: notas.txt.');
    expect(x).not.toContain('ningún');
  });

  it('y si se cambia el idioma con el error a la vista, el error cambia', async () => {
    const e = await conError();
    montar(Archivo, e, 'es-AR');
    expect(leido()).toContain('No hay ningún shapefile entre los archivos.');
    expect(montar(Archivo, e, 'pt-BR')).toContain('Não há nenhum shapefile entre os arquivos.');
  });

  it('un error que no es nuestro se muestra como vino, sin taparlo', async () => {
    let e: Estado = { ...ESTADO_INICIAL };
    await cargarLectura((p) => (e = { ...e, ...p }), () => Promise.reject(new TypeError('boom')));
    expect(montar(Archivo, e, 'en')).toContain('boom');
  });
});

describe('un archivo leído con avisos', () => {
  it('la pantalla los dice en inglés: avisos, geometría y sistema de coordenadas', async () => {
    const e = await estado({ lectura: await archivo('PROJCS["POSGAR 5",UNIT["Meter",1]]') });
    const x = montar(Archivo, e, 'en');
    expect(x).toContain('Rows marked as deleted in the table: 1.');
    expect(x).toContain('#1: segments 1 and 3 cross');
    expect(x).toContain('POSGAR 5 — projected, in metres');
    expect(x).not.toMatch(/borradas|se cruzan|proyectado/);
  });

  it('y Revisión nombra el sistema de coordenadas igual que Archivo', async () => {
    const e = await estado({ lectura: await archivo('PROJCS["POSGAR 5",UNIT["Meter",1]]') });
    const x = montar(Revision, e, 'en');
    expect(x).toContain('POSGAR 5 — projected, in metres');
    expect(x).not.toMatch(/\[object|proyectado/);
  });
});

describe('Revisión, con lo que mandan los lectores', () => {
  it('G06 nombra en inglés los tipos de geometría que sobran', async () => {
    const lectura = await archivo();
    const e = await estado({
      lectura: {
        ...lectura,
        tiposNoPoligono: [
          { tipo: 3, nombre: nombreDeTipo(3), cuantos: 2 },
          { tipo: 21, nombre: nombreDeTipo(21), cuantos: 1 },
        ],
      },
    });
    expect(montar(Revision, e, 'en')).toContain('line, point M');
  });

  it('L09 dice en qué está el límite, no solo cómo se llama', async () => {
    const l = await leerLimite(limiteShapefile([{ anillos: [B0()] }], { prj: UTM20S }), {
      crearDocumento: () => null as never,
    });
    const e = await estado();
    const x = montar(Revision, { ...e, limite: estadoDe(l, null, null) }, 'en');
    expect(x).toContain('and the boundary in WGS_1984_UTM_Zone_20S — projected');
  });
});

describe('el límite del lote', () => {
  it('los avisos salen en el idioma de la pantalla', async () => {
    const l = await leerLimite(limiteShapefile([{ anillos: [B0()] }], { sinShx: true }), {
      crearDocumento: () => null as never,
    });
    const x = montar(RecuadroLimite, await estado({ limite: estadoDe(l, null, null) }), 'en');
    expect(x).toContain('The boundary has no .shx. It can still be read.');
    expect(x).not.toContain('Se puede leer igual');
  });

  it('un .shp cortado dice qué pasó y también qué hacer', async () => {
    /* El detalle se perdía: la pantalla solo lo buscaba en los errores propios del
       límite, y este lo tira el lector del .shp, que es el mismo de la prescripción. */
    const [shp] = limiteShapefile([{ anillos: [B0()] }]);
    montar(RecuadroLimite, await estado(), 'en');
    const x = await elegir(0, [comoFile('limite.shp', shp!.datos.slice(0, 150))]);
    expect(x).toContain('The .shp file is cut short.');
    expect(x).toContain('Ask for the file again: it arrived incomplete.');
  });

  it('en otro sistema que la prescripción, nombra los dos y anota a cuál se pasó', async () => {
    /* El límite en metros y la prescripción en grados: L09. Al revés no se ofrece:
       primero se pasa la prescripción (tests/archivo-en-metros). */
    const l = await leerLimite(limiteShapefile([{ anillos: [B0()] }], { prj: UTM20S }), {
      crearDocumento: () => null as never,
    });
    const e = await estado({ limite: estadoDe(l, null, null) });
    const cambios: Partial<Estado>[] = [];
    const x = montar(RecuadroLimite, e, 'en', (c) => {
      cambios.push(typeof c === 'function' ? c(e) : c);
    });
    expect(x).toMatch(/is in GCS_WGS_1984 .* and the boundary in WGS_1984_UTM_Zone_20S — projected, in metres/);

    await apretar((en as Diccionario).limReproy);
    const anotado = cambios.flatMap((c) => c.bitacora ?? []).map((b) => b.detalle);
    expect(anotado.join()).toMatch(/^The boundary is now in GCS_WGS_1984 \(EPSG:4326\)\.$/);
  });

  it('un aviso que se repite en cada shapefile del .zip sale una sola vez', async () => {
    const partes = ['a', 'b'].flatMap((base, i) =>
      limiteShapefile([{ anillos: [rect(i * 2000, 0, 1000, 1000)] }], { base, sinDbf: true }),
    );
    const l = await leerLimite(partes, { crearDocumento: () => null as never });
    expect(l.poligonos).toHaveLength(2);
    expect(l.avisos.filter((a) => a.clave === 'leeLim.sinDbf')).toHaveLength(1);
  });

  it('L01 bloquea por lo que dice el lector, no por cómo está escrita la frase', async () => {
    const l = await leerLimite(limiteShapefile([{ anillos: [B0(), rect(200, 200, 200, 200)] }]), {
      crearDocumento: () => null as never,
    });
    const e = await estado();
    const x = montar(Revision, { ...e, limite: estadoDe(l, null, mapaDeTrabajo(e)) }, 'en');
    expect(x).toContain((en as Diccionario).fL01T);
  });
});

describe('el equipo propio', () => {
  it('un perfil mal armado se explica en el idioma de la pantalla', async () => {
    montar(EquipoPropio, { ...ESTADO_INICIAL }, 'en');
    const malo = {
      id: 'Mal Id', version: '0.1.0', marca: 'X', modelos: ['Y'], tipo: 'monitor', salida: {}, geometria: {},
      atributos: {}, ceroYFueraDeZona: {}, fuentes: [{}], verificacion: { estado: 'documentado' },
    };
    const x = await elegir(1, [comoFile('p.json', JSON.stringify(malo))]);
    expect(x).toContain('id: the id uses lowercase letters, numbers and hyphens');
  });

  it('un archivo que no se lee, también', async () => {
    montar(EquipoPropio, { ...ESTADO_INICIAL }, 'en');
    expect(await elegir(0, [comoFile('notas.txt', 'x')])).toContain('There is no shapefile among the files.');
  });

  it('lo que se leyó del archivo que anduvo, también', async () => {
    const s = escribirShapefile(
      [{ anillos: [cuadrado(-66, -33.5, 0.01)], atributos: { dosis: 6 } }],
      [{ nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 }],
      { prj: 'PROJCS["POSGAR 5",UNIT["Meter",1]]' },
    );
    montar(EquipoPropio, { ...ESTADO_INICIAL }, 'en');
    const x = await elegir(0, (['shp', 'shx', 'dbf', 'prj'] as const).map((k) => comoFile(`lote.${k}`, s[k]!)));
    expect(x).toContain('POSGAR 5 — projected, in metres');
  });

  it('la nota que queda guardada en el perfil sigue en castellano: es un dato', async () => {
    const nota = notaDeLaFuente(observarArchivo(await archivo(), 'dosis'));
    expect(nota).toContain('GCS_WGS_1984 (EPSG:4326)');
    expect(nota).not.toContain('[object');
  });
});

describe('la salida', () => {
  const CUANDO = new Date('2026-12-25T12:00:00Z');
  const salida: Partial<Record<Idioma, Salida>> = {};
  let e: Estado;
  beforeAll(async () => {
    e = await estado({ lectura: await archivo('GEOGCS["Campo Inchauspe"]') });
    for (const i of ['es-AR', 'en'] as const) {
      salida[i] = (await generarSalida(e, traductor(DIC[i]), i, CUANDO))!;
    }
  });

  it('la pantalla dice en inglés qué se ajustó para el equipo', () => {
    const x = montar(Exportar, { ...e, salida: salida.en!, entrega: { clase: 'zip', nombre: 'a.zip', archivos: 5 } as never }, 'en');
    expect(x).toContain('This equipment does not declare which folder the file goes in');
    expect(x).not.toContain('Este equipo no declara');
  });

  it('si exportar falla, dice por qué en el idioma de la pantalla', async () => {
    const limpio = escribirShapefile(
      [{ anillos: [cuadrado(-66, -33.5, 0.01)], atributos: { dosis: 6 } }],
      [{ nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 }],
      { prj: WKT_WGS84 },
    );
    const lectura = await leerEntradas(
      (['shp', 'shx', 'dbf', 'prj'] as const).map((k) => ({ nombre: `lote.${k}`, datos: limpio[k]! })),
      { area: CONFIG.areaDeTrabajo },
    );
    const listo = await estado({ lectura, equipo: 'trimble-fmx-tmx2050', salida: salida.en!, destino: 'descargar' });
    const confirmadas = new Set(auditoriaDe(listo).hallazgos.map((x) => x.id));
    montar(Exportar, { ...listo, confirmadas } as Estado, 'en', () => {
      throw new ErrorConMensaje({ clave: 'lee.sinPoligonos' });
    });
    expect(await apretar((en as Diccionario).exportBtn)).toContain('There are no polygons to write.');
  });

  it('el PDF también, y nombra el sistema de coordenadas', () => {
    const pdf = renglonesDelInforme(salida.en!.informe, traductor(DIC.en), 'en').map((r) => r.texto).join('\n');
    expect(pdf).toContain('This equipment does not declare which folder the file goes in');
    expect(pdf).toContain('Campo Inchauspe — geographic, not WGS84');
    expect(pdf).not.toMatch(/Este equipo no declara|geográfico/);
  });

  it('el JSON es el mismo en cualquier idioma y conserva la forma que tenía (D-79)', () => {
    const json = informeComoJson(salida.en!.informe);
    expect(json).toBe(informeComoJson(salida['es-AR']!.informe));
    const i = JSON.parse(json);
    expect(i.version).toBe(1);
    expect(i.entrada.crs).toBe('Campo Inchauspe — geográfico, no es WGS84');
    expect(i.salida.ajustes).toContain(
      'Este equipo no declara en qué carpeta va el archivo: queda en la raíz.',
    );
  });
});

describe('una reparación que no se puede calcular', () => {
  it('muestra por qué en vez de una tarjeta vacía', async () => {
    /* Un datum con sus parámetros escritos: el único que se ofrece reproyectar. */
    const e = await estado({
      lectura: await archivo('GEOGCS["Inchauspe",DATUM["Campo_Inchauspe",SPHEROID["International",6378388,297],TOWGS84[-148,136,90,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]'),
    });
    const roto = { ...e.mapa!, registros: [{ numero: 1, tipo: 5, anillos: [[[NaN, 1], [2, 3], [4, 5], [NaN, 1]] as Anillo] }], dosis: [[6]] };
    const x = montar(Reparaciones, { ...e, mapa: roto } as Estado, 'en');
    expect(x).toMatch(/finite number/i);
  });
});

describe('un mensaje adentro de otro', () => {
  const t = traductor(DIC.en);

  it('se dice en el idioma del de afuera, solo o en lista', () => {
    const crs = { clave: 'crs.sinDeclarar' } as const;
    expect(t('limReproyOk', { c: crs })).toBe('The boundary is now in not declared.');
    expect(t('limReproyOk', { c: [crs, { clave: 'geo.punto' }] })).toBe(
      'The boundary is now in not declared, point.',
    );
  });

  it('las cifras del de adentro también llevan el separador del idioma', () => {
    const vars = { c: { clave: 'aj.factor', vars: { n: { n: 0.5 } } } } as const;
    expect(t('limReproyOk', medidasLegibles(vars, 'en'))).toContain('multiplied by 0.5,');
    expect(traductor(DIC['es-AR'])('limReproyOk', medidasLegibles(vars, 'es-AR'))).toContain('por 0,5,');
    // y en una lista
    const lista = medidasLegibles({ c: [vars.c] }, 'es-AR');
    expect(traductor(DIC['es-AR'])('limReproyOk', lista)).toContain('por 0,5,');
  });

  it('sin traductor queda la clave, nunca «[object Object]»', () => {
    expect(interpolar('{c}', { c: { clave: 'geo.punto' } })).toBe('geo.punto');
  });

  it('una cifra chica con cifras significativas no se redondea a cero', () => {
    const v = medidasLegibles({ d: { n: 0.00123456, u: 'kg/ha', cifras: 4 } }, 'es-AR');
    expect(v?.['d']).toBe('0,001235 kg/ha');
  });
});
