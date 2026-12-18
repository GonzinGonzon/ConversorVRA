/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Saltear un bloqueo en modo experto tiene que dejar seguir (D-214).

   `salteados` existía desde siempre pero solo lo miraba una regla (P04): nadie lo
   tenía en cuenta al contar los bloqueos, así que el hallazgo salteado seguía
   contando y el botón de seguir quedaba apagado. El modo experto no servía para
   lo único que hace. */

import { describe, expect, it } from 'vitest';
import { bloqueos, bloqueosQueFrenan } from '../src/engine/motor';
import { motivoBloqueo, ESTADO_INICIAL, type Estado } from '../src/app/flujo';
import type { Hallazgo } from '../src/engine/contexto';

const bloqueo = (id: string): Hallazgo =>
  ({ id, sev: 'bloquea', titulo: 'x', detalle: 'y', seConfirma: false }) as unknown as Hallazgo;

describe('saltear un bloqueo en modo experto', () => {
  const hallazgos = [bloqueo('G07'), bloqueo('P04')];

  it('el hallazgo NO desaparece de la auditoría', () => {
    /* El informe lo tiene que seguir mostrando: saltearlo es una decisión, no una
       desaparición. */
    expect(bloqueos(hallazgos)).toHaveLength(2);
    expect(bloqueos(hallazgos).map((h) => h.id)).toContain('G07');
  });

  it('pero deja de frenar el paso', () => {
    expect(bloqueosQueFrenan(hallazgos, new Set())).toHaveLength(2);
    expect(bloqueosQueFrenan(hallazgos, new Set(['G07']))).toHaveLength(1);
    expect(bloqueosQueFrenan(hallazgos, new Set(['G07', 'P04']))).toHaveLength(0);
  });

  it('con todos salteados, el botón de seguir se habilita', () => {
    const e: Estado = { ...ESTADO_INICIAL, pantalla: 'reparaciones' };
    expect(motivoBloqueo(e, bloqueosQueFrenan(hallazgos, new Set()).length > 0)).toBe('h5');
    const todos = new Set(['G07', 'P04']);
    expect(motivoBloqueo(e, bloqueosQueFrenan(hallazgos, todos).length > 0)).toBeNull();
  });

  it('saltear uno solo de dos no alcanza', () => {
    const e: Estado = { ...ESTADO_INICIAL, pantalla: 'reparaciones' };
    const uno = new Set(['G07']);
    expect(motivoBloqueo(e, bloqueosQueFrenan(hallazgos, uno).length > 0)).toBe('h5');
  });
});

describe('no ofrecer una reparación que no puede arreglar el bloqueo', () => {
  it('«unir los de igual dosis» no sale si todos los solapes son de dosis distinta', async () => {
    const { opcionesPara } = await import('../src/engine/reparaciones');
    const base = { perfil: null, toleranciaTecnica: 0, toleranciaSimplificacion: 0, fragmentoMinimoHa: 0 };
    /* El caso real: recortar al límite dejó 27 solapes, los 27 de dosis distinta.
       Unir los de igual dosis cambia la forma del mapa y el bloqueo queda igual:
       la persona apretaba y no pasaba nada (D-214). */
    const sinIguales = opcionesPara(['G07'], { ...base, solapesIguales: 0 } as never);
    expect(sinIguales.map((o) => o.id)).not.toContain('unir-solapados');

    const conIguales = opcionesPara(['G07'], { ...base, solapesIguales: 3 } as never);
    expect(conIguales.map((o) => o.id)).toContain('unir-solapados');
  });

  it('mientras no se sabe, tampoco se ofrece', async () => {
    const { opcionesPara } = await import('../src/engine/reparaciones');
    const base = { perfil: null, toleranciaTecnica: 0, toleranciaSimplificacion: 0, fragmentoMinimoHa: 0 };
    expect(opcionesPara(['G07'], base as never).map((o) => o.id)).not.toContain('unir-solapados');
  });
});
