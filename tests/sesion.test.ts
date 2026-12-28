/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El proceso de la sesion suspendida (Gon, 17-12-2026).

   Lo que mas importa de este archivo es el bloque de la vida util. Anotar el
   proceso no es guardar informacion en el dispositivo, y lo que hace la diferencia
   es cuando se borra: lo anotado vive unicamente mientras la sesion esta
   suspendida. Las pruebas de ahi son las que cuidan esa propiedad.

   Despues importan las de la entrada. Lo guardado es
   texto que se puede editar a mano en las herramientas del navegador, asi que lo
   que vuelve de ahi es una ENTRADA y no un dato nuestro: un equipo que no existe,
   un paso 7 sin archivo o un segundo producto a medias tienen que quedar afuera,
   no entrar al estado y romper una pantalla tres pasos despues.

   Como en `perfiles-guardados.test.ts`, el entorno es `node` y no tiene
   `localStorage`: se le pone uno de mentira, que ademas deja probar que tirar al
   escribir no rompa nada. */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { estadoAlArrancar, guardarSesion, olvidarSesion } from '../src/app/sesion';
import { ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import { CONFIG } from '../src/config/app';

const CLAVE = CONFIG.clavesGuardadas.sesion;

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
afterEach(() => Reflect.deleteProperty(globalThis as object, 'localStorage'));

const guardarCrudo = (o: unknown) => falso.datos.set(CLAVE, JSON.stringify(o));

/** Un estado como el de alguien que ya declaro todo en el paso 3. */
const enMarcha = (extra: Partial<Estado> = {}): Estado => ({
  ...ESTADO_INICIAL,
  pantalla: 'datos',
  volverA: 'datos',
  alcanzado: 3,
  tipo: 'maquina',
  equipo: 'trimble-fmx-tmx2050',
  firmware: '8.3',
  columna: 'TGT_RATE',
  unidad: 'L/ha',
  clase: 'producto',
  fueraDeZona: 0,
  totalEsperado: 1234.5,
  marbeteMinimo: 2,
  marbeteMaximo: 8,
  ...extra,
});

describe('lo que se guarda y lo que vuelve', () => {
  it('vuelve el equipo y todo lo que se declaro a mano', () => {
    guardarSesion(enMarcha());
    const e = estadoAlArrancar();
    expect(e.equipo).toBe('trimble-fmx-tmx2050');
    expect(e.tipo).toBe('maquina');
    expect(e.firmware).toBe('8.3');
    expect(e.columna).toBe('TGT_RATE');
    expect(e.clase).toBe('producto');
    expect(e.fueraDeZona).toBe(0);
    expect(e.totalEsperado).toBe(1234.5);
    expect(e.marbeteMinimo).toBe(2);
    expect(e.marbeteMaximo).toBe(8);
    expect(e.retomada).toBe(true);
  });

  it('el segundo producto vuelve entero', () => {
    const p2 = {
      columna: 'Ferti',
      unidad: 'kg/ha',
      distanciaSurco: null,
      incremento: null,
      clase: 'producto' as const,
      fueraDeZona: null,
      totalEsperado: 900,
      marbeteMinimo: null,
      marbeteMaximo: null,
    };
    guardarSesion(enMarcha({ producto2: p2 }));
    expect(estadoAlArrancar().producto2).toEqual(p2);
  });

  it('el 0 del fuera de zona no se confunde con «no lo declaro»', () => {
    guardarSesion(enMarcha({ fueraDeZona: 0, totalEsperado: 0 }));
    const e = estadoAlArrancar();
    expect(e.fueraDeZona).toBe(0);
    expect(e.totalEsperado).toBe(0);
  });
});

/* Un campo nuevo que se declara a mano y no se anota se pierde sin que nadie se
   entere: la tarea volvia siempre a pulverizacion y dejaba los fertilizantes en otra
   lista de unidades. Todos los campos del estado estan en una de las dos listas. */
describe('ningun campo del estado queda sin decidir', () => {
  const VUELVE = {
    tipo: 'maquina',
    equipo: 'trimble-fmx-tmx2050',
    firmware: '8.3',
    anchoDeTrabajo: 24,
    fechaDelDato: '2026-08-15',
    tarea: 'fertilizacion',
    columna: 'TGT_RATE',
    unidad: 'kg/ha',
    distanciaSurco: 0.52,
    incremento: 0.5,
    clase: 'producto',
    fueraDeZona: 3,
    totalEsperado: 1234.5,
    marbeteMinimo: 2,
    marbeteMaximo: 8,
    producto2: {
      columna: 'Ferti', unidad: 'kg/ha', distanciaSurco: null, incremento: null, clase: 'producto',
      fueraDeZona: null, totalEsperado: 900, marbeteMinimo: null, marbeteMaximo: null,
    },
    destino: 'sd',
    conMapaDePrueba: true,
    limiteEnLaSalida: false,
  } as const satisfies Partial<Estado>;
  /* El archivo y lo que sale de el, lo que es de la pantalla, y el modo experto. */
  const NO_VUELVE: (keyof Estado)[] = [
    'pantalla', 'volverA', 'alcanzado', 'retomada', 'perfilPropio', 'lectura', 'esEjemplo', 'errorArchivo',
    'leyendo', 'crsDeclarado', 'limite', 'conversion', 'mapa', 'confirmadas', 'aplicadas', 'seCayeron', 'caidas',
    'justificacion', 'salteados', 'bitacora', 'modoExperto', 'responsable', 'exportado', 'salida', 'entrega',
    'salidaVencida',
  ];

  it('cada campo esta en una lista', () => {
    expect([...Object.keys(VUELVE), ...NO_VUELVE].sort()).toEqual(Object.keys(ESTADO_INICIAL).sort());
  });

  it('y los que tienen que volver, vuelven', () => {
    guardarSesion({ ...ESTADO_INICIAL, alcanzado: 3, volverA: 'datos', ...VUELVE });
    expect(estadoAlArrancar()).toMatchObject(VUELVE);
  });

  it('una tarea o una fecha rotas no entran', () => {
    guardarCrudo({ v: 2, alcanzado: 3, equipo: 'trimble-fmx-tmx2050', tarea: 'cosecha', fechaDelDato: 'ayer' });
    const e = estadoAlArrancar();
    expect([e.tarea, e.fechaDelDato]).toEqual([ESTADO_INICIAL.tarea, null]);
  });

  it('lo anotado con el formato anterior se descarta', () => {
    guardarCrudo({ v: 1, alcanzado: 3, equipo: 'trimble-fmx-tmx2050' });
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
  });
});

describe('lo que NO se guarda', () => {
  /* Esta es la propiedad que sostiene «sin historial»: de la prescripcion del
     cliente no puede quedar nada en el dispositivo. Se mira el texto guardado y no
     el estado que vuelve, porque lo que importa es lo que quedo escrito. */
  it('del archivo del cliente no queda nada escrito', () => {
    guardarSesion(
      enMarcha({
        responsable: 'Juan Perez',
        justificacion: 'porque si',
        bitacora: [{ que: 'algo' } as never],
      }),
    );
    const texto = falso.datos.get(CLAVE) ?? '';
    expect(texto).not.toContain('Juan Perez');
    expect(texto).not.toContain('porque si');
    expect(texto).not.toContain('bitacora');
    expect(texto).not.toContain('lectura');
    expect(texto).not.toContain('mapa');
  });

  it('el archivo no vuelve, asi que hay que elegirlo de nuevo', () => {
    guardarSesion(enMarcha());
    const e = estadoAlArrancar();
    expect(e.lectura).toBeNull();
    expect(e.mapa).toBeNull();
    expect(e.limite.clase).toBe('no-cargado');
    expect(e.bitacora).toEqual([]);
    expect(e.responsable).toBe('');
  });

  it('en la portada no se anota nada: no hay sesion abierta', () => {
    guardarSesion(ESTADO_INICIAL);
    expect(falso.datos.has(CLAVE)).toBe(false);
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
  });

  it('olvidar borra lo anotado', () => {
    guardarSesion(enMarcha());
    olvidarSesion();
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
  });
});

/* ==================== la vida util de lo anotado ==================== */

describe('lo anotado vive solo mientras la sesion esta suspendida', () => {
  /* Esta es la propiedad entera, en una prueba: mientras la app se esta usando, en
     el dispositivo no hay nada escrito de este trabajo. */
  it('retomar lo consume: se borra apenas se lee', () => {
    guardarSesion(enMarcha());
    expect(falso.datos.has(CLAVE)).toBe(true);
    const primera = estadoAlArrancar();
    expect(primera.equipo).toBe('trimble-fmx-tmx2050');
    expect(falso.datos.has(CLAVE)).toBe(false);
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
  });

  it('un registro roto tampoco queda dando vueltas', () => {
    falso.datos.set(CLAVE, '{no es json');
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
    expect(falso.datos.has(CLAVE)).toBe(false);
  });

  it('otra version del formato se descarta Y se borra', () => {
    falso.datos.set(CLAVE, JSON.stringify({ v: 99, alcanzado: 3, equipo: 'trimble-fmx-tmx2050' }));
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
    expect(falso.datos.has(CLAVE)).toBe(false);
  });

  it('terminado el trabajo no se anota, y lo anotado se borra', () => {
    guardarSesion(enMarcha());
    expect(falso.datos.has(CLAVE)).toBe(true);
    guardarSesion(enMarcha({ volverA: 'cierre', pantalla: 'cierre', alcanzado: 7 }));
    expect(falso.datos.has(CLAVE)).toBe(false);
  });

  it('vuelto a la portada tampoco: la sesion se cerro', () => {
    guardarSesion(enMarcha());
    guardarSesion(enMarcha({ volverA: 'inicio', pantalla: 'inicio' }));
    expect(falso.datos.has(CLAVE)).toBe(false);
  });

  it('suspender dos veces seguidas deja una sola anotacion, la ultima', () => {
    guardarSesion(enMarcha({ totalEsperado: 100 }));
    guardarSesion(enMarcha({ totalEsperado: 200 }));
    expect(falso.datos.size).toBe(1);
    expect(estadoAlArrancar().totalEsperado).toBe(200);
  });
});

describe('sin almacenamiento la app arranca igual', () => {
  it('si escribir tira, no rompe', () => {
    instalar({ fallaAlEscribir: true });
    expect(() => guardarSesion(enMarcha())).not.toThrow();
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
  });

  it('sin localStorage tampoco', () => {
    Reflect.deleteProperty(globalThis as object, 'localStorage');
    expect(() => guardarSesion(enMarcha())).not.toThrow();
    expect(estadoAlArrancar()).toEqual(ESTADO_INICIAL);
  });
});

describe('lo que vuelve del almacenamiento es una entrada, no un dato nuestro', () => {
  /** Escribe a mano lo que un navegador tendria guardado. */

  it('sin el archivo no se vuelve mas alla del paso 2, aunque hubiera llegado al 6', () => {
    guardarSesion(enMarcha({ alcanzado: 6, volverA: 'exportar' }));
    const e = estadoAlArrancar();
    expect(e.alcanzado).toBe(2);
    expect(e.pantalla).toBe('archivo');
    expect(e.volverA).toBe('archivo');
  });

  it('con solo el equipo elegido se vuelve al paso 1', () => {
    guardarSesion({ ...ESTADO_INICIAL, alcanzado: 1, equipo: 'trimble-fmx-tmx2050', volverA: 'equipo' });
    expect(estadoAlArrancar().pantalla).toBe('equipo');
  });

  it('un equipo que no esta en el catalogo no vuelve', () => {
    guardarCrudo({ v: 2, alcanzado: 3, equipo: 'monitor-inventado' });
    expect(estadoAlArrancar().equipo).toBeNull();
  });

  it('un perfil propio no vuelve: vive solo en la sesion', () => {
    guardarSesion(enMarcha({ equipo: 'propio-algo' }));
    expect(estadoAlArrancar().equipo).toBeNull();
  });

  it('los numeros que no son numeros quedan sin declarar', () => {
    guardarCrudo({
      v: 2,
      alcanzado: 3,
      equipo: 'trimble-fmx-tmx2050',
      totalEsperado: 'mucho',
      fueraDeZona: null,
      marbeteMinimo: Number.NaN,
    });
    const e = estadoAlArrancar();
    expect(e.totalEsperado).toBeNull();
    expect(e.marbeteMinimo).toBeNull();
  });

  it('un segundo producto a medias no entra', () => {
    guardarCrudo({ v: 2, alcanzado: 3, equipo: 'trimble-fmx-tmx2050', producto2: { unidad: 'kg/ha' } });
    expect(estadoAlArrancar().producto2).toBeNull();
  });

  it('un destino que no existe cae en usb', () => {
    guardarCrudo({ v: 2, alcanzado: 3, equipo: 'trimble-fmx-tmx2050', destino: 'por-paloma' });
    expect(estadoAlArrancar().destino).toBe('usb');
  });

  /* La guia y el interruptor prometen que al recargar vuelve a estar apagado. Si se
     anotara, retomar lo encenderia solo, y es el modo que deja seguir pese a un
     bloqueo. */
  it('el modo experto no se anota ni vuelve encendido', () => {
    guardarSesion(enMarcha({ modoExperto: true }));
    expect(falso.datos.get(CLAVE) ?? '').not.toContain('modoExperto');
    expect(estadoAlArrancar().modoExperto).toBe(false);
  });
});
