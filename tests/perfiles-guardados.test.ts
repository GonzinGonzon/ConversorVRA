/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los perfiles propios guardados en el dispositivo (P-55, D-193).

   Lo que más importa de este archivo es la prueba del sello. El almacenamiento del
   navegador es texto editable a mano, así que un perfil que vuelve de ahí no es un
   dato nuestro: es una entrada. Si se cargara sin validar, escribir
   `"estado":"verificado"` en las herramientas del navegador alcanzaría para que la
   app mostrara un sello que no dan más que las cinco pruebas del mapa de prueba
   (regla 6). Por eso lo que vuelve pasa por `validarPerfil`, el mismo validador que
   los perfiles del repositorio.

   El entorno de las pruebas es `node` y no tiene `localStorage`, así que se le pone
   uno de mentira. Eso además deja probar lo que un navegador de verdad hace y es
   incómodo de reproducir: que tirar al escribir —ventana privada, almacenamiento
   lleno— no rompa nada. */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  estaGuardado,
  guardarPerfil,
  olvidarPerfil,
  olvidarTodos,
  perfilesGuardados,
  TOPE,
} from '../src/app/perfiles-guardados';
import { CONFIG } from '../src/config/app';
import { validarPerfil, type Perfil } from '../src/profiles/esquema';

const CLAVE = CONFIG.clavesGuardadas.perfiles;

/** Un almacenamiento de mentira, con la opción de que falle al escribir. */
function almacenamientoFalso(opciones: { fallaAlEscribir?: boolean } = {}) {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (opciones.fallaAlEscribir) throw new Error('QuotaExceededError');
      datos.set(k, v);
    },
    removeItem: (k: string) => void datos.delete(k),
    clear: () => datos.clear(),
    key: () => null,
    length: 0,
  };
}

let falso: ReturnType<typeof almacenamientoFalso>;

function instalar(opciones: { fallaAlEscribir?: boolean } = {}) {
  falso = almacenamientoFalso(opciones);
  Object.defineProperty(globalThis, 'localStorage', { value: falso, configurable: true });
  return falso;
}

beforeEach(() => instalar());

afterEach(() => {
  Reflect.deleteProperty(globalThis as object, 'localStorage');
});

const perfil = (id: string, extra: Partial<Perfil> = {}): Perfil => ({
  id,
  version: '0.1.0',
  marca: 'Prueba',
  modelos: ['Uno'],
  tipo: 'monitor',
  salida: { formatos: ['shapefile'], largoNombre: 8 },
  geometria: { crs: 4326 },
  atributos: { columnaDosis: 'dosis', unidad: 'L/ha' },
  ceroYFueraDeZona: {},
  fuentes: [{ tipo: 'prueba-propia', nombre: 'inventado para las pruebas' }],
  verificacion: { estado: 'documentado' },
  ...extra,
});

describe('guardar y volver a leer', () => {
  it('sin nada guardado, la lista está vacía', () => {
    expect(perfilesGuardados()).toEqual([]);
  });

  it('un perfil guardado vuelve igual', () => {
    const p = perfil('mi-equipo');
    expect(guardarPerfil(p).problema).toBeNull();
    expect(perfilesGuardados()).toEqual([p]);
    expect(estaGuardado('mi-equipo')).toBe(true);
  });

  it('el último guardado queda primero', () => {
    guardarPerfil(perfil('uno'));
    guardarPerfil(perfil('dos'));
    expect(perfilesGuardados().map((p) => p.id)).toEqual(['dos', 'uno']);
  });

  it('guardar dos veces el mismo id reemplaza, no duplica', () => {
    guardarPerfil(perfil('mi-equipo', { marca: 'Antes' }));
    guardarPerfil(perfil('mi-equipo', { marca: 'Despues' }));
    const ahora = perfilesGuardados();
    expect(ahora).toHaveLength(1);
    expect(ahora[0]?.marca).toBe('Despues');
  });

  it('olvidar uno deja los otros', () => {
    guardarPerfil(perfil('uno'));
    guardarPerfil(perfil('dos'));
    expect(olvidarPerfil('uno').map((p) => p.id)).toEqual(['dos']);
    expect(estaGuardado('uno')).toBe(false);
  });

  it('olvidar todos no deja ni la clave', () => {
    guardarPerfil(perfil('uno'));
    expect(olvidarTodos()).toEqual([]);
    expect(falso.datos.has(CLAVE)).toBe(false);
  });
});

describe('lo que vuelve del almacenamiento no se cree', () => {
  /* Esta es la prueba que justifica el módulo. */
  it('un perfil que se declara verificado sin evidencia NO vuelve', () => {
    const trucado = perfil('trucado', { verificacion: { estado: 'verificado' } });
    /* Que el validador lo rechace es la premisa; si esto cambiara, la prueba de
       abajo pasaría por el motivo equivocado. */
    expect(validarPerfil(trucado).length).toBeGreaterThan(0);

    falso.datos.set(CLAVE, JSON.stringify([trucado]));
    expect(perfilesGuardados()).toEqual([]);
  });

  it('un perfil verificado CON evidencia completa sí vuelve', () => {
    const bueno = perfil('probado', {
      verificacion: {
        estado: 'verificado',
        evidencia: 'foto de la pantalla del monitor',
        fecha: '2026-12-09',
        versionProbada: '8.1',
        pruebas: [1, 2, 3, 4, 5],
      },
    });
    expect(validarPerfil(bueno)).toEqual([]);
    falso.datos.set(CLAVE, JSON.stringify([bueno]));
    expect(perfilesGuardados().map((p) => p.id)).toEqual(['probado']);
  });

  it('guardar un perfil inválido no lo guarda', () => {
    const malo = perfil('SIN-MINUSCULAS');
    expect(guardarPerfil(malo).problema).toBe('sin-lugar');
    expect(perfilesGuardados()).toEqual([]);
  });

  it('una entrada rota se descarta y las buenas siguen', () => {
    falso.datos.set(CLAVE, JSON.stringify([perfil('bueno'), { nada: true }, null, 42, 'texto']));
    expect(perfilesGuardados().map((p) => p.id)).toEqual(['bueno']);
  });

  it('si lo guardado no es una lista, es como si no hubiera nada', () => {
    for (const basura of ['{"no":"es una lista"}', '"texto"', '7', 'esto no es json']) {
      falso.datos.set(CLAVE, basura);
      expect(perfilesGuardados(), basura).toEqual([]);
    }
  });

  it('no se guardan más que el tope', () => {
    for (let i = 0; i < TOPE; i++) guardarPerfil(perfil(`equipo-${i}`));
    expect(perfilesGuardados()).toHaveLength(TOPE);
    const r = guardarPerfil(perfil('uno-mas'));
    expect(r.problema).toBe('lleno');
    expect(r.perfiles).toHaveLength(TOPE);
    expect(estaGuardado('uno-mas')).toBe(false);
  });

  it('reemplazar uno que ya está entra aunque esté lleno', () => {
    for (let i = 0; i < TOPE; i++) guardarPerfil(perfil(`equipo-${i}`));
    const r = guardarPerfil(perfil('equipo-0', { marca: 'Cambiada' }));
    expect(r.problema).toBeNull();
    expect(r.perfiles).toHaveLength(TOPE);
    expect(r.perfiles[0]?.marca).toBe('Cambiada');
  });
});

describe('sin almacenamiento, la app sigue andando', () => {
  it('si escribir tira, lo dice y no rompe', () => {
    instalar({ fallaAlEscribir: true });
    const r = guardarPerfil(perfil('mi-equipo'));
    expect(r.problema).toBe('sin-lugar');
    expect(r.perfiles).toEqual([]);
  });

  it('sin localStorage definido, leer devuelve una lista vacía', () => {
    Reflect.deleteProperty(globalThis as object, 'localStorage');
    expect(perfilesGuardados()).toEqual([]);
    expect(estaGuardado('cualquiera')).toBe(false);
  });
});
