/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Dibuja la guia completa. Recibe la estructura que arma src/app/guia.ts, no HTML:
   nada de insertar marcado crudo. */
import type { Bloque, Seccion, Trozo } from '../app/guia';

const Trozos = ({ ts }: { ts: readonly Trozo[] }) => (
  <>
    {ts.map((t, i) => (t.t === 'fuerte' ? <strong key={i}>{t.v}</strong> : <span key={i}>{t.v}</span>))}
  </>
);

function Bloques({ bs }: { bs: readonly Bloque[] }) {
  return (
    <>
      {bs.map((b, i) =>
        b.t === 'parrafo' ? (
          <p key={i}>
            <Trozos ts={b.trozos} />
          </p>
        ) : b.numerada ? (
          <ol key={i}>
            {b.items.map((it, j) => (
              <li key={j}>
                <Trozos ts={it} />
              </li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>
                <Trozos ts={it} />
              </li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}

export function GuiaCompleta({
  secciones,
  titulo,
}: {
  secciones: readonly Seccion[];
  titulo: string;
}) {
  return (
    <div class="guia">
      <nav class="guia-indice" aria-label={titulo}>
        <ol>
          {secciones.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.titulo}</a>
            </li>
          ))}
        </ol>
      </nav>
      <div class="guia-texto">
        <h1>{titulo}</h1>
        {secciones.map((s) => (
          <section key={s.id} id={s.id}>
            <h2>{s.titulo}</h2>
            <Bloques bs={s.bloques} />
          </section>
        ))}
      </div>
    </div>
  );
}
