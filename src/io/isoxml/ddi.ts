/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* De nuestra unidad al número que entiende un ISOBUS (D-244).

   Acá está el riesgo entero de ISO-XML, y no está en la geometría. El formato NO
   guarda «150 kg/ha»: guarda un entero en SU unidad canónica, dividido por su
   resolución. Un error en esta tabla no se ve en pantalla, no rompe ninguna
   prueba de geometría y sale al lote como una dosis cien o diez mil veces mayor.
   Por eso esta tabla va con fuente dato por dato y con prueba propia por unidad.

   Las cuatro entradas salen del registro oficial ISO 11783-11 (isobus.net,
   listado de DD Entities, leído el 21-12-2026):

   | DDI | Nombre                                   | Unidad  | Resolución |
   |-----|------------------------------------------|---------|------------|
   |   1 | Setpoint Volume Per Area Application Rate| mm³/m²  | 0,01       |
   |   6 | Setpoint Mass Per Area Application Rate  | mg/m²   | 1          |
   |  11 | Setpoint Count Per Area Application Rate | /m²     | 0,001      |
   |  16 | Setpoint Spacing Application Rate        | mm      | 1          |

   La resolución es la parte que casi se me pasa: la de volumen es 0,01 y no 1,
   así que el factor de L/ha es 10.000 y no 100. Un litro por hectárea son
   100 mm³/m², y cada paso del entero vale 0,01 mm³/m². */
import { unidadPorId } from '../../config/unidades';

/** Lo que hay que saber para escribir una dosis en el XML. */
export type Traduccion = {
  /** El número del diccionario de datos ISOBUS. */
  ddi: number;
  /** Por cuánto se multiplica nuestra dosis para llegar al entero guardado. */
  factor: number;
  /** La unidad canónica, para el VPN y para que el informe lo pueda decir. */
  canonica: string;
  /** Cuánto vale un paso del entero, en la unidad canónica. */
  resolucion: number;
};

/* 1 L = 1.000.000 mm³ y 1 ha = 10.000 m², así que 1 L/ha = 100 mm³/m².
   Dividido la resolución de 0,01 da 10.000. Los demás salen igual. */
const TABLA: Record<string, Traduccion> = {
  'L/ha': { ddi: 1, factor: 10_000, canonica: 'mm³/m²', resolucion: 0.01 },
  'mL/ha': { ddi: 1, factor: 10, canonica: 'mm³/m²', resolucion: 0.01 },
  'g/ha': { ddi: 6, factor: 0.1, canonica: 'mg/m²', resolucion: 1 },
  'kg/ha': { ddi: 6, factor: 100, canonica: 'mg/m²', resolucion: 1 },
  't/ha': { ddi: 6, factor: 100_000, canonica: 'mg/m²', resolucion: 1 },
  'sem/ha': { ddi: 11, factor: 0.1, canonica: '/m²', resolucion: 0.001 },
  'Ksem/ha': { ddi: 11, factor: 100, canonica: '/m²', resolucion: 0.001 },
};

/** El tope del rango que declara el diccionario para estos DDI. */
export const TOPE_ISOBUS = 2_147_483_647;

/** La traducción de una unidad, o null si no se puede expresar.

    `sem/m` queda AFUERA a propósito, y no por falta de DDI: existe el 16, que es
    espaciamiento en milímetros. El problema es que pasar de «semillas por metro»
    a «milímetros entre semillas» es una inversión, 1000 / dosis, y eso convierte
    un mapa de dosis en un mapa de geometría. Si eso es lo que la persona quiere es
    una decisión agronómica suya, no una conversión que yo haga callado. Además
    ningún equipo ISOBUS del catálogo usa esa unidad: la usa el Cuffia, que no es
    ISOBUS y sale por shapefile. */
export function traducir(unidad: string): Traduccion | null {
  return TABLA[unidad] ?? null;
}

export type Convertido =
  | { clase: 'ok'; valor: number }
  | { clase: 'sin-traduccion' }
  | { clase: 'no-entra'; valor: number }
  | { clase: 'se-redondea-a-cero' };

/** Nuestra dosis al entero que va en el PDV.

    Devuelve el caso en vez de tirar o de redondear callado, porque cada uno se
    cuenta distinto arriba. Que una dosis chica en g/ha caiga a cero importa: el
    equipo no aplicaría nada ahí, y eso tiene que decirse antes de ir al lote. */
export function aEnteroIsobus(dosis: number, unidad: string): Convertido {
  const t = traducir(unidad);
  if (!t) return { clase: 'sin-traduccion' };

  /* El múltiplo de la unidad ya viene aplicado en el factor de la tabla (Ksem/ha
     lleva el x1000 adentro), así que acá NO se vuelve a multiplicar. Se comprueba
     para que un cambio en la lista de unidades no pase desapercibido. */
  const u = unidadPorId(unidad);
  if (!u || u.por !== 'ha') return { clase: 'sin-traduccion' };

  const crudo = dosis * t.factor;
  const valor = Math.round(crudo);
  if (!Number.isFinite(valor) || Math.abs(valor) > TOPE_ISOBUS) {
    return { clase: 'no-entra', valor: crudo };
  }
  if (valor === 0 && dosis > 0) return { clase: 'se-redondea-a-cero' };
  return { clase: 'ok', valor };
}
