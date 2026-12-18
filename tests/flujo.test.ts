/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Pruebas del flujo de M1: qué habilita cada paso y qué hallazgos salen.
   El motor de reglas de verdad es M3; acá se prueba la cáscara, que es lo que hay. */
import { describe, expect, it } from 'vitest';
import {
  CLAVE_AVANZAR,
  CLAVE_AYUDA,
  CLAVE_PASO,
  ESTADO_INICIAL,
  PASOS,
  PASOS_NUMERADOS,
  anterior,
  motivoBloqueo,
  siguiente,
  type Estado,
  type Paso,
} from '../src/app/flujo';
import { leerEntradas, type Lectura } from '../src/io/leer';
import { loteDeEjemplo } from '../src/io/ejemplo';
import { CONFIG } from '../src/config/app';
import { sinElEjemplo } from '../src/app/cargar';

/* El archivo real hace falta para probar lo que el paso Archivo habilita. Las
   reglas y los hallazgos se prueban aparte, en tests/reglas.test.ts. */
const LECTURA: Lectura = await leerEntradas(loteDeEjemplo(), { area: CONFIG.areaDeTrabajo });

const con = (parche: Partial<Estado>): Estado => ({ ...ESTADO_INICIAL, ...parche });

describe('orden de los pasos', () => {
  it('son 7 más la portada', () => {
    expect(PASOS).toHaveLength(8);
    expect(PASOS_NUMERADOS).toHaveLength(7);
    expect(PASOS[0]).toBe('inicio');
  });

  it('cada paso numerado tiene nombre y ayuda en los tres idiomas', () => {
    for (const p of PASOS_NUMERADOS) expect(CLAVE_PASO[p]).toBeTruthy();
    for (const p of PASOS) expect(CLAVE_AYUDA[p]).toBeTruthy();
  });

  it('todos los pasos menos el cierre tienen botón de avanzar', () => {
    for (const p of PASOS_NUMERADOS) {
      if (p === 'cierre') continue;
      expect(CLAVE_AVANZAR[p as keyof typeof CLAVE_AVANZAR], `falta avanzar en ${p}`).toBeTruthy();
    }
  });

  it('siguiente y anterior se recorren enteros', () => {
    expect(anterior('inicio')).toBeNull();
    expect(siguiente('cierre')).toBeNull();
    let p: Paso = PASOS[0];
    const recorrido: Paso[] = [p];
    for (let i = 0; i < 20; i++) {
      const s = siguiente(p);
      if (!s) break;
      p = s;
      recorrido.push(p);
    }
    expect(recorrido).toEqual([...PASOS]);
  });
});

describe('qué frena cada paso', () => {
  it('equipo: sin equipo no se sigue', () => {
    expect(motivoBloqueo(con({ pantalla: 'equipo' }), false)).toBe('h1');
    expect(motivoBloqueo(con({ pantalla: 'equipo', equipo: 'cuffia' }), false)).toBeNull();
  });

  it('archivo: sin archivo no se sigue', () => {
    expect(motivoBloqueo(con({ pantalla: 'archivo' }), false)).toBe('h2');
    expect(motivoBloqueo(con({ pantalla: 'archivo', lectura: LECTURA }), false)).toBeNull();
  });

  it('reparaciones: con un bloqueo sin resolver no se sigue', () => {
    expect(motivoBloqueo(con({ pantalla: 'reparaciones' }), true)).toBe('h5');
    expect(motivoBloqueo(con({ pantalla: 'reparaciones' }), false)).toBeNull();
  });

  it('exportar: sin exportar no se llega al cierre', () => {
    expect(motivoBloqueo(con({ pantalla: 'exportar' }), false)).toBe('h6');
    expect(motivoBloqueo(con({ pantalla: 'exportar', exportado: true }), false)).toBeNull();
  });
});

describe('el flujo completo se puede recorrer', () => {
  it('cada paso tiene nombre, ayuda y botón de avanzar', () => {
    for (const p of PASOS_NUMERADOS) {
      expect(CLAVE_PASO[p], `falta el nombre de ${p}`).toBeTruthy();
      expect(CLAVE_AYUDA[p], `falta la ayuda de ${p}`).toBeTruthy();
      if (p !== 'cierre') {
        expect(CLAVE_AVANZAR[p as keyof typeof CLAVE_AVANZAR], `falta avanzar en ${p}`).toBeTruthy();
      }
    }
  });

  it('con un archivo cargado, el paso Archivo deja seguir', () => {
    expect(motivoBloqueo(con({ pantalla: 'archivo', lectura: LECTURA }), false)).toBeNull();
  });
});

/* ==================== el lote de ejemplo no se arrastra ==================== */

describe('el lote de ejemplo aparece solo si lo piden', () => {
  /* Pasaba de verdad: el que probaba el ejemplo, volvia a la portada y entraba a
     «revisar un archivo que me mandaron» llegaba al paso 2 con el lote de muestra
     ya cargado y sus numeros en el paso 3, como si fuera suyo (Gon, 17-12-2026). */
  it('empezar un trabajo de verdad lo saca', () => {
    const parche = sinElEjemplo(con({ lectura: LECTURA, esEjemplo: true }));
    expect(parche.lectura).toBeNull();
    expect(parche.esEjemplo).toBe(false);
  });

  it('con el ejemplo cargado tambien se van el mapa y el limite de ese recorrido', () => {
    const parche = sinElEjemplo(con({ lectura: LECTURA, esEjemplo: true }));
    expect(parche.mapa).toBeNull();
    expect(parche.aplicadas).toEqual([]);
    expect(parche.conversion).toBeNull();
    expect(parche.limite).toEqual({ clase: 'no-cargado' });
  });

  /* Volver a la portada para cambiar de equipo con el MISMO archivo es un camino
     que existe (M9, bloque 4): un archivo de la persona no se toca. */
  it('un archivo de la persona se queda', () => {
    expect(sinElEjemplo(con({ lectura: LECTURA, esEjemplo: false }))).toEqual({});
  });
});
