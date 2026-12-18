/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El perfil de un equipo armado desde un archivo que ya anduvo (M9, bloque 3).

   Lo que se prueba acá, más que nada, es lo que NO entra. Que un archivo de 312
   polígonos haya andado dice que el equipo aceptó 312; no dice cuál es el máximo.
   Escribir 312 en `geometria.limite` convertiría un dato que no tenemos en una regla
   que bloquea, y eso es justo lo que la regla 6 del proyecto no deja hacer. */

import { describe, expect, it } from 'vitest';
import {
  DECLARADOS_VACIOS,
  idDesdeDatos,
  nombreDelArchivoDePerfil,
  notaDeLaFuente,
  observarArchivo,
  perfilComoJson,
  perfilDesdeArchivo,
  queFaltaDeclarar,
  type DatosDeclarados,
} from '../src/profiles/desde-archivo';
import { datosQueFaltan, validarPerfil, type Perfil } from '../src/profiles/esquema';
import { epsgDe, leerPrj } from '../src/io/prj';
import { perfilDe } from '../src/app/auditoria';
import { ESTADO_INICIAL } from '../src/app/flujo';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import { leerEntradas, type Lectura } from '../src/io/leer';
import { CONFIG } from '../src/config/app';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';

const AREA = CONFIG.areaDeTrabajo;
const HOY = '2026-12-02';

const CAMPOS: Campo[] = [
  { nombre: 'ID', tipo: 'N', largo: 6, decimales: 0 },
  { nombre: 'Densidad', tipo: 'N', largo: 11, decimales: 2 },
];

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

/** Un anillo en sentido contrario: así se escribe un hueco en un shapefile. */
const hueco = (x: number, y: number, lado: number): Anillo => [...cuadrado(x, y, lado)].reverse() as Anillo;

type Parte = { anillos: Anillo[]; dosis: number };

async function archivo(partes: readonly Parte[], prj: string | null = WKT_WGS84): Promise<Lectura> {
  const e = escribirShapefile(
    partes.map((p, i) => ({ anillos: p.anillos, atributos: { ID: i + 1, Densidad: p.dosis } })),
    CAMPOS,
    { prj },
  );
  const entradas = [
    { nombre: 'siembra_lote7.shp', datos: e.shp },
    { nombre: 'siembra_lote7.shx', datos: e.shx },
    { nombre: 'siembra_lote7.dbf', datos: e.dbf },
  ];
  if (e.prj) entradas.push({ nombre: 'siembra_lote7.prj', datos: e.prj });
  return leerEntradas(entradas, { area: AREA });
}

const SIMPLE: Parte[] = [
  { anillos: [cuadrado(-66, -33.5, 0.01)], dosis: 15.6 },
  { anillos: [cuadrado(-65.97, -33.5, 0.01)], dosis: 18.2 },
];

const DECLARADO: DatosDeclarados = {
  ...DECLARADOS_VACIOS,
  marca: 'Abelardo Cuffia',
  modelos: 'AG9500',
  tipo: 'monitor',
};

/* ==================== lo que se lee del archivo ==================== */

describe('lo que muestra un archivo que ya anduvo', () => {
  it('cuenta objetos, partes y vértices, y dice con qué columna anduvo', async () => {
    const o = observarArchivo(await archivo(SIMPLE), 'Densidad');
    expect(o.objetos).toBe(2);
    expect(o.partes).toBe(2);
    expect(o.vertices).toBe(10);
    expect(o.columnaDosis).toBe('Densidad');
    expect(o.nombre).toBe('siembra_lote7');
  });

  it('distingue multiparte de huecos por contención, no por el orden de los anillos', async () => {
    const conMultiparte = await archivo([
      { anillos: [cuadrado(-66, -33.5, 0.01), cuadrado(-65.9, -33.5, 0.01)], dosis: 15.6 },
    ]);
    const conHueco = await archivo([
      { anillos: [cuadrado(-66, -33.5, 0.05), hueco(-65.98, -33.48, 0.01)], dosis: 15.6 },
    ]);

    const a = observarArchivo(conMultiparte, 'Densidad');
    expect(a.traeMultiparte).toBe(true);
    expect(a.traeHuecos).toBe(false);

    const b = observarArchivo(conHueco, 'Densidad');
    expect(b.traeMultiparte).toBe(false);
    expect(b.traeHuecos).toBe(true);
  });

  it('ve las dosis en cero, que es lo que prueba que el equipo las acepta', async () => {
    const con = await archivo([...SIMPLE, { anillos: [cuadrado(-65.94, -33.5, 0.01)], dosis: 0 }]);
    expect(observarArchivo(con, 'Densidad').traeCero).toBe(true);
    expect(observarArchivo(await archivo(SIMPLE), 'Densidad').traeCero).toBe(false);
  });

  it('el EPSG sale del .prj y no de las coordenadas (regla 5)', async () => {
    expect(observarArchivo(await archivo(SIMPLE), 'Densidad').epsg).toBe(4326);
    // sin .prj no hay código, y no se deduce de que los números parezcan grados
    expect(observarArchivo(await archivo(SIMPLE, null), 'Densidad').epsg).toBe(null);
  });

  it('epsgDe lee el AUTHORITY final y nada más', () => {
    expect(epsgDe(leerPrj(WKT_WGS84))).toBe(4326);
    expect(epsgDe(leerPrj(''))).toBe(null);
    expect(
      epsgDe(
        leerPrj('PROJCS["POSGAR 94 / Argentina 3",GEOGCS["POSGAR 94",DATUM["D_POSGAR_1994"]],AUTHORITY["EPSG","22183"]]'),
      ),
    ).toBe(22183);
    // un AUTHORITY que no es EPSG no se traduce a EPSG
    expect(epsgDe(leerPrj('PROJCS["lo que sea",AUTHORITY["ESRI","102033"]]'))).toBe(null);
  });
});

/* ==================== lo que NO entra en el perfil ==================== */

describe('las observaciones no se convierten en límites', () => {
  it('312 polígonos que anduvieron no son un límite de 312', async () => {
    const muchos: Parte[] = Array.from({ length: 312 }, (_, i) => ({
      anillos: [cuadrado(-66 + (i % 20) * 0.02, -33.5 + Math.floor(i / 20) * 0.02, 0.01)],
      dosis: 15.6,
    }));
    const o = observarArchivo(await archivo(muchos), 'Densidad');
    const p = perfilDesdeArchivo(o, DECLARADO, HOY);

    expect(o.objetos).toBe(312);
    expect(p.geometria.limite).toBeUndefined();
    // el conteo queda donde pertenece: en la nota de la fuente
    expect(p.fuentes[0]?.nota).toContain('312 objetos');
  });

  it('el largo del nombre y el rango de dosis tampoco entran', async () => {
    const p = perfilDesdeArchivo(observarArchivo(await archivo(SIMPLE), 'Densidad'), DECLARADO, HOY);
    expect(p.salida.largoNombre).toBeUndefined();
    expect(p.atributos.minimo).toBeUndefined();
    expect(p.atributos.maximo).toBeUndefined();
  });

  it('los booleanos solo se escriben cuando el archivo los prueba, nunca en false', async () => {
    const sinNada = perfilDesdeArchivo(
      observarArchivo(await archivo(SIMPLE), 'Densidad'),
      DECLARADO,
      HOY,
    );
    /* Que el archivo no traiga multiparte ni ceros no enseña que el equipo no los
       acepte: no enseña nada, así que el campo queda vacío y la regla va a decir
       que no se pudo verificar. */
    expect(sinNada.geometria.multiparte).toBeUndefined();
    expect(sinNada.ceroYFueraDeZona.aceptaCero).toBeUndefined();

    const conTodo = perfilDesdeArchivo(
      observarArchivo(
        await archivo([
          { anillos: [cuadrado(-66, -33.5, 0.01), cuadrado(-65.9, -33.5, 0.01)], dosis: 0 },
        ]),
        'Densidad',
      ),
      DECLARADO,
      HOY,
    );
    expect(conTodo.geometria.multiparte).toBe(true);
    expect(conTodo.ceroYFueraDeZona.aceptaCero).toBe(true);
  });

  it('y lo que no entró queda listado como dato que falta, no como dato en blanco', async () => {
    const p = perfilDesdeArchivo(observarArchivo(await archivo(SIMPLE), 'Densidad'), DECLARADO, HOY);
    const faltan = datosQueFaltan(p);
    expect(faltan).toContain('geometria.limite');
    expect(faltan).toContain('salida.largoNombre');
    expect(faltan).toContain('atributos.rango');
    expect(faltan).toContain('atributos.unidad');
    // lo que sí se observó no aparece como faltante
    expect(faltan).not.toContain('geometria.crs');
    expect(faltan).not.toContain('atributos.columnaDosis');
  });
});

/* ==================== el perfil que sale ==================== */

describe('el perfil armado desde el archivo', () => {
  it('cumple el esquema y arranca documentado, nunca verificado', async () => {
    const p = perfilDesdeArchivo(observarArchivo(await archivo(SIMPLE), 'Densidad'), DECLARADO, HOY);
    expect(validarPerfil(p)).toEqual([]);
    expect(p.verificacion.estado).toBe('documentado');
    expect(p.verificacion.evidencia).toBeUndefined();
    expect(p.verificacion.pruebas).toBeUndefined();
  });

  it('declara de dónde salió, con el tipo de fuente de más confianza del esquema', async () => {
    const o = observarArchivo(await archivo(SIMPLE), 'Densidad');
    const p = perfilDesdeArchivo(o, DECLARADO, HOY);
    expect(p.fuentes[0]?.tipo).toBe('archivo-ejecutado');
    expect(p.fuentes[0]?.nombre).toContain('siembra_lote7');
    expect(p.fuentes[0]?.fecha).toBe(HOY);
    expect(notaDeLaFuente(o)).toContain('columna «Densidad»');
  });

  it('lo que declara la persona entra solo si lo declara', async () => {
    const o = observarArchivo(await archivo(SIMPLE), 'Densidad');
    const pelado = perfilDesdeArchivo(o, DECLARADO, HOY);
    expect(pelado.atributos.unidad).toBeUndefined();
    expect(pelado.salida.carpeta).toBeUndefined();
    expect(pelado.fuentes).toHaveLength(1);

    const completo = perfilDesdeArchivo(
      o,
      { ...DECLARADO, unidad: 'sem/m', carpeta: 'AGRO/RX', firmware: '4.2', nota: 'lote de maíz' },
      HOY,
    );
    expect(completo.atributos.unidad).toBe('sem/m');
    expect(completo.salida.carpeta).toBe('AGRO/RX');
    expect(completo.firmwareProbado).toBe('4.2');
    // lo que la persona agrega va como fuente aparte, con su tipo real
    expect(completo.fuentes).toHaveLength(2);
    expect(completo.fuentes[1]?.tipo).toBe('prueba-propia');
  });

  it('el id lleva el prefijo propio y no puede tapar a uno del repositorio', () => {
    expect(idDesdeDatos(DECLARADO)).toBe('propio-abelardo-cuffia-ag9500');
    expect(idDesdeDatos({ ...DECLARADO, marca: 'Müller', modelos: 'Touch 800' })).toBe(
      'propio-muller-touch-800',
    );
    // el id tiene que pasar el validador del esquema
    expect(/^[a-z0-9-]+$/.test(idDesdeDatos(DECLARADO))).toBe(true);
  });

  it('sin marca ni modelo no se arma nada', () => {
    expect(queFaltaDeclarar(DECLARADOS_VACIOS)).toEqual(['marca', 'modelos']);
    expect(queFaltaDeclarar(DECLARADO)).toEqual([]);
  });

  it('se baja y se vuelve a cargar sin perder nada', async () => {
    const p = perfilDesdeArchivo(observarArchivo(await archivo(SIMPLE), 'Densidad'), DECLARADO, HOY);
    const vuelta = JSON.parse(perfilComoJson(p)) as Perfil;
    expect(vuelta).toEqual(p);
    expect(validarPerfil(vuelta)).toEqual([]);
    expect(nombreDelArchivoDePerfil(p)).toBe('propio-abelardo-cuffia-ag9500-0.1.0.json');
  });

  it('el flujo lo encuentra como cualquier otro equipo', async () => {
    const p = perfilDesdeArchivo(observarArchivo(await archivo(SIMPLE), 'Densidad'), DECLARADO, HOY);
    expect(perfilDe({ ...ESTADO_INICIAL, perfilPropio: p, equipo: p.id })).toBe(p);
    // con otro equipo elegido, el propio no se cuela
    expect(perfilDe({ ...ESTADO_INICIAL, perfilPropio: p, equipo: 'cuffia-ag9500' })?.id).toBe(
      'cuffia-ag9500',
    );
  });
});
