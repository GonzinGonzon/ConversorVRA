/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Severidad, en dos formas. Cuatro niveles con la misma estructura: qué pasó, por
   qué importa y qué hacer (docs/02). El color nunca va solo: ícono + texto siempre
   (regla 9 del proyecto).

   **Banda**: relleno de color, para UN aviso suelto en medio de otra cosa —el
   archivo que no se pudo leer, la reparación que empeora otra regla—. Ahí el
   relleno es lo que hace que no se pase por alto.

   **Ficha**: el mismo lenguaje en una lista. En Revisión hay hasta nueve seguidos
   y nueve rellenos a todo el ancho son una pared en la que la severidad se pierde,
   que es justo lo contrario de lo que el relleno busca. Ahí el color va en un
   filete a la izquierda y lo que salta es el texto, agrupado por severidad
   (D-158). El ícono queda del color del texto a propósito: el amarillo sobre el
   panel claro no llega a 3:1 y un ícono que casi no se ve es peor que uno igual a
   los demás. El que distingue la severidad sin color es la forma del ícono, y
   arriba de cada grupo está escrita la palabra. */
import { Advierte, Bloquea, Informa, Listo } from './iconos';

export type Severidad = 'bloquea' | 'advierte' | 'informa' | 'listo';

const ICONO = {
  bloquea: Bloquea,
  advierte: Advierte,
  informa: Informa,
  listo: Listo,
} as const;

export function Banda(props: { sev: Severidad; rotulo: string; children?: preact.ComponentChildren }) {
  const Icono = ICONO[props.sev];
  return (
    <div class="banda" data-sev={props.sev} role="group" aria-label={props.rotulo}>
      <Icono style={{ width: 20, height: 20, marginTop: 2 }} />
      <div>
        <strong>{props.rotulo}</strong>
        {props.children ? <div>{props.children}</div> : null}
      </div>
    </div>
  );
}

/** Un hallazgo dentro de una lista: ícono, título, etiquetas, y abajo lo que se
    puede hacer con él.

    Es un `<li>`: va adentro de un `<ul>`, así el lector de pantalla cuenta cuántos
    hay. Las acciones van ADENTRO de la ficha y no sueltas abajo, que es de donde
    salía que un botón quedara más cerca del hallazgo siguiente que del suyo. */
export function Ficha(props: {
  sev: Severidad;
  rotulo: string;
  etiquetas?: readonly string[];
  children?: preact.ComponentChildren;
}) {
  const Icono = ICONO[props.sev];
  return (
    <li class="hallazgo" data-sev={props.sev}>
      <div class="hallazgo-cab">
        <Icono style={{ width: 20, height: 20, marginTop: 2 }} />
        <div>
          <strong>{props.rotulo}</strong>
          {(props.etiquetas ?? []).map((x) => (
            <span key={x} class="etiqueta">
              {x}
            </span>
          ))}
        </div>
      </div>
      {props.children}
    </li>
  );
}
