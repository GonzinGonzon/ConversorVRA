/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué deja exportar y qué no (D-266).

   Tres pantallas hacían la cuenta cada una por su lado y no coincidían: se podía
   saltear un bloqueo y quedar con el botón gris, exportar sin equipo, o quedar
   frenado por un problema del límite, que es opcional. */
import { describe, expect, it } from 'vitest';
import { auditoriaDe, contextoCon, entornoDe, mapaDeTrabajo } from '../src/app/auditoria';
import { DONDE_SE_RESUELVE, PASOS } from '../src/app/flujo';
import { frenanElLimite, puertaDeSalida, saleElLimite } from '../src/app/puerta';
import { generarSalida } from '../src/app/exportacion';
import { REGLAS } from '../src/engine/reglas';
import { REGLAS_LIMITE } from '../src/engine/reglas-limite';
import { reglasQueEmpeoran } from '../src/engine/motor';
import { aplicar, opcionesPara } from '../src/engine/reparaciones';
import { traductor, type Diccionario } from '../src/i18n/index';
import { rect } from './fixtures/limites';
import { lecturaDe, limiteDe, trabajo, type Zona } from './fixtures/estado';
import type { Estado } from '../src/app/flujo';
import esAR from '../i18n/es-AR.json';

const t = traductor(esAR as unknown as Diccionario);
const DOS: Zona[] = [
  { anillos: [rect(0, 0, 200, 200)], dosis: 80 },
  { anillos: [rect(300, 0, 200, 200)], dosis: 120 },
];
/** Dos zonas pisadas con dosis distintas: G07 bloquea. */
const PISADAS: Zona[] = [
  { anillos: [rect(0, 0, 200, 200)], dosis: 80 },
  { anillos: [rect(100, 0, 200, 200)], dosis: 120 },
];
const de = (e: Estado, id: string) => auditoriaDe(e).hallazgos.find((h) => h.id === id);
const confirmado = (e: Estado): Estado => ({
  ...e,
  confirmadas: new Set(auditoriaDe(e).hallazgos.filter((h) => h.seConfirma).map((h) => h.id)),
});

describe('la puerta de salida', () => {
  it('con todo en orden se puede', async () => {
    const p = puertaDeSalida(confirmado(await trabajo(DOS)));
    expect(p.frenan.map((h) => h.id)).toEqual([]);
    expect(p.puede).toBe(true);
  });

  it('sin equipo o sin archivo no se puede, y dice cuál falta', async () => {
    const e = confirmado(await trabajo(DOS));
    const sinEquipo = puertaDeSalida(confirmado({ ...e, equipo: null }));
    expect([sinEquipo.puede, sinEquipo.faltaElEquipo]).toEqual([false, true]);
    const sinArchivo = puertaDeSalida({ ...e, lectura: null });
    expect([sinArchivo.puede, sinArchivo.faltaElArchivo]).toEqual([false, true]);
  });

  it('un bloqueo frena, y salteado en modo experto deja de frenar', async () => {
    const e = confirmado(await trabajo(PISADAS));
    expect(puertaDeSalida(e).frenan.map((h) => h.id)).toEqual(['G07']);
    expect(puertaDeSalida(e).puede).toBe(false);
    expect(puertaDeSalida({ ...e, salteados: new Set(['G07']) }).puede).toBe(true);
  });

  it('una advertencia sin confirmar también frena', async () => {
    const e = await trabajo(DOS, { fueraDeZona: null });
    expect(puertaDeSalida(e).faltaConfirmar.map((h) => h.id)).toContain('M05');
    expect(puertaDeSalida(e).puede).toBe(false);
  });
});

describe('un problema del límite frena al límite y no a la prescripción (D-47)', () => {
  const deOtroLote = async () =>
    confirmado(await trabajo(DOS, { limite: await limiteDe([rect(5000, 5000, 600, 600)]) }));

  it('la prescripción sale, y el límite no', async () => {
    const e = await deOtroLote();
    expect(de(e, 'L04')?.sev).toBe('bloquea');
    expect(puertaDeSalida(e).puede).toBe(true);
    expect(frenanElLimite(e).map((h) => h.id)).toEqual(['L04']);
    expect(saleElLimite(e)).toBe(false);

    const s = (await generarSalida(e, t, 'es-AR', new Date(2026, 11, 28)))!;
    expect(s.archivos.filter((a) => /\.shp$/.test(a.ruta))).toHaveLength(1);
    expect(s.informe.limite.enLaSalida).toBe(false);
    // y el archivo tampoco se llama como ese lote, que puede ser otro
    expect(s.exportacion.base).not.toMatch(/limite/i);
  });

  it('si lo saltean en modo experto, el límite sale', async () => {
    const e = { ...(await deOtroLote()), salteados: new Set(['L04']) };
    expect(saleElLimite(e)).toBe(true);
    const s = (await generarSalida(e, t, 'es-AR', new Date(2026, 11, 28)))!;
    expect(s.archivos.filter((a) => /\.shp$/.test(a.ruta))).toHaveLength(2);
    expect(s.informe.limite.enLaSalida).toBe(true);
  });

  it('si la medición falla, es una advertencia que hay que confirmar (P-92)', async () => {
    const regla = REGLAS_LIMITE.find((r) => r.id === 'L04')!;
    const r = regla.evaluar({
      limite: { clase: 'cargado', respuesta: {}, lotes: [{}], exclusiones: [], medida: null },
      midiendoLimite: false,
    } as never);
    expect(r.hallazgos).toMatchObject([
      { id: 'L04b', sev: 'advierte', alcance: 'limite', seConfirma: true },
    ]);
    expect(r.noVerificables[0]?.motivo).toBe('limite-sin-medir');
  });
});

describe('cada hallazgo lleva a una pantalla que existe', () => {
  it('todas las reglas', () => {
    for (const paso of Object.values(DONDE_SE_RESUELVE)) expect(PASOS).toContain(paso);
  });

  /* «Arreglar y volver a cargar» no arregla los huecos: los saca una reparación. */
  it('los huecos del límite se resuelven en Reparaciones', async () => {
    const conHueco = await limiteDe([
      rect(-50, -50, 700, 400),
      [...rect(220, 50, 60, 60)].reverse(),
    ]);
    const e = await trabajo(DOS, { tipo: 'dron', equipo: 'dji-agras-t100', limite: conHueco });
    expect(de(e, 'L08')).toMatchObject({ resolverEn: 'reparaciones', resolverCon: 'seeRep' });
    expect(opcionesPara(['L08'], entornoDe(e)).map((o) => o.id)).toEqual(['quitar-huecos-del-limite']);
  });
});

/* El .dbf: 32 bytes de encabezado, un descriptor de 32 por campo, 0x0d y las filas. */
const INICIO = 32 + 2 * 32 + 1;
const FILA = 1 + 11 + 11;

describe('la tabla y el mapa tienen que tener lo mismo', () => {
  const cortada = (d: Uint8Array) => {
    const u = d.slice();
    new DataView(u.buffer).setUint32(4, 1, true); // la tabla declara una sola fila
    return u;
  };
  const borrada = (d: Uint8Array) => {
    const u = d.slice();
    u[INICIO + FILA] = 0x2a; // la segunda fila, marcada como borrada
    return u;
  };

  it('con distinta cantidad, bloquea: no se sabe qué dosis es de cada polígono', async () => {
    const e = { ...(await trabajo(DOS)), lectura: await lecturaDe(DOS, cortada) };
    expect(e.lectura.dbf.filas).toHaveLength(1);
    expect(de(e, 'G08')).toMatchObject({ sev: 'bloquea', resolverEn: 'archivo', vars: { g: 2, f: 1 } });
    expect(puertaDeSalida(e).puede).toBe(false);
  });

  it('con filas borradas, avisa, pide confirmar y dice cuáles son', async () => {
    const e = { ...(await trabajo(DOS)), lectura: await lecturaDe(DOS, borrada) };
    expect(de(e, 'G09')).toMatchObject({ sev: 'advierte', seConfirma: true, registros: [2] });
  });

  it('un archivo sano no dice nada', async () => {
    const e = await trabajo(DOS);
    expect([de(e, 'G08'), de(e, 'G09')]).toEqual([undefined, undefined]);
  });
});

describe('las superposiciones que arma una reparación (P-91)', () => {
  // dos manchones de 6 m a 8 m uno del otro: agrandados a 24 se pisan
  const CERCA: Zona[] = [
    { anillos: [rect(100, 100, 6, 6)], dosis: 80 },
    { anillos: [rect(114, 100, 6, 6)], dosis: 120 },
  ];
  const agrandado = async () => {
    const e = await trabajo(CERCA, { anchoDeTrabajo: 24 });
    return { e, r: aplicar('agrandar-al-ancho', mapaDeTrabajo(e)!, entornoDe(e)) };
  };

  it('se avisan antes de aplicarla', async () => {
    const { e, r } = await agrandado();
    const antes = contextoCon(e, mapaDeTrabajo(e)!)!;
    expect(reglasQueEmpeoran(antes, contextoCon(e, r.mapa, true)!).map((h) => h.id)).toContain('G07');
  });

  it('y aplicada, frenan', async () => {
    const { e, r } = await agrandado();
    expect(de(e, 'G07')).toBeUndefined();
    const despues: Estado = { ...e, mapa: r.mapa, aplicadas: ['agrandar-al-ancho'] };
    expect(de(despues, 'G07')?.sev).toBe('bloquea');
    // y al deshacerla se vuelve a lo del archivo
    expect(de(e, 'G07')).toBeUndefined();
  });
});

it('ninguna regla repite el id de otra', () => {
  const ids = [...REGLAS, ...REGLAS_LIMITE].map((r) => r.id);
  expect(new Set(ids).size).toBe(ids.length);
});
