/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* Una prescripción en metros se bloquea y se pasa a WGS84 (D-257).

   «En UTM se deben bloquear, y reproyectar a WGS84» (Gon, 27-12-2026).

   Los .prj y las coordenadas los escribió el GDAL de QGIS 3.44 a partir del mismo
   lote en grados, así que lo que se compara es contra otro programa y no contra
   nuestro propio cálculo. Antes un UTM sobre WGS84 se daba por datum desconocido, y
   un Gauss-Krüger sobre POSGAR pasaba sin freno y salía con los metros adentro de un
   .prj que decía WGS84. */

import { h, render } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import { conCambio, type Cambio } from '../src/app/cambios';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { auditoriaDe, contextoDe, entornoDe, mapaDeTrabajo } from '../src/app/auditoria';
import { generarSalida } from '../src/app/exportacion';
import { estadoDe, respuestaInicial, sugerenciaL02 } from '../src/app/limite-app';
import { Archivo } from '../src/app/pantallas/Archivo';
import { Reparaciones } from '../src/app/pantallas/Reparaciones';
import { PreguntaL02, RecuadroLimite } from '../src/ui/LimiteDelLote';
import { CONFIG } from '../src/config/app';
import { aplicar, opcionesPara, type IdReparacion } from '../src/engine/reparaciones';
import { bloqueosQueFrenan, reglasQueEmpeoran } from '../src/engine/motor';
import { leerEntradas, type Lectura } from '../src/io/leer';
import { describir, leerPrj } from '../src/io/prj';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { leerLimite } from '../src/io/limite/leer-limite';
import { traductor, type Clave, type Diccionario, type Idioma } from '../src/i18n/index';
import { decir } from '../src/i18n/formato';
import type { Anillo } from '../src/io/shp';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';

const GCS = (nombre: string, datum: string, esferoide: string) =>
  `GEOGCS["GCS_${nombre}",DATUM["D_${datum}",SPHEROID[${esferoide}]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]`;
const TM = (este: number, norte: number, meridiano: number, k: number, lat: number) =>
  `PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",${este}.0],PARAMETER["False_Northing",${norte}.0],PARAMETER["Central_Meridian",${meridiano}.0],PARAMETER["Scale_Factor",${k}],PARAMETER["Latitude_Of_Origin",${lat}.0],UNIT["Meter",1.0]`;
const ESF_WGS = '"WGS_1984",6378137.0,298.257223563';
const ESF_INT = '"International_1924",6378388.0,297.0';

const UTM20S = `PROJCS["WGS_1984_UTM_Zone_20S",${GCS('WGS_1984', 'WGS_1984', ESF_WGS)},${TM(500000, 10000000, -63, 0.9996, 0)}]`;
const FAJA3 = `PROJCS["POSGAR_1994_Argentina_Zone_3",${GCS('POSGAR_1994', 'POSGAR_1994', ESF_WGS)},${TM(3500000, 0, -66, 1, -90)}]`;
const INCHAUSPE3 = `PROJCS["Campo_Inchauspe_Argentina_3",${GCS('Campo_Inchauspe', 'Campo_Inchauspe', ESF_INT)},${TM(3500000, 0, -66, 1, -90)}]`;

/** El mismo lote de dos polígonos, en los tres sistemas. */
const EN_GRADOS: Anillo[] = [
  [[-65.9, -33.6], [-65.9, -33.595], [-65.895, -33.595], [-65.895, -33.6], [-65.9, -33.6]],
  [[-65.895, -33.6], [-65.895, -33.595], [-65.89, -33.595], [-65.89, -33.6], [-65.895, -33.6]],
];
const EN_UTM20: Anillo[] = [
  [[230897.6777051675, 6278423.114483031], [230882.1302843361, 6278977.745661551], [231346.28094201977, 6278990.744642893], [231361.80148407147, 6278436.114419129], [230897.6777051675, 6278423.114483031]],
  [[231361.80148407147, 6278436.114419129], [231346.28094201977, 6278990.744642893], [231810.43080122286, 6279003.721131973], [231825.9244648725, 6278449.0918613225], [231361.80148407147, 6278436.114419129]],
];
const EN_FAJA3: Anillo[] = [
  [[3509281.557627871, 6282667.317040201], [3509282.093230742, 6283221.893056149], [3509746.1980905477, 6283221.433653716], [3509745.63570744, 6282666.857603929], [3509281.557627871, 6282667.317040201]],
  [[3509745.63570744, 6282666.857603929], [3509746.1980905477, 6283221.433653716], [3510210.302979367, 6283220.951841325], [3510209.713816008, 6282666.3757560495], [3509745.63570744, 6282666.857603929]],
];
const HA = 51.4747;

/* Las reglas que comparan distancias o superficies del terreno. Mientras el mapa
   está en metros no se pueden correr: leerían los metros como grados. */
const MIDEN = ['G03', 'G07', 'L04', 'L05', 'L06', 'L07', 'L09', 'L10', 'M01', 'M02'];

const entradas = (anillos: Anillo[], prj: string | null, base = 'lote') => {
  const s = escribirShapefile(
    anillos.map((a, i) => ({ anillos: [a], atributos: { ID: i + 1, dosis: 6 + 3 * i } })),
    [
      { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
      { nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 },
    ],
    { prj },
  );
  return (['shp', 'shx', 'dbf', 'prj'] as const).flatMap((k) => {
    const datos = s[k];
    return datos ? [{ nombre: `${base}.${k}`, datos }] : [];
  });
};
const leer = (anillos: Anillo[], prj: string | null): Promise<Lectura> =>
  leerEntradas(entradas(anillos, prj), { area: CONFIG.areaDeTrabajo });

const estado = (lectura: Lectura, extra: Partial<Estado> = {}): Estado => ({
  ...ESTADO_INICIAL,
  lectura,
  tipo: 'maquina',
  equipo: 'trimble-fmx-tmx2050',
  columna: 'dosis',
  unidad: 'L/ha',
  fueraDeZona: 0,
  anchoDeTrabajo: 30,
  ...extra,
});
const hallazgo = (e: Estado, id: string) => auditoriaDe(e).hallazgos.find((x) => x.id === id);
/** Lo que ofrece la pantalla: solo para lo que bloquea o manda a reparaciones. */
const ofrece = (e: Estado) =>
  opcionesPara(
    auditoriaDe(e).hallazgos.filter((x) => x.sev === 'bloquea' || x.resolverEn === 'reparaciones').map((x) => x.id),
    entornoDe(e),
  ).map((x) => x.id);
const con = (e: Estado, id: IdReparacion): Estado => ({
  ...e,
  mapa: aplicar(id, mapaDeTrabajo(e)!, entornoDe(e)).mapa,
  aplicadas: [...e.aplicadas, id],
});
const limiteEn = async (e: Estado, anillo: Anillo, prj: string): Promise<Estado> => {
  const l = await leerLimite(entradas([anillo], prj, 'limite'), {
    crearDocumento: (x) => new DOMParser().parseFromString(x, 'application/xml'),
  });
  return { ...e, limite: estadoDe(l, respuestaInicial(l), mapaDeTrabajo(e)) };
};

const DIC = { 'es-AR': esAR, en, 'pt-BR': ptBR } as unknown as Record<Idioma, Diccionario>;
let caja: HTMLElement | null = null;
afterEach(() => {
  if (caja) render(null, caja);
  caja = null;
});
function montar(componente: unknown, e: Estado, set: (c: Cambio) => void = () => undefined): HTMLElement {
  caja ??= document.createElement('div');
  render(h(componente as never, { e, set, ir: () => undefined, t: traductor(DIC['es-AR']), idioma: 'es-AR' }), caja);
  return caja;
}
const texto = (x: Element) => (x.textContent ?? '').replace(/\s+/g, ' ');

const SISTEMAS: [string, string, Anillo[]][] = [
  ['UTM 20S sobre WGS84', UTM20S, EN_UTM20],
  ['Gauss-Krüger faja 3 sobre POSGAR 94', FAJA3, EN_FAJA3],
];

describe.each(SISTEMAS)('%s', (_, prj, anillos) => {
  it('se bloquea y se ofrece pasarlo a WGS84', async () => {
    const e = estado(await leer(anillos, prj));
    const g = hallazgo(e, 'G02');
    expect(g?.sev).toBe('bloquea');
    expect(g?.titulo).toBe('crsNoT');
    expect(g?.resolverEn).toBe('reparaciones');
    expect(ofrece(e)).toEqual(['reproyectar']);
  });

  it('una vez aplicada, G02 y G03 dejan de frenar', async () => {
    const e = con(estado(await leer(anillos, prj)), 'reproyectar');
    expect(hallazgo(e, 'G02')).toBeUndefined();
    expect(hallazgo(e, 'G03')).toBeUndefined();
    expect(auditoriaDe(e).hallazgos.filter((x) => x.sev === 'bloquea')).toEqual([]);
  });

  it('los puntos caen donde los puso GDAL, y las dosis no cambian', async () => {
    const e = con(estado(await leer(anillos, prj)), 'reproyectar');
    e.mapa!.registros.forEach((r, i) =>
      r.anillos[0]!.forEach(([x, y], j) => {
        // 8 decimales de grado es un milímetro
        expect(x).toBeCloseTo(EN_GRADOS[i]![j]![0], 8);
        expect(y).toBeCloseTo(EN_GRADOS[i]![j]![1], 8);
      }),
    );
    expect(e.mapa!.dosis).toEqual([[6], [9]]);
  });

  it('la superficie es la del lote, antes y después', async () => {
    const l = await leer(anillos, prj);
    expect(l.hectareasTotales).toBeCloseTo(HA, 3);
    const e = estado(l);
    const r = aplicar('reproyectar', mapaDeTrabajo(e)!, entornoDe(e));
    expect(r.presupuesto.antes.hectareas).toBeCloseTo(HA, 3);
    expect(r.presupuesto.delta.hectareas).toBeCloseTo(0, 6);
    expect(r.familia).toBe('tecnica');
  });

  it('en la pantalla del archivo se lee la superficie y el lote se dibuja sin deformar', async () => {
    const e = estado(await leer(anillos, prj));
    const x = montar(Archivo, e);
    expect(texto(x)).toContain('51,47 ha');
    // 928 m de ancho por 555 de alto
    const [, , ancho, alto] = x.querySelector('.previa-lienzo svg')!.getAttribute('viewBox')!.split(' ').map(Number);
    const forma = ancho! / alto!;
    expect(forma).toBeGreaterThan(1.6);
    expect(forma).toBeLessThan(1.75);
  });

  it('lo exportado queda en grados y con el .prj de WGS84', async () => {
    const e = con(estado(await leer(anillos, prj)), 'reproyectar');
    const s = await generarSalida(e, traductor(DIC['es-AR']), 'es-AR', new Date('2026-12-27T12:00:00Z'));
    const de = (ext: string) => s!.archivos.find((a) => a.ruta.endsWith(ext))!.datos;
    expect(new TextDecoder().decode(de('.prj'))).toBe(WKT_WGS84);
    const v = new DataView(de('.shp').buffer, de('.shp').byteOffset);
    expect(v.getFloat64(36, true)).toBeCloseTo(-65.9, 7);
    expect(v.getFloat64(44, true)).toBeCloseTo(-33.6, 7);
  });
});

describe('mientras el mapa está en metros', () => {
  it('lo que mide en el terreno queda sin revisar, no aprobado', async () => {
    const e = await limiteEn(estado(await leer(EN_UTM20, UTM20S)), EN_GRADOS[0]!, WKT_WGS84);
    const a = auditoriaDe(e);
    const sinRevisar = a.noVerificables.filter((x) => x.motivo === 'falta-wgs84').map((x) => x.id);
    expect(sinRevisar.sort()).toEqual([...MIDEN].sort());
    expect(a.limpias.filter((x) => MIDEN.includes(x))).toEqual([]);
    expect(a.hallazgos.filter((x) => MIDEN.includes(x.id))).toEqual([]);
  });

  it('y se revisa en cuanto pasa a WGS84', async () => {
    const e = con(await limiteEn(estado(await leer(EN_UTM20, UTM20S)), EN_GRADOS[0]!, WKT_WGS84), 'reproyectar');
    expect(auditoriaDe(e).noVerificables.filter((x) => x.motivo === 'falta-wgs84')).toEqual([]);
    // el límite es uno de los dos polígonos: el otro queda afuera, y L05 lo ve
    expect(hallazgo(e, 'L05')).toBeDefined();
  });

  it('se ofrece solo pasarlo a WGS84: lo demás, después', async () => {
    const [a, b, c, d] = EN_UTM20[0]!;
    const cruzado: Anillo = [a!, c!, b!, d!, a!];
    const e = estado(await leer([cruzado, EN_UTM20[1]!], UTM20S));
    expect(hallazgo(e, 'G04')).toBeDefined();
    expect(ofrece(e)).toEqual(['reproyectar']);
    expect(ofrece(con(e, 'reproyectar'))).toContain('arreglar-geometria');
  });

  it('el modo experto no lo puede saltear', async () => {
    const e = estado(await leer(EN_UTM20, UTM20S), { modoExperto: true });
    const frenan = bloqueosQueFrenan(auditoriaDe(e).hallazgos, new Set(['G02']));
    expect(frenan.map((x) => x.id)).toEqual(['G02']);
    // y la tarjeta para seguir sin resolver no se ofrece, porque no serviría
    expect(texto(montar(Reparaciones, e))).not.toContain(esAR.expSeguirT);
  });

  it('un datum corrido en grados se sigue pudiendo saltear (D-106)', async () => {
    const e = estado(await leer(EN_GRADOS, GCS('Campo_Inchauspe', 'Campo_Inchauspe', ESF_INT)));
    expect(hallazgo(e, 'G02')?.sev).toBe('bloquea');
    expect(bloqueosQueFrenan(auditoriaDe(e).hallazgos, new Set(['G02']))).toEqual([]);
  });
});

describe('en la pantalla de reparaciones', () => {
  it('aparece la tarjeta, sin costo, y al aplicarla se destraba', async () => {
    let e = estado(await leer(EN_UTM20, UTM20S));
    const x = montar(Reparaciones, e, (c) => (e = conCambio(e, c)));
    expect(texto(x)).toContain(esAR.repProyT);
    expect(texto(x)).toContain(esAR.repSinCosto);
    expect(texto(x)).not.toMatch(/\d\.\d{3}\.\d{3}/);
    [...x.querySelectorAll('button')].find((b) => b.textContent === esAR.apply)!.click();
    expect(e.aplicadas).toEqual(['reproyectar']);
    expect(hallazgo(e, 'G02')).toBeUndefined();
  });

  it('deshacer otra reparación no pierde la reproyección, y deshacerla vuelve a bloquear', async () => {
    let e = con(con(estado(await leer(EN_UTM20, UTM20S)), 'reproyectar'), 'agrupar-multiparte');
    // con la segunda puesta tampoco vuelve a bloquear: el mapa sigue siendo WGS84
    expect(hallazgo(e, 'G02')).toBeUndefined();
    const deshacer = () => {
      const x = montar(Reparaciones, e, (c) => (e = conCambio(e, c)));
      [...x.querySelectorAll('button')].find((b) => b.textContent === esAR.undo)!.click();
    };
    deshacer();
    expect(e.aplicadas).toEqual(['reproyectar']);
    expect(e.mapa!.registros[0]!.anillos[0]![0]![0]).toBeCloseTo(-65.9, 7);
    expect(hallazgo(e, 'G02')).toBeUndefined();
    deshacer();
    expect(e.aplicadas).toEqual([]);
    expect(hallazgo(e, 'G02')?.sev).toBe('bloquea');
  });
});

describe('el límite del lote', () => {
  const LOTE: Anillo = [EN_UTM20[0]![0]!, EN_UTM20[0]![1]!, EN_UTM20[1]![2]!, EN_UTM20[1]![3]!, EN_UTM20[0]![0]!];

  it('si venía en los mismos metros, se pide pasarlo recién después de la prescripción', async () => {
    let e = await limiteEn(estado(await leer(EN_UTM20, UTM20S)), LOTE, UTM20S);
    expect(texto(montar(RecuadroLimite, e))).not.toContain(esAR.limReproy);
    e = con(e, 'reproyectar');
    expect(hallazgo(e, 'L09')?.sev).toBe('bloquea');
    const x = montar(RecuadroLimite, e, (c) => (e = conCambio(e, c)));
    [...x.querySelectorAll('button')].find((b) => b.textContent === esAR.limReproy)!.click();
    expect(hallazgo(e, 'L09')).toBeUndefined();
    expect(auditoriaDe(e).hallazgos.filter((y) => y.sev === 'bloquea')).toEqual([]);
    expect(e.limite.clase === 'cargado' && e.limite.medida?.haLote).toBeCloseTo(HA, 2);
  });

  it('si ya venía en grados no se lo lleva a metros: alcanza con pasar la prescripción', async () => {
    const enGrados: Anillo = [EN_GRADOS[0]![0]!, EN_GRADOS[0]![1]!, EN_GRADOS[1]![2]!, EN_GRADOS[1]![3]!, EN_GRADOS[0]![0]!];
    let e = await limiteEn(estado(await leer(EN_UTM20, UTM20S)), enGrados, WKT_WGS84);
    expect(texto(montar(RecuadroLimite, e))).not.toContain(esAR.limReproy);
    e = con(e, 'reproyectar');
    expect(hallazgo(e, 'L09')).toBeUndefined();
    expect(texto(montar(RecuadroLimite, e))).not.toContain(esAR.limReproy);
  });

  it('con varios polígonos en metros, cada uno dice su superficie', async () => {
    const l = await leerLimite(entradas(EN_UTM20, UTM20S, 'limite'), { crearDocumento: () => null as never });
    const e = estado(await leer(EN_GRADOS, WKT_WGS84), { limite: estadoDe(l, null, null) });
    const filas = [...montar(PreguntaL02, e).querySelectorAll('.l02 strong')].map((x) => x.textContent);
    expect(filas).toHaveLength(2);
    for (const f of filas) expect(f).toContain('25,74 ha');
  });

  it('su superficie se muestra bien aunque esté en metros', async () => {
    const e = await limiteEn(estado(await leer(EN_UTM20, UTM20S)), LOTE, UTM20S);
    expect(texto(montar(RecuadroLimite, e))).toContain('51,47 ha');
  });

  it('la sugerencia de qué lote es compara el mapa en grados', async () => {
    const lejos: Anillo = [[-65.8, -33.6], [-65.8, -33.59], [-65.79, -33.59], [-65.79, -33.6], [-65.8, -33.6]];
    const l = await leerLimite(entradas([EN_GRADOS[0]!, lejos], WKT_WGS84, 'limite'), {
      crearDocumento: (x) => new DOMParser().parseFromString(x, 'application/xml'),
    });
    const e = estado(await leer(EN_UTM20, UTM20S));
    expect([...(sugerenciaL02(l, mapaDeTrabajo(e)) ?? [])]).toEqual([1]);
  });
});

describe('qué empeora al reproyectar', () => {
  const empeora = (e: Estado) =>
    reglasQueEmpeoran(contextoDe(e)!, contextoDe(con(e, 'reproyectar'))!).map((x) => x.id);

  it('no culpa a la reparación de lo que ya estaba y no se podía revisar', async () => {
    // los dos polígonos son el mismo: se pisan, y eso no lo causa reproyectar
    const e = estado(await leer([EN_UTM20[0]!, EN_UTM20[0]!], UTM20S));
    expect(hallazgo(con(e, 'reproyectar'), 'G07')?.sev).toBe('bloquea');
    expect(empeora(e)).toEqual([]);
  });

  it('y sí avisa que el límite, que venía en los mismos metros, queda en otro sistema', async () => {
    const e = await limiteEn(estado(await leer(EN_UTM20, UTM20S)), EN_UTM20[0]!, UTM20S);
    expect(empeora(e)).toEqual(['L09']);
  });
});

describe('lo que no se puede convertir acá', () => {
  it('Campo Inchauspe en metros, sin parámetros: bloquea, y tampoco se saltea', async () => {
    const e = estado(await leer(EN_FAJA3, INCHAUSPE3));
    expect(hallazgo(e, 'G02')?.titulo).toBe('crsSinParamsT');
    expect(ofrece(e)).toEqual([]);
    expect(bloqueosQueFrenan(auditoriaDe(e).hallazgos, new Set(['G02']))).toHaveLength(1);
  });

  const SIN_CUENTA = `PROJCS["Algo_Raro",${GCS('WGS_1984', 'WGS_1984', ESF_WGS)},PROJECTION["Proyeccion_Que_No_Existe"],UNIT["Meter",1.0]]`;
  const COMPUESTO = `COMPD_CS["UTM con altura",${UTM20S},VERT_CS["Altura",UNIT["Meter",1.0]]]`;
  it.each([['una proyección desconocida', SIN_CUENTA], ['un sistema compuesto', COMPUESTO]])(
    '%s: bloquea, lo dice y no ofrece un botón que no funciona',
    async (_, prj) => {
      const e = estado(await leer(EN_UTM20, prj));
      const g = hallazgo(e, 'G02');
      expect(g?.sev).toBe('bloquea');
      expect(g?.titulo).toBe('crsNoConvT');
      expect(g?.resolverEn).toBe('archivo');
      expect(ofrece(e)).toEqual([]);
      expect(bloqueosQueFrenan(auditoriaDe(e).hallazgos, new Set(['G02']))).toHaveLength(1);
    },
  );

  it('un nombre parecido a WGS84 no es WGS84', async () => {
    const esfera = `PROJCS["WGS_1984_Web_Mercator",${GCS('WGS_1984_Major_Auxiliary_Sphere', 'WGS_1984_Major_Auxiliary_Sphere', '"WGS_1984_Major_Auxiliary_Sphere",6378137.0,0.0')},PROJECTION["Mercator"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",0.0],PARAMETER["Standard_Parallel_1",0.0],UNIT["Meter",1.0]]`;
    const e = estado(await leer(EN_UTM20, esfera));
    expect(hallazgo(e, 'G02')?.titulo).toBe('crsDatumDesconocidoT');
    expect(ofrece(e)).toEqual([]);
  });
});

describe('metros que dicen ser grados', () => {
  /* Lo reparado se midió sin saber el sistema: se vuelve al del archivo, ya con el
     sistema declarado, y no a un mapa reparado con la etiqueta cambiada (D-265). */
  it('declararlo después de una reparación vuelve al mapa del archivo', async () => {
    let e = con(estado(await leer(EN_GRADOS, null)), 'agrupar-multiparte');
    expect(hallazgo(e, 'G02')?.titulo).toBe('crsFaltaT');
    const x = montar(Archivo, e, (c) => (e = conCambio(e, c)));
    [...x.querySelectorAll('button')].find((b) => b.textContent === esAR.crsWgs)!.click();
    expect(hallazgo(e, 'G02')).toBeUndefined();
    expect(e.aplicadas).toEqual([]);
    expect(e.seCayeron).toBe(true);
  });

  it('si el .prj dice WGS84 y los números no pueden ser grados, bloquea', async () => {
    const e = estado(await leer(EN_UTM20, WKT_WGS84));
    const g = hallazgo(e, 'G03');
    expect(g?.sev).toBe('bloquea');
    expect(g?.titulo).toBe('noSonGradosT');
    expect(g?.resolverEn).toBe('archivo');
  });

  it('sin .prj, el bloqueo no se saltea si los números son metros, y en grados sí', async () => {
    const frena = async (a: Anillo[]) =>
      bloqueosQueFrenan(auditoriaDe(estado(await leer(a, null))).hallazgos, new Set(['G02'])).map((x) => x.id);
    expect(await frena(EN_UTM20)).toEqual(['G02']);
    expect(await frena(EN_GRADOS)).toEqual([]);
  });

  it('y también si WGS84 lo declaró la persona porque faltaba el .prj', async () => {
    let e = estado(await leer(EN_UTM20, null));
    const x = montar(Archivo, e, (c) => (e = conCambio(e, c)));
    [...x.querySelectorAll('button')].find((b) => b.textContent === esAR.crsWgs)!.click();
    expect(hallazgo(e, 'G02')).toBeUndefined();
    expect(hallazgo(e, 'G03')?.titulo).toBe('noSonGradosT');
  });
});

describe('lo que ya andaba sigue igual', () => {
  it('WGS84 en grados no tiene nada que decir', async () => {
    const a = auditoriaDe(estado(await leer(EN_GRADOS, WKT_WGS84)));
    expect(a.limpias).toEqual(expect.arrayContaining(['G02', 'G03']));
  });

  it('POSGAR en grados informa y pasa (D-150)', async () => {
    const e = estado(await leer(EN_GRADOS, GCS('POSGAR_2007', 'POSGAR_2007', ESF_WGS)));
    expect(hallazgo(e, 'G02')?.titulo).toBe('crsAlineadoT');
    expect(hallazgo(e, 'G02')?.sev).toBe('informa');
  });

  it('grados sobre el datum WGS84, aunque el sistema tenga otro nombre, es WGS84', () => {
    expect(leerPrj(GCS('sin_nombre', 'WGS_1984', ESF_WGS)).clase).toBe('wgs84');
    expect(leerPrj(GCS('sin_nombre', 'POSGAR_2007', ESF_WGS)).clase).toBe('geografico');
  });
});

/* El mismo defecto en la otra reparación que destraba G03: la regla miraba el
   archivo y no el mapa de trabajo, así que intercambiar los ejes no servía. */
it('intercambiar los ejes también destraba', async () => {
  const l = await leerEntradas(loteDeEjemplo({ cuantos: 10, ejesInvertidos: true }), { area: CONFIG.areaDeTrabajo });
  const e = estado(l);
  expect(hallazgo(e, 'G03')?.sev).toBe('bloquea');
  expect(hallazgo(con(e, 'intercambiar-ejes'), 'G03')).toBeUndefined();
});

describe('la unidad del sistema', () => {
  const dice = (prj: string, i: Idioma) => decir(describir(leerPrj(prj)), traductor(DIC[i]), i);
  it('es la del sistema proyectado y no la de los grados de adentro (P-84)', () => {
    expect(dice(UTM20S, 'es-AR')).toBe('WGS_1984_UTM_Zone_20S — proyectado, en metros');
    expect(dice(UTM20S, 'en')).toBe('WGS_1984_UTM_Zone_20S — projected, in metres');
    expect(dice(UTM20S, 'pt-BR')).toBe('WGS_1984_UTM_Zone_20S — projetado, em metros');
  });
  it('una que no conocemos sale como vino', () => {
    expect(dice('PROJCS["X",GEOGCS["Y",UNIT["Degree",0.017]],UNIT["Foot_US",0.3048]]', 'es-AR')).toBe('X — proyectado, en Foot_US');
  });
});

it('los textos nuevos están en los tres idiomas', () => {
  const claves = ['crsNoConvT', 'crsNoConvD', 'noSonGradosT', 'noSonGradosD', 'noEvalMetros', 'crs.metros'] as Clave[];
  for (const i of ['es-AR', 'en', 'pt-BR'] as const)
    for (const k of claves) expect((DIC[i] as Record<string, string>)[k], `${i} ${k}`).toBeTruthy();
});
