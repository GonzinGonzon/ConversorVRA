/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* @vitest-environment happy-dom */
/* El TASKDATA.XML (D-244). Se parsea la salida de verdad en vez de comparar
   texto: un archivo que no abre es el único error que el monitor no perdona. */
import { describe, expect, it } from 'vitest';
import {
  escribirIsoXml,
  TOPE_ZONAS,
  type OpcionesIsoXml,
  type ZonaParaEscribir,
} from '../src/io/isoxml/escribir';
import { traducir } from '../src/io/isoxml/ddi';
import { decirDato } from '../src/i18n/formato';

/* San Luis: longitud negativa (oeste) y latitud negativa (sur). Elegido así a
   propósito: si alguien da vuelta C y D, con signos distintos salta. */
const LON = -66.3;
const LAT = -33.3;

function cuadro(dlon = 0, lado = 0.001): ZonaParaEscribir['anillos'][number] {
  const x = LON + dlon;
  return [
    [x, LAT],
    [x + lado, LAT],
    [x + lado, LAT + lado],
    [x, LAT + lado],
    [x, LAT], // cierre repetido, como lo trae el shapefile
  ];
}

function opciones(zonas: ZonaParaEscribir[], unidad = 'kg/ha'): OpcionesIsoXml {
  return {
    zonas,
    unidad,
    producto: 'Urea',
    lote: 'Lote 4',
    areaM2: 213_400,
    tarea: 'Fertilizacion variable',
    version: '0.10.0',
    fueraDeZona: null,
  };
}

function doc(xml: string): Document {
  const d = new DOMParser().parseFromString(xml, 'application/xml');
  expect(d.querySelector('parsererror'), 'el XML no parsea').toBeNull();
  return d;
}

function ok(op: OpcionesIsoXml) {
  const r = escribirIsoXml(op);
  if (r.clase !== 'ok') throw new Error(`esperaba ok y vino ${r.clase}`);
  return r;
}

describe('el archivo que sale', () => {
  it('es XML valido y la raiz dice version 3.3 y que lo escribio un FMIS', () => {
    const d = doc(ok(opciones([{ anillos: [cuadro()], dosis: 150 }])).xml);
    const raiz = d.documentElement;
    expect(raiz.tagName).toBe('ISO11783_TaskData');
    expect(raiz.getAttribute('VersionMajor')).toBe('3');
    expect(raiz.getAttribute('VersionMinor')).toBe('3');
    expect(raiz.getAttribute('DataTransferOrigin')).toBe('1');
  });

  it('una zona por poligono, numeradas desde 1 porque el 0 es la de afuera', () => {
    const zonas = [
      { anillos: [cuadro(0)], dosis: 100 },
      { anillos: [cuadro(0.01)], dosis: 150 },
      { anillos: [cuadro(0.02)], dosis: 200 },
    ];
    const d = doc(ok(opciones(zonas)).xml);
    const tzn = [...d.querySelectorAll('TZN')];
    expect(tzn).toHaveLength(3);
    expect(tzn.map((z) => z.getAttribute('A'))).toEqual(['1', '2', '3']);
  });

  it('la latitud va en C y la longitud en D, no al reves', () => {
    const d = doc(ok(opciones([{ anillos: [cuadro()], dosis: 150 }])).xml);
    const p = d.querySelector('PNT');
    expect(Number(p?.getAttribute('C'))).toBeCloseTo(LAT, 6);
    expect(Number(p?.getAttribute('D'))).toBeCloseTo(LON, 6);
  });

  it('no repite el punto de cierre: en ISO-XML el anillo cierra solo', () => {
    const d = doc(ok(opciones([{ anillos: [cuadro()], dosis: 150 }])).xml);
    // el cuadro entra con 5 puntos y tiene que salir con 4
    expect(d.querySelectorAll('PNT')).toHaveLength(4);
  });

  it('la isla sale como anillo interior y el contorno como exterior', () => {
    const z: ZonaParaEscribir = { anillos: [cuadro(), cuadro(0.0002, 0.0002)], dosis: 150 };
    const d = doc(ok(opciones([z])).xml);
    const lsg = [...d.querySelectorAll('LSG')];
    expect(lsg.map((l) => l.getAttribute('A'))).toEqual(['1', '2']);
    expect(d.querySelector('PLN')?.getAttribute('A')).toBe('2'); // 2 = TreatmentZone
  });
});

describe('un registro con varias partes', () => {
  it('sale con una zona por parte, y ninguna queda como agujero de otra', () => {
    const z: ZonaParaEscribir = { anillos: [cuadro(0), cuadro(0.01), cuadro(0.02)], dosis: 150 };
    const d = doc(ok(opciones([z])).xml);
    expect([...d.querySelectorAll('TZN')].map((t) => t.getAttribute('A'))).toEqual(['1', '2', '3']);
    expect([...d.querySelectorAll('LSG')].map((l) => l.getAttribute('A'))).toEqual(['1', '1', '1']);
  });

  it('las partes cuentan para el tope de zonas', () => {
    const anillos = Array.from({ length: TOPE_ZONAS + 1 }, (_, i) => cuadro(i * 0.002));
    const r = escribirIsoXml(opciones([{ anillos, dosis: 100 }]));
    expect(r).toMatchObject({ clase: 'no-entra-en-zonas', cuantas: TOPE_ZONAS + 1 });
  });
});

describe('lo que va afuera de las zonas', () => {
  const una = [{ anillos: [cuadro()], dosis: 150 }];

  it('declarada, sale como zona 0 con su dosis y la tarea la nombra', () => {
    for (const [fueraDeZona, valor] of [[0, '0'], [60, '6000']] as const) {
      const d = doc(ok({ ...opciones(una), fueraDeZona }).xml);
      const cero = d.querySelector('TZN[A="0"]');
      expect(cero?.querySelector('PDV')?.getAttribute('B')).toBe(valor);
      expect(cero?.querySelector('PLN')).toBeNull();
      expect(d.querySelector('TSK')?.getAttribute('H')).toBe('0');
    }
  });

  it('sin declarar, la tarea no nombra una zona que no está en el archivo', () => {
    const d = doc(ok(opciones(una)).xml);
    expect(d.querySelector('TZN[A="0"]')).toBeNull();
    expect(d.querySelector('TSK')?.hasAttribute('H')).toBe(false);
  });
});

describe('la dosis', () => {
  it('va como entero ISOBUS con su DDI en hexadecimal', () => {
    const d = doc(ok(opciones([{ anillos: [cuadro()], dosis: 150 }])).xml);
    const pdv = d.querySelector('PDV');
    expect(pdv?.getAttribute('A')).toBe('0006'); // masa por area
    expect(pdv?.getAttribute('B')).toBe('15000'); // 150 kg/ha
  });

  it('el DDI de pulverizacion es el de volumen', () => {
    const d = doc(ok(opciones([{ anillos: [cuadro()], dosis: 80 }], 'L/ha')).xml);
    expect(d.querySelector('PDV')?.getAttribute('A')).toBe('0001');
  });

  /* El invariante que más importa de todo el archivo: lo que la pantalla del
     equipo muestra tiene que ser lo que se va a aplicar. */
  it('la escala del VPN deshace exactamente la conversion', () => {
    for (const u of ['L/ha', 'kg/ha', 'sem/ha', 't/ha', 'g/ha', 'Ksem/ha', 'mL/ha']) {
      const d = doc(ok(opciones([{ anillos: [cuadro()], dosis: 120 }], u)).xml);
      const escala = Number(d.querySelector('VPN')?.getAttribute('C'));
      const guardado = Number(d.querySelector('PDV')?.getAttribute('B'));
      expect(escala, u).toBeCloseTo(1 / (traducir(u)?.factor ?? 0), 12);
      expect(guardado * escala, `${u} mostrado`).toBeCloseTo(120, 6);
    }
  });
});

describe('lo que no entra se dice', () => {
  it('mas de 254 poligonos no entran: el codigo de zona es de un byte', () => {
    const muchas = Array.from({ length: TOPE_ZONAS + 1 }, (_, i) => ({
      anillos: [cuadro(i * 0.002)],
      dosis: 100,
    }));
    const r = escribirIsoXml(opciones(muchas));
    expect(r.clase).toBe('no-entra-en-zonas');
    if (r.clase === 'no-entra-en-zonas') expect(r.tope).toBe(254);
  });

  it('justo 254 si entran', () => {
    const justas = Array.from({ length: TOPE_ZONAS }, (_, i) => ({
      anillos: [cuadro(i * 0.002)],
      dosis: 100,
    }));
    expect(escribirIsoXml(opciones(justas)).clase).toBe('ok');
  });

  it('una unidad que no se puede traducir no escribe un archivo a medias', () => {
    const r = escribirIsoXml(opciones([{ anillos: [cuadro()], dosis: 5 }], 'sem/m'));
    expect(r.clase).toBe('unidad-sin-traduccion');
  });

  it('sin zonas no sale archivo', () => {
    expect(escribirIsoXml(opciones([])).clase).toBe('sin-zonas');
  });

  /* Antes esa zona se salteaba y el archivo salía con un agujero: el equipo no
     aplicaba nada ahí y en la pantalla del monitor no había cómo notarlo (D-264). */
  it('una dosis que quedaria en cero, o que no entra, frena el archivo entero', () => {
    const buena = { anillos: [cuadro()], dosis: 150 };
    for (const [dosis, dice] of [[2, 'cero'], [1e12, 'rango']] as const) {
      const r = escribirIsoXml(opciones([buena, { anillos: [cuadro(0.01)], dosis }], 'g/ha'));
      expect(r.clase).toBe('dosis-que-no-entra');
      if (r.clase === 'dosis-que-no-entra') expect(decirDato(r.motivo)).toContain(dice);
    }
  });
});

describe('los nombres', () => {
  it('se escapan: un nombre con & o comillas no puede romper el archivo', () => {
    const op = { ...opciones([{ anillos: [cuadro()], dosis: 150 }]), lote: 'Lote "4" & 5' };
    const d = doc(ok(op).xml);
    expect(d.querySelector('PFD')?.getAttribute('C')).toBe('Lote "4" & 5');
  });

  it('se cortan en 32, que es el tope del formato', () => {
    const op = { ...opciones([{ anillos: [cuadro()], dosis: 150 }]), lote: 'L'.repeat(80) };
    const largo = doc(ok(op).xml).querySelector('PFD')?.getAttribute('C') ?? '';
    expect(largo.length).toBeLessThanOrEqual(32);
  });
});
