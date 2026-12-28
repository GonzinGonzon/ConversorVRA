/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Cómo se llama el archivo que sale (D-163).

   El esquema lo definió Gon: `Lote-aammdd-monitor`, y sin lote `aammdd-monitor`.
   Sirve para dos cosas a la vez: que en la pantalla del monitor se vea de qué lote
   y de qué día es el archivo, y que dos equipos no escriban la misma ruta cuando
   la misma prescripción se exporta para los dos (D-157).

   Lo que más se prueba acá es el acortado: con un equipo que limita el largo del
   nombre, cortar por el final se come el equipo y la fecha, que es justo lo que
   distingue un archivo del otro. */

import { describe, expect, it } from 'vitest';
import {
  acortarElLote,
  etiquetaDelEquipo,
  exportar,
  fechaCorta,
  nombreDeSalida,
} from '../src/io/exportar';
import { leerLimite } from '../src/io/limite/leer-limite';
import { PERFILES } from '../src/profiles/cargar';
import { escribirShapefile, WKT_WGS84 } from '../src/io/escribir';
import type { Perfil } from '../src/profiles/esquema';
import type { Campo } from '../src/io/dbf';
import type { Anillo } from '../src/io/shp';
import type { Mapa } from '../src/engine/mapa';
import { decirDato } from '../src/i18n/formato';

const EL_DIA = new Date('2026-12-06T12:00:00');

const perfil = (salida: Perfil['salida'], marca = 'Abelardo Cuffia'): Perfil => ({
  id: 'prueba',
  version: '0.1.0',
  marca,
  modelos: ['AG9500'],
  tipo: 'monitor',
  salida,
  geometria: {},
  atributos: {},
  ceroYFueraDeZona: {},
  fuentes: [{ tipo: 'prueba-propia', nombre: 'prueba' }],
  verificacion: { estado: 'documentado' },
});

const cuadrado = (x: number, y: number, lado: number): Anillo => [
  [x, y],
  [x, y + lado],
  [x + lado, y + lado],
  [x + lado, y],
  [x, y],
];

/* ==================== las partes ==================== */

describe('las partes del nombre', () => {
  it('la fecha va como aammdd y es la local, no la UTC', () => {
    expect(fechaCorta(EL_DIA)).toBe('261206');
    /* De este lado del mundo, un mediodía local y el UTC pueden ser días
       distintos: el que vale es el día en que la persona está exportando. */
    expect(fechaCorta(new Date(2026, 0, 1, 23, 30))).toBe('260101');
  });

  it('el equipo sale de la etiqueta del perfil', () => {
    expect(etiquetaDelEquipo(perfil({ etiqueta: 'AG9500' }))).toBe('AG9500');
  });

  it('sin etiqueta se usa la marca, y se avisa', () => {
    const armado = nombreDeSalida({
      lote: null,
      fecha: EL_DIA,
      perfil: perfil({}),
      respaldo: 'x',
    });
    expect(armado.partes.equipo).toBe('Abelardo_Cuffia');
    expect(armado.ajustes.map(decirDato).join(' ')).toContain('Abelardo_Cuffia');
  });

  it('sin equipo elegido no hay etiqueta', () => {
    expect(etiquetaDelEquipo(null)).toBe('');
  });
});

/* ==================== el nombre armado ==================== */

describe('el nombre de salida', () => {
  const armar = (lote: string | null, p: Perfil | null = perfil({ etiqueta: 'AG9500' })) =>
    nombreDeSalida({ lote, fecha: EL_DIA, perfil: p, respaldo: 'prescripcion_vieja' }).nombre;

  it('con lote: Lote-aammdd-monitor', () => {
    expect(armar('La Esperanza 4')).toBe('La_Esperanza_4-261206-AG9500');
  });

  it('sin lote: aammdd-monitor', () => {
    expect(armar(null)).toBe('261206-AG9500');
  });

  it('sin lote y sin equipo, vale más el nombre que trajo la persona', () => {
    /* Quedaría solo la fecha, que no dice de qué lote es ni para qué equipo. */
    expect(armar(null, null)).toBe('prescripcion_vieja');
  });

  it('con lote y sin equipo, el lote y la fecha alcanzan', () => {
    expect(armar('La Esperanza 4', null)).toBe('La_Esperanza_4-261206');
  });

  it('los caracteres que no sirven en un nombre de archivo se limpian', () => {
    expect(armar('Lote 3/4 «el bajo»')).toBe('Lote_3_4_el_bajo-261206-AG9500');
  });
});

/* ==================== el acortado ==================== */

describe('cuando el equipo limita el largo del nombre', () => {
  it('se acorta el lote y quedan enteros la fecha y el equipo', () => {
    const armado = nombreDeSalida({
      lote: 'La Esperanza del Norte lote cuatro',
      fecha: EL_DIA,
      perfil: perfil({ etiqueta: 'AG9500' }),
      respaldo: 'x',
    });
    const corto = acortarElLote(armado, 24);
    expect(corto.length).toBeLessThanOrEqual(24);
    /* Lo que distingue un archivo de otro es el final: si se cortara por ahí,
       dos equipos volverían a escribir la misma ruta. */
    expect(corto.endsWith('-261206-AG9500')).toBe(true);
  });

  it('si ni el sufijo entra, se corta todo y no se finge que entró', () => {
    const armado = nombreDeSalida({
      lote: 'La Esperanza',
      fecha: EL_DIA,
      perfil: perfil({ etiqueta: 'AG9500' }),
      respaldo: 'x',
    });
    const corto = acortarElLote(armado, 8);
    expect(corto.length).toBeLessThanOrEqual(8);
  });
});

/* ==================== de punta a punta ==================== */

describe('el archivo que se escribe', () => {
  const CAMPOS: Campo[] = [{ nombre: 'dosis', tipo: 'N', largo: 11, decimales: 2 }];

  const mapa: Mapa = {
    registros: [{ numero: 1, tipo: 5, anillos: [cuadrado(-66, -33.5, 0.01)] }],
    dosis: [[10]],
  };

  it('se llama como dice el esquema, no como el archivo de entrada', async () => {
    const e = await exportar({
      mapa,
      perfil: perfil({ etiqueta: 'AG9500' }),
      fecha: EL_DIA,
      nombreDelLote: 'La Esperanza 4',
      nombreOriginal: 'export_qgis_final_v3',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    });
    expect(e.base).toBe('La_Esperanza_4-261206-AG9500');
    expect(e.archivos.some((a) => a.ruta.endsWith('La_Esperanza_4-261206-AG9500.shp'))).toBe(true);
  });

  it('dos equipos distintos no escriben la misma ruta', async () => {
    const comun = {
      mapa,
      fecha: EL_DIA,
      nombreDelLote: 'La Esperanza 4',
      nombreOriginal: 'lote',
      columnas: ['dosis'],
      conMapaDePrueba: false,
    };
    const uno = await exportar({ ...comun, perfil: perfil({ etiqueta: 'AG9500' }) });
    const otro = await exportar({ ...comun, perfil: perfil({ etiqueta: 'TMX' }, 'Trimble') });
    expect(uno.base).not.toBe(otro.base);
  });

  it('el límite se lee con su nombre de archivo, que es el respaldo del lote', async () => {
    const shp = escribirShapefile(
      [{ anillos: [cuadrado(-66, -33.5, 0.02)], atributos: { dosis: 1 } }],
      CAMPOS,
      { prj: WKT_WGS84 },
    );
    const leido = await leerLimite(
      [
        { nombre: 'La Esperanza 4.shp', datos: shp.shp },
        { nombre: 'La Esperanza 4.prj', datos: shp.prj as Uint8Array },
      ],
      /* El lector de KML pide cómo crear un documento XML; un shapefile no lo usa,
         pero el tipo lo pide igual. */
      { crearDocumento: () => new Document() },
    );
    expect(leido.nombre).toBe('La Esperanza 4');
  });
});

/* ==================== las etiquetas que traen los perfiles ==================== */

describe('los perfiles del repositorio declaran su etiqueta', () => {
  it('todos la traen, así que ninguno cae en la marca', () => {
    for (const p of PERFILES) {
      expect(p.salida.etiqueta?.trim(), `${p.id} sin etiqueta`).toBeTruthy();
    }
  });

  it('y la etiqueta entra tal cual en el nombre, sin que la limpien', () => {
    /* Un espacio o un acento se convertirían en «_» al armar el nombre, y un
       guion se confundiría con el que separa las tres partes. */
    for (const p of PERFILES) {
      expect(etiquetaDelEquipo(p), `${p.id}`).toBe(p.salida.etiqueta);
      expect(p.salida.etiqueta).toMatch(/^[A-Za-z0-9_]+$/);
    }
  });

  it('la etiqueta habla del modelo, no de la marca', () => {
    const cuffia = PERFILES.find((p) => p.id === 'cuffia-ag9500');
    expect(cuffia?.salida.etiqueta).toBe('AG9500');
    expect(cuffia?.salida.etiqueta).not.toContain('Cuffia');
  });
});
