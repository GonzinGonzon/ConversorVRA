/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* M02: la prescripción partida más fino de lo que el equipo puede seguir.

   El controlador persigue la dosis (docs/01 §5): si las zonas son muy chicas, la
   máquina pasa cambiando de caudal sin llegar al valor de cada una, y lo aplicado
   no es lo que dice el mapa.

   **El umbral es un sustituto.** Lo que de verdad decide es el ancho de trabajo y
   el tiempo de respuesta del controlador, y ningún perfil los declara (regla 6).
   Estas pruebas fijan el comportamiento, no bendicen el número: si Gon cambia
   `zonaChicaHa`, cambian los casos de borde, no la lógica. */

import { describe, expect, it } from 'vitest';
import { REGLAS } from '../src/engine/reglas';
import { opcionesPara } from '../src/engine/reparaciones';
import { CONFIG } from '../src/config/app';

const M02 = REGLAS.find((r) => r.id === 'M02')!;

/** Un cuadrado de la superficie que se pida, en grados cerca del ecuador.

    El anillo va en el sentido que deja el área POSITIVA, que es el que entrega el
    lector: `areaDelRegistro` suma con signo a propósito, para que los huecos
    resten, y el lector normaliza la orientación al abrir el archivo (avisa
    «Algún anillo tenía la orientación al revés»). Con el sentido contrario el
    área sale negativa y toda zona parece chica. */
function cuadradoDe(ha: number) {
  const lado = Math.sqrt(ha * 10_000) / 111_320; // metros a grados
  return [[[0, 0], [0, lado], [lado, lado], [lado, 0], [0, 0]]];
}

const con = (zonas: { ha: number; dosis: number }[]) =>
  ({
    unidad: 'L/ha',
    indiceProducto: 0,
    cifras: {
      porProducto: [{ repartoDosis: new Map(zonas.map((z) => [z.dosis, z.ha])) }],
    },
    mapa: {
      registros: zonas.map((z, i) => ({ numero: i + 1, anillos: cuadradoDe(z.ha), atributos: {} })),
      dosis: zonas.map((z) => [z.dosis]),
    },
  }) as never;

const hallazgo = (zonas: { ha: number; dosis: number }[]) => M02.evaluar(con(zonas)).hallazgos?.[0];

const CHICA = CONFIG.zonaChicaHa / 2;
const GRANDE = CONFIG.zonaChicaHa * 10;

describe('M02, zonas más chicas de lo que el equipo sigue', () => {
  it('un mapa de zonas grandes no dice nada', () => {
    expect(
      hallazgo([{ ha: GRANDE, dosis: 1 }, { ha: GRANDE, dosis: 2 }, { ha: GRANDE, dosis: 3 }]),
    ).toBeUndefined();
  });

  it('avisa cuando casi todo está en zonas chicas con dosis distintas', () => {
    const h = hallazgo([
      { ha: CHICA, dosis: 1 }, { ha: CHICA, dosis: 2 }, { ha: CHICA, dosis: 3 },
    ]);
    expect(h?.sev).toBe('advierte');
    expect(h?.detalle).toBe('rM02D');
    expect(h?.vars).toMatchObject({ n: 3, total: 3, dosis: 3, pct: { n: 100, u: '%' } });
  });

  /* El problema es el CAMBIO de dosis, no el tamaño: si todas las zonas chicas
     llevan el mismo valor, el equipo entra, se queda ahí y sale. */
  it('zonas chicas pero todas con la misma dosis: no avisa', () => {
    expect(
      hallazgo([{ ha: CHICA, dosis: 1 }, { ha: CHICA, dosis: 1 }, { ha: GRANDE, dosis: 2 }]),
    ).toBeUndefined();
  });

  it('con una sola dosis en todo el mapa tampoco', () => {
    expect(hallazgo([{ ha: CHICA, dosis: 1 }, { ha: CHICA, dosis: 1 }])).toBeUndefined();
  });

  /* Unos pocos retazos no son este problema: de eso se ocupa «eliminar
     fragmentos mínimos». M02 habla cuando la estructura entera es fina. */
  it('unas pocas zonas chicas entre zonas grandes: no avisa', () => {
    const zonas = [
      { ha: GRANDE, dosis: 1 }, { ha: GRANDE, dosis: 2 }, { ha: GRANDE, dosis: 3 },
      { ha: CHICA, dosis: 1 }, { ha: CHICA, dosis: 2 },
    ];
    expect(hallazgo(zonas)).toBeUndefined();
  });

  it('advierte, nunca bloquea, y manda a reparaciones', () => {
    const h = hallazgo([1, 2, 3, 4].map((dosis) => ({ ha: CHICA, dosis })));
    expect(h?.sev).toBe('advierte');
    expect(h?.resolverEn).toBe('reparaciones');
    expect(h?.seConfirma).toBe(true);
    // y ahí están las tres opciones de reducir dosis (D-267: antes quedaba vacía)
    expect(opcionesPara(['M02'], {} as never)).toHaveLength(3);
  });

  it('con tres dosis o menos no hay nada que reducir: avisa sin mandar a ningún lado', () => {
    const h = hallazgo([1, 2, 3].map((dosis) => ({ ha: CHICA, dosis })));
    expect(h?.sev).toBe('advierte');
    expect(h?.resolverEn).toBeUndefined();
  });

  it('un mapa vacío no rompe', () => {
    expect(() => hallazgo([])).not.toThrow();
    expect(hallazgo([])).toBeUndefined();
  });
});
