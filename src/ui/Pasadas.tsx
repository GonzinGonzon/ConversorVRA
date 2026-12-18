/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* El indicador de avance: pasadas de una maquina sobre un lote (docs/02).
   Lineas paralelas, una por paso, y un marcador que avanza por la linea activa.
   Al exportar llega al final de la ultima pasada. Es el unico movimiento de autor
   del proyecto; con "reducir movimiento" el marcador salta sin transicion
   (la regla global esta en design/tokens.css). */

type Props = {
  /** Cuantos pasos hay en total. */
  total: number;
  /** Paso actual, base 1. 0 = todavia en la portada. */
  actual: number;
  /** Texto accesible del conjunto. */
  rotulo: string;
};

export function Pasadas({ total, actual, rotulo }: Props) {
  const alto = total * 7 + 4;
  return (
    <svg
      class="pasadas"
      viewBox={`0 0 100 ${alto}`}
      width="120"
      height={alto}
      preserveAspectRatio="none"
      role="img"
      aria-label={rotulo}
    >
      {Array.from({ length: total }, (_, i) => {
        const paso = i + 1;
        const y = i * 7 + 4;
        const hecha = paso < actual;
        const activa = paso === actual;
        // las pasadas van en zigzag, como una maquina que vuelve: la impar de
        // izquierda a derecha y la par al reves
        const haciaLaDerecha = i % 2 === 0;
        return (
          <g key={paso}>
            <line x1="2" y1={y} x2="98" y2={y} class="pasadas-fondo" />
            {(hecha || activa) && (
              <line
                x1={haciaLaDerecha ? 2 : 98}
                y1={y}
                x2={haciaLaDerecha ? (hecha ? 98 : 62) : hecha ? 2 : 38}
                y2={y}
                class="pasadas-hecha"
              />
            )}
            {activa && (
              <circle cx={haciaLaDerecha ? 62 : 38} cy={y} r="2.6" class="pasadas-marcador" />
            )}
          </g>
        );
      })}
    </svg>
  );
}
