/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Criterio de aceptación de M6: cada perfil cita su fuente y su estado, y ningún
   perfil aparece como Verificado sin evidencia.

   Los perfiles se leen DEL DISCO y no solo de `cargar.ts`: un archivo que el cargador
   rechaza desaparece de la app en silencio, así que la prueba tiene que ver los
   archivos tal como están en el repositorio. Si alguien agrega un perfil con un dato
   sin fuente o con un sello que no se ganó, esto falla.

   Lo demás que se prueba acá: que un sello pueda BAJAR y nunca subir, que la huella
   del perfil no dependa del orden de las claves, que lo que el perfil no declara se
   corresponda con las reglas que no van a poder correr (P-25), y que la propuesta de
   verificación no lleve ningún dato del archivo auditado. */

import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { PERFILES, PERFILES_RECHAZADOS, perfilPorId } from '../src/profiles/cargar';
import { validarPerfil, datosQueFaltan, type Perfil } from '../src/profiles/esquema';
import { huellaDePerfil, mesesDesde, selloVisible } from '../src/profiles/verificacion';
import { nombreDeLaPropuesta, propuestaComoMarkdown } from '../src/profiles/propuesta';
import { cobertura } from '../src/engine/cobertura';
import { TODAS } from '../src/engine/motor';
import { contextoDe } from '../src/app/auditoria';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { leerEntradas, resumirColumna } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { mapaDe } from '../src/engine/mapa';
import { CONFIG } from '../src/config/app';
import esAR from '../i18n/es-AR.json';

const CARPETA = 'data/perfiles';
const PLANTILLA = '.github/ISSUE_TEMPLATE/verificacion.yml';

const archivos = readdirSync(CARPETA).filter((f) => f.endsWith('.json'));
const delDisco: { archivo: string; perfil: Perfil }[] = archivos.map((archivo) => ({
  archivo,
  perfil: JSON.parse(readFileSync(`${CARPETA}/${archivo}`, 'utf8')) as Perfil,
}));

/** Un perfil que declara todo. Inventado para las pruebas, no es ningún equipo real. */
const COMPLETO: Perfil = {
  id: 'equipo-de-prueba',
  version: '1.0.0',
  marca: 'Prueba',
  modelos: ['X1'],
  tipo: 'monitor',
  operaciones: ['pulverizacion', 'siembra', 'fertilizacion'],
  firmwareProbado: '1.2.3',
  salida: { formatos: ['shapefile'], carpeta: 'PRUEBA/Rx', largoNombre: 8 },
  geometria: { crs: 4326, multiparte: true, limite: { unidad: 'objetos', valor: 50 } },
  atributos: { columnaDosis: 'dosis', unidad: 'L/ha', minimo: 0, maximo: 200 },
  ceroYFueraDeZona: { aceptaCero: true, cortaFueraDeZona: true },
  fuentes: [{ tipo: 'prueba-propia', nombre: 'perfil inventado solo para las pruebas' }],
  verificacion: { estado: 'documentado' },
};

const verificado = (parche: Partial<Perfil['verificacion']> = {}): Perfil => ({
  ...COMPLETO,
  verificacion: {
    estado: 'verificado',
    versionProbada: '1.2.3',
    fecha: '2026-06-01',
    evidencia: 'captura de la pantalla',
    pruebas: [1, 2, 3, 4, 5],
    ...parche,
  },
});

const HOY = new Date('2026-11-30T12:00:00.000Z');

/* ==================== los perfiles del repositorio ==================== */

describe('perfiles de data/perfiles', () => {
  it('hay perfiles y todos los archivos se leen', () => {
    expect(delDisco.length).toBeGreaterThan(0);
    expect(delDisco.length).toBe(PERFILES.length);
  });

  it('ninguno queda rechazado por el cargador', () => {
    expect(PERFILES_RECHAZADOS).toEqual([]);
  });

  it('cada archivo del disco pasa el esquema', () => {
    for (const { archivo, perfil } of delDisco) {
      expect(validarPerfil(perfil), `${archivo} no cumple el esquema`).toEqual([]);
    }
  });

  it('el id no se repite y el archivo se llama como el id', () => {
    const ids = delDisco.map((x) => x.perfil.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { archivo, perfil } of delDisco) {
      expect(archivo, `${archivo} no se llama como su id`).toBe(`${perfil.id}.json`);
    }
  });

  it('cada perfil cita al menos una fuente, con nombre y con enlace o fecha', () => {
    for (const { archivo, perfil } of delDisco) {
      expect(perfil.fuentes.length, `${archivo} no tiene fuentes`).toBeGreaterThan(0);
      for (const f of perfil.fuentes) {
        expect(f.nombre.trim().length, `${archivo}: una fuente sin nombre`).toBeGreaterThan(0);
        expect(
          Boolean(f.enlace ?? f.fecha),
          `${archivo}: la fuente «${f.nombre}» no tiene enlace ni fecha`,
        ).toBe(true);
      }
    }
  });

  /* El criterio de M6, escrito como prueba: el sello se gana con evidencia. */
  it('ningún perfil aparece como Verificado o Confirmado sin evidencia', () => {
    for (const { archivo, perfil } of delDisco) {
      const v = perfil.verificacion;
      if (v.estado !== 'verificado' && v.estado !== 'confirmado') continue;
      expect(v.evidencia, `${archivo} dice «${v.estado}» sin evidencia`).toBeTruthy();
      expect(v.fecha, `${archivo} dice «${v.estado}» sin fecha`).toBeTruthy();
      expect(v.versionProbada, `${archivo} dice «${v.estado}» sin versión probada`).toBeTruthy();
      expect(v.pruebas?.length, `${archivo} no dice qué pruebas se hicieron`).toBeGreaterThan(0);
    }
  });

  it('un perfil discrepante dice en qué se contradicen las fuentes', () => {
    for (const { archivo, perfil } of delDisco) {
      if (perfil.verificacion.estado !== 'discrepante') continue;
      const d = perfil.verificacion.discrepancia ?? '';
      expect(d.length, `${archivo} es discrepante y no explica por qué`).toBeGreaterThan(20);
    }
  });

  it('la columna de dosis entra en los 10 caracteres del .dbf', () => {
    for (const { archivo, perfil } of delDisco) {
      const c = perfil.atributos.columnaDosis;
      if (c === undefined) continue;
      expect(c.length, `${archivo}: la columna «${c}» no entra en el .dbf`).toBeLessThanOrEqual(10);
    }
  });
});

/* ==================== los sellos (docs/01 §8) ==================== */

describe('sello visible', () => {
  /* La regla, decidida por Gon el 30-11-2026: una prueba hecha con un firmware
     vale mientras no haya un antecedente que la contradiga. La app no baja el
     sello ni por una versión distinta ni por el paso del tiempo: documenta. */
  it('muestra el estado que declara el perfil, sin tocarlo', () => {
    const s = selloVisible(COMPLETO, { hoy: HOY });
    expect(s.estado).toBe('documentado');
    expect(s.otraVersion).toBe(false);
  });

  it('con otro firmware NO baja el sello: lo documenta', () => {
    const s = selloVisible(verificado(), { firmware: '2.0.0', hoy: HOY });
    expect(s.estado).toBe('verificado');
    expect(s.otraVersion).toBe(true);
    expect(s.probada).toBe('1.2.3');
    expect(s.declarada).toBe('2.0.0');
  });

  it('el mismo firmware con otras mayúsculas y espacios es el mismo', () => {
    const p = verificado({ versionProbada: 'V 30' });
    const s = selloVisible(p, { firmware: '  v  30 ', hoy: HOY });
    expect(s.estado).toBe('verificado');
    expect(s.otraVersion).toBe(false);
  });

  it('una prueba vieja sigue valiendo, y se dice de cuándo es', () => {
    const vieja = verificado({ fecha: '2020-01-15' });
    const s = selloVisible(vieja, { hoy: HOY });
    expect(s.estado).toBe('verificado');
    expect(s.meses).toBeGreaterThan(24);
  });

  it('«Desactualizado» sigue existiendo como estado del perfil', () => {
    const p: Perfil = {
      ...COMPLETO,
      verificacion: {
        estado: 'desactualizado',
        versionProbada: '1.0',
        fecha: '2024-01-01',
        evidencia: 'captura',
        pruebas: [1],
      },
    };
    expect(selloVisible(p, { hoy: HOY }).estado).toBe('desactualizado');
  });

  /* Lo que no se puede hacer nunca: subir un sello desde la pantalla. */
  it('nunca sube: documentado y discrepante se quedan como están', () => {
    expect(selloVisible(COMPLETO, { firmware: '1.2.3', hoy: HOY }).estado).toBe('documentado');
    const disc: Perfil = {
      ...COMPLETO,
      verificacion: { estado: 'discrepante', discrepancia: 'dos fuentes distintas' },
    };
    expect(selloVisible(disc, { firmware: '1.2.3', hoy: HOY }).estado).toBe('discrepante');
  });

  it('usa el firmware probado de identidad si la verificación no declara versión', () => {
    const p: Perfil = {
      ...COMPLETO,
      firmwareProbado: '9.9',
      verificacion: {
        estado: 'verificado',
        fecha: '2026-06-01',
        evidencia: 'captura',
        pruebas: [1],
      },
    };
    const s = selloVisible(p, { firmware: '1.0', hoy: HOY });
    expect(s.probada).toBe('9.9');
    expect(s.otraVersion).toBe(true);
  });

  it('una fecha con año solo se toma como el último día del año', () => {
    // 2026 contra el 30 de noviembre de 2026: la prueba todavía no cumplió un mes
    expect(mesesDesde('2026', HOY)).toBe(0);
    expect(mesesDesde('2025', HOY)).toBe(10);
    expect(mesesDesde('2026-09', HOY)).toBe(2);
    expect(mesesDesde(undefined, HOY)).toBe(null);
    expect(mesesDesde('cuando probamos', HOY)).toBe(null);
  });
});

/* ==================== la huella del perfil (docs/01 §4) ==================== */

describe('huella del perfil', () => {
  it('no cambia si se reordenan las claves', async () => {
    const a = await huellaDePerfil(COMPLETO);
    const alReves = Object.fromEntries(
      Object.entries(COMPLETO).reverse(),
    ) as unknown as Perfil;
    expect(await huellaDePerfil(alReves)).toBe(a);
  });

  it('cambia si cambia un dato', async () => {
    const a = await huellaDePerfil(COMPLETO);
    const b = await huellaDePerfil({
      ...COMPLETO,
      salida: { ...COMPLETO.salida, carpeta: 'OTRA/Rx' },
    });
    expect(b).not.toBe(a);
  });

  it('dos corridas dan la misma huella', async () => {
    expect(await huellaDePerfil(COMPLETO)).toBe(await huellaDePerfil(COMPLETO));
  });
});

/* ==================== qué no se va a poder verificar (P-25) ==================== */

describe('cobertura del perfil', () => {
  it('un perfil que declara todo no deja huecos', () => {
    const c = cobertura(COMPLETO);
    expect(c.huecos).toEqual([]);
    expect(c.sinVerificar).toEqual([]);
    expect(c.conPerfil.length).toBeGreaterThan(0);
  });

  it('sin equipo elegido no hay huecos: las reglas de perfil no corren', () => {
    expect(cobertura(null).sinVerificar).toEqual([]);
  });

  /* Cinco: Gon verificó la unidad (sem/m) y sostuvo el límite de 50 polígonos con
     su propia fuente (D-149), así que P04 y P09 vuelven a correr. Es el número
     que está escrito en P-25. */
  it('para Cuffia quedan sin verificar P01, P02, P03, P05 y M04', () => {
    const cuffia = perfilPorId('cuffia-ag9500');
    expect(cuffia).not.toBe(null);
    expect(cuffia?.atributos.unidad).toBe('sem/m');
    expect(cuffia?.geometria.limite?.valor).toBe(50);
    const c = cobertura(cuffia);
    expect([...c.sinVerificar].sort()).toEqual(['M04', 'P01', 'P02', 'P03', 'P05']);
  });

  it('cada hueco nombra un dato que el perfil no trae', () => {
    for (const { perfil } of delDisco) {
      const faltan = datosQueFaltan(perfil);
      for (const h of cobertura(perfil).huecos) {
        expect(faltan).toContain(h.campo);
        expect(h.reglas.length).toBeGreaterThan(0);
      }
    }
  });
});

/* ==================== la declaración de las reglas ==================== */

describe('las reglas declaran el dato que miran', () => {
  const sinLimite = TODAS.filter((r) => !r.requiere?.includes('limite'));

  async function contextoDeEjemplo(perfil: Perfil | null) {
    const lectura = await leerEntradas(loteDeEjemplo({ cuantos: 6 }), {
      area: CONFIG.areaDeTrabajo,
    });
    const e: Estado = {
      ...ESTADO_INICIAL,
      lectura,
      mapa: mapaDe(lectura, [resumirColumna(lectura, 'dosis')]),
      columna: 'dosis',
      unidad: 'L/ha',
      fueraDeZona: 0,
    };
    const c = contextoDe(e);
    if (!c) throw new Error('sin contexto');
    return { ...c, perfil };
  }

  /* Si una regla declara un dato, tiene que avisar cuando ese dato falta. Lo contrario
     también: una regla que no declara nada no puede decir que falta un dato del perfil.
     Sin esta prueba, la lista del paso 1 se desactualizaría sola. */
  it('una regla que declara un dato lo informa cuando el perfil no lo trae', async () => {
    const vacio: Perfil = {
      ...COMPLETO,
      /* Ni `formatos`: P11 lo mira, así que un perfil que trae este dato no sirve
         para probar que las reglas avisan cuando el perfil no trae nada. */
      operaciones: [],
      salida: {},
      geometria: {},
      atributos: {},
      ceroYFueraDeZona: {},
    };
    const c = await contextoDeEjemplo(vacio);
    for (const r of sinLimite) {
      /* Solo los que nombran un campo de perfil. Desde D-222 hay reglas que quedan
         no evaluadas por un dato que NO sale de ningún perfil: M01 pide el ancho de
         trabajo y M03 el escalón del controlador, que dependen del implemento y del
         controlador de caudal y los escribe la persona. Esos no tienen `campo`, y
         contarlos acá haría fallar un invariante que es sobre el perfil. */
      const campos = r
        .evaluar(c)
        .noVerificables.map((x) => x.campo)
        .filter((x): x is NonNullable<typeof x> => x !== undefined);
      if (r.pideDelPerfil?.length) {
        expect(campos, `${r.id} declara ${r.pideDelPerfil.join(', ')} y no lo informa`).toEqual(
          [...r.pideDelPerfil],
        );
      } else {
        expect(campos, `${r.id} informa un dato de perfil que no declara`).toEqual([]);
      }
    }
  });

  it('con un perfil completo ninguna regla queda sin dato de perfil', async () => {
    const c = await contextoDeEjemplo(COMPLETO);
    for (const r of sinLimite) {
      const motivos = r.evaluar(c).noVerificables.map((x) => x.motivo);
      expect(motivos, `${r.id} no pudo correr con un perfil completo`).not.toContain(
        'sin-dato-de-perfil',
      );
    }
  });
});

/* ==================== la propuesta de verificación ==================== */

describe('propuesta de verificación', () => {
  const datos = {
    perfil: COMPLETO,
    huellaDelPerfil: 'a'.repeat(64),
    firmwareDeclarado: '1.2.3',
    app: { nombre: '[Nombre]', version: '0.0.1' },
    huellaDelMapaDePrueba: 'b'.repeat(64),
    fecha: '2026-11-30',
  };

  it('lleva el perfil, su versión y su huella', () => {
    const md = propuestaComoMarkdown(datos);
    expect(md).toContain(COMPLETO.id);
    expect(md).toContain(COMPLETO.version);
    expect(md).toContain(datos.huellaDelPerfil);
    expect(md).toContain(datos.huellaDelMapaDePrueba);
    expect(md).toContain('1.2.3');
  });

  it('tiene las cinco pruebas de docs/01 §8, numeradas', () => {
    const md = propuestaComoMarkdown(datos);
    for (const clave of ['c1', 'c2', 'c3', 'c4', 'c5'] as const) {
      expect(md).toContain(esAR[clave]);
    }
    for (const n of [1, 2, 3, 4, 5]) expect(md).toContain(`| ${n} |`);
  });

  /* La propuesta sale del dispositivo: no puede llevar nada del lote de nadie.
     Palabras como «dosis» o «columna» sí aparecen, pero describiendo el mapa de
     prueba que generó la app y las cinco pruebas; lo que no puede aparecer es un
     valor del archivo auditado: su nombre, su unidad o sus coordenadas. */
  it('no lleva nada del archivo auditado', () => {
    const md = propuestaComoMarkdown(datos).toLowerCase();
    for (const prohibido of ['lote_ejemplo', 'l/ha', '-66.', 'hectárea', 'ha)']) {
      expect(md, `la propuesta nombra «${prohibido}»`).not.toContain(prohibido);
    }
  });

  it('pide tapar los nombres de campos y de clientes en las fotos', () => {
    expect(propuestaComoMarkdown(datos)).toContain('clientes');
  });

  it('el archivo se llama con el id del perfil y la fecha', () => {
    expect(nombreDeLaPropuesta(datos)).toBe('verificacion_equipo-de-prueba_2026-11-30.md');
  });

  it('dice «no declarado» si la persona no puso el firmware', () => {
    const md = propuestaComoMarkdown({ ...datos, firmwareDeclarado: null });
    expect(md).toContain('no declarado');
  });
});

/* ==================== la plantilla del repositorio ==================== */

describe('plantilla de propuesta de verificación', () => {
  const yml = readFileSync(PLANTILLA, 'utf8');

  it('tiene los mismos cinco textos que la hoja impresa y que la propuesta', () => {
    for (const clave of ['c1', 'c2', 'c3', 'c4', 'c5'] as const) {
      expect(yml, `la plantilla no pide «${esAR[clave]}»`).toContain(esAR[clave]);
    }
  });

  it('pide firmware, fecha, quién probó y evidencia', () => {
    for (const campo of ['firmware', 'fecha', 'quien', 'evidencia']) {
      expect(yml).toContain(`id: ${campo}`);
    }
  });

  it('avisa que no se mandan datos de clientes', () => {
    expect(yml).toContain('clientes');
  });
});
