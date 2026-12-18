/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El vértice que cae justo sobre el borde del otro anillo (D-215).

   `clasificarPorContencion` probaba la contención con EL PRIMER VÉRTICE del
   anillo. Un punto justo sobre el borde no está ni adentro ni afuera, y el conteo
   de cruces decide por azar según de qué lado cayó el redondeo.

   No es un caso raro. Cuando «recortar al límite» parte un polígono, los huecos
   quedan con vértices exactamente sobre el exterior. Con el archivo real de un
   cliente eso promovía 9 huecos de un polígono de 229 anillos a exteriores: los
   huecos se rellenaban y se comían los polígonos de OTRA DOSIS que vivían adentro.
   Resultado: el conversor le creaba 27 solapes (942 m²) a un archivo que había
   llegado limpio, lo bloqueaba por eso, y le decía que lo arreglara en su SIG. */

import { describe, expect, it } from 'vitest';
import { clasificarPorContencion } from '../src/io/limite/contencion';
import type { Anillo } from '../src/io/shp';

const cuadrado = (x0: number, y0: number, x1: number, y1: number): Anillo =>
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] as Anillo;

describe('contención cuando los vértices tocan el borde', () => {
  it('un hueco cuyo primer vértice está SOBRE el exterior sigue siendo hueco', () => {
    /* El hueco arranca en (0,2), que es un punto exacto del lado izquierdo del
       exterior. Ese era el caso que se clasificaba al azar. */
    const exterior = cuadrado(0, 0, 10, 10);
    const hueco: Anillo = [[0, 2], [4, 2], [4, 6], [0, 6], [0, 2]] as Anillo;
    const c = clasificarPorContencion([exterior, hueco]);
    expect(c.poligonos).toHaveLength(1);
    expect(c.poligonos[0]!.huecos).toHaveLength(1);
  });

  it('un hueco con TODO un lado pegado al exterior sigue siendo hueco', () => {
    const exterior = cuadrado(0, 0, 10, 10);
    const hueco: Anillo = [[0, 0], [3, 0], [3, 3], [0, 3], [0, 0]] as Anillo;
    const c = clasificarPorContencion([exterior, hueco]);
    expect(c.poligonos).toHaveLength(1);
    expect(c.poligonos[0]!.huecos).toHaveLength(1);
  });

  it('dos cuadrados que comparten un lado son DOS polígonos, no uno con hueco', () => {
    const a = cuadrado(0, 0, 5, 5);
    const b = cuadrado(5, 0, 10, 5);
    expect(clasificarPorContencion([a, b]).poligonos).toHaveLength(2);
  });

  it('un anillo repetido no se toma como hueco de sí mismo', () => {
    const a = cuadrado(0, 0, 5, 5);
    expect(clasificarPorContencion([a, cuadrado(0, 0, 5, 5)]).poligonos).toHaveLength(2);
  });

  it('lo de siempre sigue andando: hueco bien adentro', () => {
    const c = clasificarPorContencion([cuadrado(0, 0, 10, 10), cuadrado(2, 2, 4, 4)]);
    expect(c.poligonos).toHaveLength(1);
    expect(c.poligonos[0]!.huecos).toHaveLength(1);
  });

  it('y un polígono adentro de un hueco es un polígono aparte', () => {
    const c = clasificarPorContencion([
      cuadrado(0, 0, 10, 10), cuadrado(2, 2, 8, 8), cuadrado(3, 3, 7, 7),
    ]);
    expect(c.poligonos).toHaveLength(2);
  });
});
