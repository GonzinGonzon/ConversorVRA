/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Paso 2: cargar la prescripción.

   Acá el archivo se lee de verdad (M2). Todo pasa en el dispositivo: el <input> y
   el arrastrar y soltar entregan los bytes y de ahí no salen. No hay subida.

   TODO(P-14): v0.1 acepta solo shapefile, suelto o en .zip. GeoJSON queda como
   candidato a v0.2 y falta que Gon lo confirme. */

import { useRef, useState } from 'preact/hooks';
import { Banda } from '../../ui/Banda';
import { VistaPrevia, clasificar, cortesDe } from '../../ui/VistaPrevia';
import { decir, entero, hectareas } from '../../i18n/formato';
import { huellaCorta } from '../../io/huella';
import { hectareasPorDosis, resumirColumna } from '../../io/leer';
import { cargarArchivos, cargarEjemplo, paraOtroArchivo } from '../cargar';
import { productosDe } from '../auditoria';
import { registrarDecision } from '../bitacora-app';
import { PreguntaL02, RecuadroLimite, SinLimite } from '../../ui/LimiteDelLote';
import { describir, esWgs84, type Crs } from '../../io/prj';
import type { Props } from './tipos';

export function Archivo(props: Props) {
  const { e, set, t, idioma } = props;
  const [arrastrando, setArrastrando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  /* La lectura vive en `cargar.ts`: la portada también la usa, y el ejemplo tiene
     que pasar por el mismo camino que un archivo de verdad (D-161). */
  const desdeInput = (archivos: FileList | null) => {
    if (!archivos || archivos.length === 0) return;
    void cargarArchivos(e, set, [...archivos]);
  };

  const usarEjemplo = () => void cargarEjemplo(e, set);

  return (
    <>
      <div>
        <h1>{t('aTitle')}</h1>
        <p>{t('aLead')}</p>
      </div>

      {/* Se retomo lo declarado de la vez anterior (`sesion.ts`). Va antes que todo
          lo demas: explica por que el equipo y los numeros estan puestos y el
          archivo no. Se va sola cuando el archivo entra. */}
      {e.retomada && !e.lectura ? (
        <Banda sev="informa" rotulo={t('retomadaT')}>{t('retomadaD')}</Banda>
      ) : null}

      {e.leyendo ? <p aria-live="polite">{t('arcLeyendo')}</p> : null}

      {e.errorArchivo ? (
        <Banda sev="bloquea" rotulo={t('arcErrorT')}>
          {decir(e.errorArchivo.mensaje, t, idioma)}
          {e.errorArchivo.detalle ? <div>{decir(e.errorArchivo.detalle, t, idioma)}</div> : null}
        </Banda>
      ) : null}

      {e.lectura ? (
        <>
          <Leido {...props} />
          {/* El limite va DEBAJO de la prescripcion y es mas chico: es opcional
              (docs/06 9). Sin el, no se muestra un error sino que significa. */}
          <RecuadroLimite {...props} />
          <PreguntaL02 {...props} />
          {e.limite.clase === 'no-cargado' ? <SinLimite t={t} /> : null}
        </>
      ) : (
        <div
          class="soltar"
          data-arrastrando={arrastrando ? 'si' : undefined}
          onDragOver={(ev) => {
            ev.preventDefault();
            setArrastrando(true);
          }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(ev) => {
            ev.preventDefault();
            setArrastrando(false);
            desdeInput(ev.dataTransfer?.files ?? null);
          }}
        >
          <strong>{t('dropT')}</strong>
          <p class="apoyo">{t('dropD')}</p>
          <div class="fila">
            <button type="button" data-primario onClick={() => entrada.current?.click()}>
              {t('choose')}
            </button>
            <button type="button" onClick={usarEjemplo}>
              {t('sample')}
            </button>
          </div>
          <input
            ref={entrada}
            type="file"
            multiple
            accept=".shp,.shx,.dbf,.prj,.cpg,.zip"
            class="solo-lectores"
            onChange={(ev) => {
              desdeInput(ev.currentTarget.files);
              ev.currentTarget.value = ''; // si no, volver a elegir el mismo no avisa
            }}
          />
          <p class="apoyo">{t('dropHint')}</p>
        </div>
      )}
    </>
  );
}

function Leido({ e, set, t, idioma }: Props) {
  const l = e.lectura;
  /* El mapa es uno solo, así que la rampa muestra un producto por vez. Con dos,
     se elige cuál: pintar siempre el primero y no decirlo haría creer que la
     fertilización está donde está la semilla (D-130). */
  const productos = productosDe(e);
  const [verProducto, setVerProducto] = useState(0);
  const p = productos[Math.min(verProducto, productos.length - 1)] ?? productos[0];
  if (!l || !p) return null;

  const resumen = p.columna && l.dbf.campos.some((c) => c.nombre === p.columna)
    ? resumirColumna(l, p.columna)
    : null;
  const porDosis = resumen ? hectareasPorDosis(l, resumen) : [];
  const { cortes, metodo } = cortesDe(resumen?.distintos ?? []);
  const clases = clasificar(resumen?.valores ?? l.shp.registros.map(() => null), cortes);

  return (
    <>
      <section>
        <h2>{t('readT')}</h2>
        <table class="datos">
          <tbody>
            <Fila k={t('fFormat')} v={`Shapefile · ${l.conjunto.base}`} />
            <Fila k={t('fCrs')} v={decir(l.crsTexto, t, idioma)} />
            <Fila k={t('fRegs')} v={entero(l.shp.registros.length, idioma)} />
            <Fila k={t('fCols')} v={entero(l.dbf.campos.length, idioma)} />
            <Fila k={t('fArea')} v={`${hectareas(l.hectareasTotales, idioma)} ha`} />
            {resumen ? <Fila k={t('fDoses')} v={entero(resumen.distintos.length, idioma)} /> : null}
          </tbody>
        </table>

        {/* Un anillo que se cruza a sí mismo no tiene una superficie definida: la
            fórmula del área cancela el lóbulo cruzado. En un archivo real de Gon
            la diferencia entre el número del archivo y el de la geometría
            arreglada era de 6,4 ha sobre 57. El número se muestra igual, pero no
            puede mostrarse como si fuera firme. */}
        {l.problemas.some((p) => p.clase === 'autointerseccion') ? (
          <p class="apoyo">{t('fAreaCruce')}</p>
        ) : null}

        <details class="huellas">
          <summary>{t('hashLab')}</summary>
          <table class="datos">
            <tbody>
              {Object.entries(l.huellas).map(([ext, h]) => (
                <tr key={ext}>
                  <th scope="row">.{ext}</th>
                  <td class="cifra" title={h}>
                    {huellaCorta(h as string)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>

        <div class="fila">
          <button
            type="button"
            onClick={() =>
              set({ ...paraOtroArchivo(e), lectura: null, errorArchivo: null, crsDeclarado: null })
            }
          >
            {t('changeFile')}
          </button>
        </div>
      </section>

      {l.crs.clase === 'sin-prj' ? <DeclararCrs e={e} set={set} t={t} /> : null}

      {l.avisos.length > 0 ? (
        <section>
          <h2>{t('arcAvisosT')}</h2>
          <ul class="avisos">
            {l.avisos.map((a, i) => (
              <li key={i}>{decir(a, t, idioma)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {l.problemas.length > 0 ? (
        <section>
          <Banda sev="bloquea" rotulo={t('arcGeoT')}>
            {t('arcGeoD', {
              n: new Set(l.problemas.map((p) => p.registro)).size,
              tot: l.shp.registros.length,
            })}
          </Banda>
          <ul class="avisos">
            {l.problemas.slice(0, 12).map((p, i) => (
              <li key={i}>
                #{p.registro}: {decir(p.detalle, t, idioma)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {l.caja ? (
        <section>
          {productos.length > 1 ? (
            <fieldset class="grupo">
              <legend>{t('prevProd')}</legend>
              <div class="fila">
                {productos.map((x, i) => (
                  <button
                    key={x.columna}
                    type="button"
                    aria-pressed={x === p}
                    onClick={() => setVerProducto(i)}
                  >
                    {x.columna}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <VistaPrevia
            lectura={l}
            clases={clases}
            porDosis={porDosis}
            unidad={p.unidad}
            metodo={metodo}
            t={t}
            idioma={idioma}
            {...(e.limite.clase === 'cargado' ? { limite: capasDelLimite(e.limite) } : {})}
          />
        </section>
      ) : null}
    </>
  );
}

/* La app nunca adivina el sistema de coordenadas (regla G02 y regla 5 del
   proyecto). Si falta el .prj, lo declara la persona y queda registrado en el
   informe como declarado a mano. La única opción que se ofrece es WGS84, que es lo
   que piden los equipos de v0.1: no se ofrece una lista de la que elegir a ojo. */
type Declarado = Extract<Crs, { clase: 'declarado' }>;

function DeclararCrs({ e, set, t }: Pick<Props, 'e' | 'set' | 't'>) {
  const declarado = e.crsDeclarado;

  const elegir = (crs: Declarado | null) => {
    const efectivo: Crs = crs ?? { clase: 'sin-prj' };
    /* Declarar el sistema de coordenadas a mano es una decisión y queda registrada:
       el informe tiene que poder decir que no vino del archivo (regla G02). */
    if (crs) {
      void registrarDecision(e, set, {
        tipo: 'valor-declarado',
        sobre: 'G02',
        detalle: `${t('fCrs')}: ${crs.nombre}${crs.epsg ? ` (EPSG:${crs.epsg})` : ''}`,
      });
    }
    set({
      crsDeclarado: crs,
      ...(e.lectura
        ? {
            lectura: {
              ...e.lectura,
              crs: efectivo,
              crsTexto: describir(efectivo),
              esWgs84: esWgs84(efectivo),
            },
          }
        : {}),
    });
  };

  return (
    <section class="tarjeta">
      <h3>{t('crsFaltaT')}</h3>
      <p>{t('crsFaltaD')}</p>
      <div class="fila">
        <button
          type="button"
          aria-pressed={declarado !== null}
          onClick={() => elegir({ clase: 'declarado', nombre: 'WGS 84', epsg: 4326 })}
        >
          {t('crsWgs')}
        </button>
        <button type="button" aria-pressed={declarado === null} onClick={() => elegir(null)}>
          {t('crsSinSaber')}
        </button>
      </div>
      <p class="apoyo">{declarado ? t('crsManoNota') : t('crsSinSaberD')}</p>
    </section>
  );
}

/* Antes de responder L02 todavia no se sabe que es lote y que es exclusion, pero
   el contorno se dibuja igual: verlo en el mapa es justo lo que ayuda a contestar
   la pregunta. Los huecos ya son exclusiones sin preguntar. */
function capasDelLimite(l: Extract<Props['e']['limite'], { clase: 'cargado' }>) {
  const crs = l.leido.crs;
  if (l.respuesta) return { lotes: l.lotes, exclusiones: l.exclusiones, crs };
  return {
    crs,
    lotes: l.leido.poligonos,
    exclusiones: l.leido.poligonos.flatMap((p) =>
      p.huecos.map((h) => ({ n: p.n, exterior: h, huecos: [], nombre: p.nombre })),
    ),
  };
}

function Fila({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <th scope="row">{k}</th>
      <td class="cifra">{v}</td>
    </tr>
  );
}
