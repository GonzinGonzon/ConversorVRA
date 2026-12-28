/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Criterio de aceptación de M5 (docs/04):

   - **Ida y vuelta**: leer la salida con el mismo lector y comparar área y dosis.
   - **Reproducible**: misma entrada, mismo perfil y misma versión dan las mismas
     salidas y las mismas huellas.

   Lo segundo es lo que hace que el informe valga algo: si dos corridas dieran
   archivos distintos, la huella del informe no probaría nada. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLAVE_FIGURA } from '../src/report/etiquetas';
import { IDIOMAS } from '../src/i18n/index';
import { acortar, exportar, limpiarNombre } from '../src/io/exportar';
import { armarMapaDePrueba, opcionesSegunPerfil } from '../src/io/mapa-de-prueba';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { delProducto, mapaDe, medir } from '../src/engine/mapa';
import { aHectareas, areaDelAnillo } from '../src/io/geometria';
import { CONFIG } from '../src/config/app';
import { perfilPorId } from '../src/profiles/cargar';
import type { Mapa } from '../src/engine/mapa';
import type { Perfil } from '../src/profiles/esquema';
import { rect } from './fixtures/limites';
import { decirDato } from '../src/i18n/formato';

const AREA = CONFIG.areaDeTrabajo;

async function mapaDeEjemplo(cuantos = 40): Promise<Mapa> {
  const l = await leerEntradas(loteDeEjemplo({ cuantos }), { area: AREA });
  return mapaDe(l, [resumirColumna(l, 'dosis')]);
}

/** Vuelve a leer lo exportado con el mismo lector que usa la app. */
async function volverALeer(archivos: { ruta: string; datos: Uint8Array }[], base: string) {
  const entradas = archivos
    .filter((a) => a.ruta.includes(base) && !a.ruta.includes('_PRB'))
    .map((a) => ({ nombre: a.ruta.split('/').pop() as string, datos: a.datos }));
  return leerEntradas(entradas, { area: AREA });
}

const PERFIL_COMPLETO: Perfil = {
  id: 'prueba-salida',
  version: '0.1.0',
  marca: 'Prueba',
  modelos: ['Salida'],
  tipo: 'monitor',
  salida: { formatos: ['shapefile'], carpeta: 'AgGPS/Prescriptions', largoNombre: 8 },
  geometria: { crs: 4326 },
  atributos: { columnaDosis: 'RATE', unidad: 'L/ha' },
  ceroYFueraDeZona: {},
  fuentes: [{ tipo: 'prueba-propia', nombre: 'perfil inventado solo para las pruebas' }],
  verificacion: { estado: 'documentado' },
};

/* ==================== ida y vuelta ==================== */

describe('ida y vuelta: lo exportado se lee igual', () => {
  it('la superficie no cambia al escribir y volver a leer', async () => {
    const m = await mapaDeEjemplo();
    const antes = medir(m);
    const e = await exportar({
      mapa: m,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    expect(leido.hectareasTotales).toBeCloseTo(antes.hectareas, 6);
  });

  it('las dosis vuelven iguales, una por una', async () => {
    const m = await mapaDeEjemplo();
    const e = await exportar({
      mapa: m,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    const r = resumirColumna(leido, 'dosis');
    expect(r.valores).toEqual(m.dosis.map((d) => d[0]));
  });

  it('la cantidad de polígonos y de vértices no cambia', async () => {
    const m = await mapaDeEjemplo();
    const e = await exportar({
      mapa: m,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    const vuelto = mapaDe(leido, [resumirColumna(leido, 'dosis')]);
    const a = medir(m);
    const b = medir(vuelto);
    expect(b.objetos).toBe(a.objetos);
    expect(b.vertices).toBe(a.vertices);
    expect(delProducto(b).producto).toBeCloseTo(delProducto(a).producto, 4);
  });

  it('el CRS vuelve como WGS84', async () => {
    const m = await mapaDeEjemplo(5);
    const e = await exportar({
      mapa: m,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    expect(leido.esWgs84).toBe(true);
  });

  it('lo exportado no tiene geometrías inválidas', async () => {
    const m = await mapaDeEjemplo();
    const e = await exportar({
      mapa: m,
      perfil: null,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    expect(leido.problemas).toEqual([]);
    expect(leido.avisos).toEqual([]);
  });
});

/* ==================== reproducibilidad ==================== */

describe('misma entrada, mismas salidas y mismas huellas', () => {
  it('dos exportaciones seguidas dan las mismas huellas', async () => {
    const m = await mapaDeEjemplo();
    const op = {
      mapa: m,
      perfil: PERFIL_COMPLETO,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote_ejemplo',
      columnas: ['dosis'],
    };
    const a = await exportar(op);
    const b = await exportar(op);
    expect(a.archivos.map((x) => x.huella)).toEqual(b.archivos.map((x) => x.huella));
    expect(a.archivos.map((x) => x.ruta)).toEqual(b.archivos.map((x) => x.ruta));
  });

  it('el mapa de prueba también es reproducible', async () => {
    const m = await mapaDeEjemplo(10);
    /* El mapa de prueba ya no sale solo (D-208): esta prueba es del escritor, asi
       que lo pide. */
    const op = { mapa: m, perfil: null, fecha: new Date('2026-12-06T12:00:00'), nombreOriginal: 'x', columnas: ['dosis'], conMapaDePrueba: true };
    const a = await exportar(op);
    const b = await exportar(op);
    const dePrueba = (e: typeof a) => e.archivos.filter((x) => x.ruta.includes('_PRB'));
    expect(dePrueba(a).map((x) => x.huella)).toEqual(dePrueba(b).map((x) => x.huella));
    expect(dePrueba(a).length).toBeGreaterThan(0);
  });

  it('una dosis distinta cambia la huella', async () => {
    const m = await mapaDeEjemplo(5);
    const otro: Mapa = {
      registros: m.registros,
      dosis: m.dosis.map((d) => [(d[0] ?? 0) + 1]),
    };
    const a = await exportar({ mapa: m, perfil: null, fecha: new Date('2026-12-06T12:00:00'), nombreOriginal: 'x', columnas: ['dosis'], conMapaDePrueba: false });
    const b = await exportar({ mapa: otro, perfil: null, fecha: new Date('2026-12-06T12:00:00'), nombreOriginal: 'x', columnas: ['dosis'], conMapaDePrueba: false });
    const dbf = (e: typeof a) => e.archivos.find((x) => x.ruta.endsWith('.dbf'))?.huella;
    expect(dbf(a)).not.toBe(dbf(b));
  });
});

/* ==================== lo que pide cada perfil ==================== */

describe('la salida sigue lo que declara el perfil', () => {
  it('pone los archivos en la carpeta del perfil', async () => {
    const m = await mapaDeEjemplo(5);
    const e = await exportar({
      mapa: m,
      perfil: PERFIL_COMPLETO,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    expect(e.carpeta).toBe('AgGPS/Prescriptions');
    for (const a of e.archivos) expect(a.ruta.startsWith('AgGPS/Prescriptions/')).toBe(true);
  });

  it('sin carpeta declarada, deja los archivos en la raíz y lo dice', async () => {
    const m = await mapaDeEjemplo(5);
    const e = await exportar({
      mapa: m,
      perfil: perfilPorId('cuffia-ag9500'),
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    expect(e.carpeta).toBeNull();
    expect(e.ajustes.map(decirDato).join(' ')).toMatch(/no declara en qué carpeta/);
  });

  it('renombra la columna de dosis a la que espera el equipo', async () => {
    const m = await mapaDeEjemplo(5);
    const e = await exportar({
      mapa: m,
      perfil: PERFIL_COMPLETO,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    expect(leido.dbf.campos.map((c) => c.nombre)).toContain('RATE');
    expect(e.ajustes.map(decirDato).join(' ')).toMatch(/RATE/);
  });

  it('acorta el nombre al largo que acepta el equipo', async () => {
    const m = await mapaDeEjemplo(5);
    const e = await exportar({
      mapa: m,
      perfil: PERFIL_COMPLETO,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'un_nombre_larguisimo_de_lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    expect(e.base.length).toBeLessThanOrEqual(8);
    expect(e.ajustes.map(decirDato).join(' ')).toMatch(/se acortó/);
  });

  it('aplica el factor de escala del perfil a las dosis', async () => {
    const m = await mapaDeEjemplo(5);
    const conFactor: Perfil = {
      ...PERFIL_COMPLETO,
      atributos: { ...PERFIL_COMPLETO.atributos, factorEscala: 10 },
    };
    const e = await exportar({
      mapa: m,
      perfil: conFactor,
      fecha: new Date('2026-12-06T12:00:00'),
    nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    const leido = await volverALeer(e.archivos, e.base);
    const r = resumirColumna(leido, 'RATE');
    const crudas = [...new Set(m.dosis.map((d) => d[0] ?? 0))].sort((a, b) => a - b);
    expect(r.distintos).toEqual(crudas.map((d) => d * 10));
    expect(e.ajustes.map(decirDato).join(' ')).toMatch(/multiplicaron por 10/);
  });
});

describe('nombres de archivo', () => {
  it('saca acentos, espacios y símbolos', () => {
    expect(limpiarNombre('Lote Ñandú #3 (2026)')).toBe('Lote_Nandu_3_2026');
  });

  it('nunca devuelve un nombre vacío', () => {
    expect(limpiarNombre('@@@')).toBe('prescripcion');
  });

  it('acorta sin cortar al medio de una palabra cuando se puede', () => {
    expect(acortar('lote_norte_grande', 12)).toBe('lote_norte');
    expect(acortar('lote', 12)).toBe('lote');
  });

  it('si la primera palabra ya es muy larga, corta igual', () => {
    expect(acortar('unapalabramuylarga', 8)).toHaveLength(8);
  });
});

/* ==================== el mapa de prueba ==================== */

describe('el mapa de prueba responde las cinco preguntas de docs/01 §8', () => {
  const op = opcionesSegunPerfil(null, { lon: -65.9, lat: -33.6 }, [6, 9, 12]);

  it('trae dosis cero, media y alta', () => {
    const { poligonos } = armarMapaDePrueba(op);
    const dosis = poligonos.map((p) => p.atributos['dosis']);
    expect(dosis).toContain(0);
    expect(new Set(dosis).size).toBeGreaterThanOrEqual(3);
  });

  it('trae un objeto multiparte: uno solo con dos partes', () => {
    const { poligonos } = armarMapaDePrueba(op);
    const multi = poligonos.filter((p) => p.anillos.length === 2);
    expect(multi.length).toBeGreaterThanOrEqual(1);
  });

  it('trae un polígono con un hueco, para ver qué hace sin dato', () => {
    const { poligonos } = armarMapaDePrueba(op);
    // el hueco va al revés que el exterior
    const conHueco = poligonos.find(
      (p) => p.anillos.length === 2 && areaDelAnillo(p.anillos[0]!) * areaDelAnillo(p.anillos[1]!) < 0,
    );
    expect(conHueco).toBeDefined();
  });

  /* Las figuras son los datos de la hoja imprimible: cada una tiene que poder
     ubicarse en la grilla y tener su texto en los tres idiomas. */
  it('cada figura tiene lugar en la grilla y texto en los tres idiomas', () => {
    const { figuras } = armarMapaDePrueba(op);
    expect(figuras).toHaveLength(5);
    expect(CLAVE_FIGURA).toHaveLength(5);
    const lugares = new Set(figuras.map((f) => `${f.fila},${f.columna}`));
    expect(lugares.size, 'dos figuras en el mismo lugar').toBe(5);
    for (const idioma of IDIOMAS) {
      const d = JSON.parse(
        readFileSync(new URL(`../i18n/${idioma}.json`, import.meta.url), 'utf8'),
      ) as Record<string, string>;
      for (const clave of CLAVE_FIGURA) expect(d[clave], `${clave} en ${idioma}`).toBeTruthy();
    }
  });

  it('es chico: entra en el límite de polígonos de cualquier equipo', () => {
    const { poligonos } = armarMapaDePrueba(op);
    expect(poligonos.length).toBeLessThanOrEqual(10);
    const ha = poligonos.reduce((a, p) => a + aHectareas(Math.abs(areaDelAnillo(p.anillos[0]!))), 0);
    expect(ha).toBeLessThan(10);
  });

  it('usa dosis del propio mapa, para que el número se reconozca', () => {
    const conDosisReales = opcionesSegunPerfil(null, { lon: -65.9, lat: -33.6 }, [6, 9, 12]);
    expect(conDosisReales.dosisMedia).toBe(6);
    expect(conDosisReales.dosisAlta).toBe(12);
  });

  it('usa el nombre de columna que espera el equipo', () => {
    const conPerfil = opcionesSegunPerfil(PERFIL_COMPLETO, { lon: -65.9, lat: -33.6 }, [9]);
    expect(conPerfil.columna).toBe('RATE');
    const { campos } = armarMapaDePrueba(conPerfil);
    expect(campos.map((c) => c.nombre)).toContain('RATE');
  });

  it('se lee con el mismo lector', async () => {
    const m = await mapaDeEjemplo(5);
    const e = await exportar({ mapa: m, perfil: null, fecha: new Date('2026-12-06T12:00:00'), nombreOriginal: 'lote', columnas: ['dosis'], conMapaDePrueba: true });
    const prueba = e.archivos.filter((a) => a.ruta.includes('_PRB'));
    const leido = await leerEntradas(
      prueba.map((a) => ({ nombre: a.ruta.split('/').pop() as string, datos: a.datos })),
      { area: AREA },
    );
    expect(leido.shp.registros).toHaveLength(5);
    expect(leido.problemas).toEqual([]);
  });
});

/* ==================== el aviso de UTF-8 ==================== */

/* El .dbf de la prescripción son números, así que el texto de una exportación
   entra casi siempre por el límite: el nombre del lote lo escribe una persona.
   Si ese nombre tiene un carácter que no entra en latin1, el archivo sale en UTF-8
   —antes salía roto y en silencio— y hay que decirlo, porque un monitor que no
   lea el .cpg va a mostrar los acentos mal (P-71, D-190). */
describe('el aviso cuando el .dbf sale en UTF-8', () => {
  const limiteLlamado = (nombre: string) => ({
    lotes: [{ n: 1, exterior: rect(0, 0, 0.002, 0.002), huecos: [], nombre }],
    exclusiones: [],
  });

  const exportarConLote = async (nombre: string) =>
    exportar({
      mapa: await mapaDeEjemplo(5),
      perfil: PERFIL_COMPLETO,
      fecha: new Date('2026-12-09T12:00:00'),
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
      limite: limiteLlamado(nombre),
    });

  it('no dice nada cuando el nombre entra en latin1', async () => {
    const e = await exportarConLote('Cañada Niña');
    expect(e.ajustes.map(decirDato).join(' ')).not.toMatch(/UTF-8/);
  });

  it('avisa en los ajustes cuando el nombre del lote no entra en latin1', async () => {
    const e = await exportarConLote('Māori');
    const dicho = e.ajustes.map(decirDato).join(' ');
    expect(dicho).toMatch(/no entran en latin1/);
    expect(dicho).toMatch(/UTF-8/);
    /* Dice cuál de los dos archivos, porque cada uno tiene su propio .cpg. */
    expect(dicho).toMatch(/del límite/);
    expect(dicho).not.toMatch(/de la prescripción/);
  });
});

/* ==================== el limite no va con la receta ==================== */

describe('el limite y el mapa de prueba no entran a la carpeta de la receta', () => {
  /* **Por que** (D-208). Todo caia en la carpeta de la prescripcion: la receta, el
     limite del lote y cinco poligonos de juguete del mapa de prueba. El monitor lee
     esa carpeta esperando recetas, asi que cualquiera de los otros dos se puede
     aplicar creyendo que es la prescripcion. `carpetaLimite` ya estaba en el esquema
     y en los perfiles DJI, pero ningun codigo la leia. */
  const unLimite = {
    lotes: [
      { n: 1, nombre: 'Lote 1', exterior: [[-65.9, -33.6], [-65.8, -33.6], [-65.8, -33.5], [-65.9, -33.6]], huecos: [] },
    ],
    exclusiones: [],
  } as unknown as NonNullable<Parameters<typeof exportar>[0]['limite']>;

  it('el limite va a la carpeta que declara el perfil, no a la de la receta', async () => {
    const m = await mapaDeEjemplo(5);
    /* largoNombre 8 acorta y se come el sufijo `_limite`; acá importa la carpeta. */
    const perfil = {
      ...PERFIL_COMPLETO,
      salida: { ...PERFIL_COMPLETO.salida, carpeta: 'DJI/Rx', carpetaLimite: 'DJI/ShapeFile', largoNombre: 60 },
    };
    const e = await exportar({
      mapa: m, perfil, fecha: new Date('2026-12-06T12:00:00'),
      nombreOriginal: 'lote', columnas: ['dosis'], limite: unLimite,
    });
    const limite = e.archivos.filter((a) => a.ruta.includes('_limite'));
    expect(limite.length).toBeGreaterThan(0);
    for (const a of limite) expect(a.ruta.startsWith('DJI/ShapeFile/')).toBe(true);
    for (const a of e.archivos.filter((x) => !x.ruta.includes('_limite'))) {
      expect(a.ruta.startsWith('DJI/Rx/')).toBe(true);
    }
  });

  it('sin carpetaLimite el limite queda en la raiz y no con la receta', async () => {
    const m = await mapaDeEjemplo(5);
    const perfil = { ...PERFIL_COMPLETO, salida: { ...PERFIL_COMPLETO.salida, largoNombre: 60 } };
    const e = await exportar({
      mapa: m, perfil, fecha: new Date('2026-12-06T12:00:00'),
      nombreOriginal: 'lote', columnas: ['dosis'], limite: unLimite,
    });
    /* Inventarle una carpeta a un equipo del que no tenemos fuente seria peor:
       la raiz no es parte de la estructura que el monitor lee (regla 6). */
    for (const a of e.archivos.filter((x) => x.ruta.includes('_limite'))) {
      expect(a.ruta).not.toContain('/');
    }
    expect(e.ajustes.map(decirDato).join(' ')).toContain('en la raíz');
  });

  it('el mapa de prueba no sale salvo que lo pidan, y nunca con la receta', async () => {
    const m = await mapaDeEjemplo(5);
    const perfil = { ...PERFIL_COMPLETO, salida: { ...PERFIL_COMPLETO.salida, largoNombre: 60 } };
    const base = { mapa: m, perfil, fecha: new Date('2026-12-06T12:00:00'), nombreOriginal: 'lote', columnas: ['dosis'] };
    const sin = await exportar(base);
    expect(sin.archivos.some((a) => a.ruta.includes('_PRB'))).toBe(false);
    const con = await exportar({ ...base, conMapaDePrueba: true });
    const prueba = con.archivos.filter((a) => a.ruta.includes('_PRB'));
    expect(prueba.length).toBeGreaterThan(0);
    for (const a of prueba) expect(a.ruta).not.toContain('/');
  });
});
