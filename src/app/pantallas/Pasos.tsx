/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Los pasos del flujo, menos Archivo, que tiene su propio archivo.
   Los hallazgos salen del motor de reglas (src/engine/), no de acá. */
import { useEffect, useState } from 'preact/hooks';
import { bajar, entregar, loQueVaAPasar, type Resultado } from '../destinos';
import { generarSalida, type Salida } from '../exportacion';
import { HojaDePrueba } from '../../ui/HojaDePrueba';
import { huellaCorta } from '../../io/huella';
import { Banda, Ficha } from '../../ui/Banda';
import {
  huboBloqueosSalteados,
  huboOtroEquipo,
  revisarCadena,
  seUsoModoExperto,
  type Rotura,
} from '../../engine/bitacora';
import { CLAVE_TIPO, registrarDecision } from '../bitacora-app';
import { DONDE_SE_RESUELVE, paraOtroEquipo, paraOtroTrabajo } from '../flujo';
import { frenanElLimite, puertaDeSalida } from '../puerta';
import type { Paso } from '../flujo';
import type { Clave } from '../../i18n/index';
import { CLAVE_SELLO, CLAVE_SELLO_DESC, Sello } from '../../ui/Sello';
import { CLAVE_CAMPO, sobreLegible } from '../../report/etiquetas';
import { huellaDePerfil, selloVisible } from '../../profiles/verificacion';
import { nombreDeLaPropuesta, propuestaComoMarkdown } from '../../profiles/propuesta';
import { cobertura } from '../../engine/cobertura';
import { CORREO_DE_REPORTES } from '../../config/espinal';
import { ESPINAL } from '../../config/espinal';
import { Afuera } from '../../ui/Afuera';
import {
  decir,
  dosis as fDosis,
  entero,
  factor as fFactor,
  fechaHora,
  hectareas,
  medidasLegibles,
  porcentajeCorto,
} from '../../i18n/formato';
import {
  auditoriaDe,
  hectareasActuales,
  mapaDeTrabajo,
  perfilDe,
  poligonosActuales,
  porConfirmar,
  pareceIdentificador,
  haceFaltaElSurco,
  productosDe,
  productosDeclaradosDe,
  dosisMinima,
  resumenDeColumna,
  repartoDe,
  totalDeProductoDe,
} from '../auditoria';
import type { Producto } from '../../engine/contexto';
import { nombreDe, perfilesPorTipo } from '../../profiles/cargar';
import { revisarGeometria } from '../../io/geometria';
import { clasificar, cortesDe, VistaPrevia } from '../../ui/VistaPrevia';
import { EquipoPropio } from './EquipoPropio';
import { CONFIG, NOMBRE, VERSION } from '../../config/app';
import {
  baseDe,
  CLAVE_TAREA,
  esPorDistancia,
  unidadesDe,
  type Operacion,
} from '../../config/unidades';

/** Cómo se llama el total según lo que se esté aplicando (P-38). Sale de la tarea
    que declaró la persona, no de la unidad: ver `sirveParaLaTarea` (D-234). */
const claveDelTotal = (op: Operacion, clase: 'mezcla' | 'producto') => {
  if (op === 'siembra') return 'bTotSem' as const;
  if (op === 'fertilizacion') return 'bTotProd' as const;
  return clase === 'mezcla' ? ('bTotMix' as const) : ('bTotProd' as const);
};

import { dichoDe } from '../../i18n/error';
import type { Dicho, Idioma } from '../../i18n/index';
import type { Props, T } from './tipos';

function Fila({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <th scope="row">{k}</th>
      <td class="cifra">{v}</td>
    </tr>
  );
}

/* --- 1 Equipo --- */
export function Equipo(props: Props) {
  const { e, set, t, idioma } = props;
  const tipos = [
    ['maquina', 'tMachine'],
    ['dron', 'tDrone'],
    ['avion', 'tPlane'],
  ] as const;
  const eq = perfilDe(e);
  // el tipo del flujo usa «maquina» y el perfil «monitor»: es el mismo equipo
  const delTipo = e.tipo === 'maquina' ? perfilesPorTipo('monitor') : e.tipo === 'dron' ? perfilesPorTipo('dron') : [];
  /* El perfil propio entra en la misma lista que los del repositorio: una vez
     armado se elige igual que cualquier otro, con su sello, que es «documentado». */
  const propioDelTipo =
    e.perfilPropio && e.perfilPropio.tipo === (e.tipo === 'dron' ? 'dron' : e.tipo === 'avion' ? 'avion' : 'monitor')
      ? [e.perfilPropio]
      : [];
  const lista = [...delTipo, ...propioDelTipo];
  /* El sello es el del perfil y la app no lo toca: una prueba hecha con un
     firmware vale mientras no haya un antecedente que la contradiga. Lo que sí se
     dice es con qué versión se probó y si la declarada es otra. */
  const visible = eq ? selloVisible(eq, { firmware: e.firmware }) : null;
  const cob = cobertura(eq, e.tarea);
  const requisitos = eq?.requisitosExternos ?? [];

  return (
    <>
      <div>
        <h1>{t('eTitle')}</h1>
        <p>{t('eLead')}</p>
        {/* El que entró por «Probar con un ejemplo» llega acá con el lote ya
            leído, y sin esta línea la pantalla no se distingue de la del que
            entró a cargar lo suyo: tocaba «probar», no veía ningún lote y se
            iba pensando que no había pasado nada (23-12-2026). */}
        {e.esEjemplo && e.lectura ? <p class="apoyo">{t('eEjemplo')}</p> : null}
      </div>

      <fieldset class="grupo">
        <legend>{t('eTypeLab')}</legend>
        <div class="fila">
          {tipos.map(([id, clave]) => (
            <button
              key={id}
              type="button"
              aria-pressed={e.tipo === id}
              onClick={() => set({ tipo: id, equipo: null, firmware: '' })}
            >
              {t(clave)}
            </button>
          ))}
        </div>
      </fieldset>

      {/* La tarea va acá, entre el tipo y el modelo, y no en el paso 3 al lado de
          la unidad. Dos razones: es lo primero que sabe la persona («voy a
          sembrar»), y puesta antes del modelo cada tarjeta puede avisar si ese
          equipo no documenta esa tarea, en el momento de elegirlo y no tres pasos
          después (D-234). */}
      {e.tipo ? (
        <fieldset class="grupo">
          <legend>{t('eTareaLab')}</legend>
          <div class="fila">
            {(['pulverizacion', 'fertilizacion', 'siembra'] as const).map((op) => (
              <button
                key={op}
                type="button"
                aria-pressed={e.tarea === op}
                onClick={() =>
                  /* Cambiar de tarea cambia las unidades que se ofrecen, así que la
                     unidad vuelve a la primera de la tarea nueva. */
                  set({
                    tarea: op,
                    unidad: unidadesDe(op)[0]?.id ?? 'L/ha',
                    ...(op === 'pulverizacion' ? {} : { clase: 'producto' as const }),
                  })
                }
              >
                {t(CLAVE_TAREA[op])}
              </button>
            ))}
          </div>
          <p class="apoyo">{t('eTareaNota')}</p>
        </fieldset>
      ) : null}

      {e.tipo === 'avion' ? (
        <section class="tarjeta">
          <h3>{t('planeT')}</h3>
          <p>{t('planeD')}</p>
        </section>
      ) : e.tipo ? (
        <fieldset class="grupo">
          <legend>{t('eModelLab')}</legend>
          <div class="modelos">
            {lista.map((x) => {
              // en la lista todavía no hay firmware declarado: solo baja por antigüedad
              const s = selloVisible(x);
              return (
                <button
                  key={x.id}
                  type="button"
                  class="tarjeta"
                  aria-pressed={e.equipo === x.id}
                  onClick={() => set({ equipo: x.id, firmware: '' })}
                >
                  <h3>{nombreDe(x)}</h3>
                  <Sello
                    estado={s.estado}
                    texto={t(CLAVE_SELLO[s.estado])}
                    titulo={t(CLAVE_SELLO_DESC[s.estado])}
                  />
                  {/* El desajuste de tarea se ve acá, al elegir, y no tres pasos
                      después en Revisión. P12 lo repite allá para que quede en el
                      informe; esto es para que no lo elijas a ciegas (D-234). */}
                  {x.operaciones?.length && !x.operaciones.includes(e.tarea) ? (
                    <p class="apoyo aviso-tarea">{t('eTareaNo')}</p>
                  ) : null}
                </button>
              );
            })}
          </div>
          {/* Qué quiere decir cada sello, al lado de las pastillas y no adentro
              del cajón de la guía. Solo los que están en esta lista: con tres
              monitores en pantalla son una o dos líneas, y «Discrepante» sin
              explicación no se entiende (D-162). */}
          <p class="apoyo leyenda-sellos">
            {[...new Set(lista.map((x) => selloVisible(x).estado))].map((s) => (
              <span key={s}>
                <strong>{t(CLAVE_SELLO[s])}</strong>: {t(CLAVE_SELLO_DESC[s])}
              </span>
            ))}
          </p>
        </fieldset>
      ) : null}

      {/* Para el equipo que no está en la lista: se arma desde un archivo que ya
          anduvo en él, leyendo lo que el equipo aceptó (M9, bloque 3). */}
      {e.tipo && e.tipo !== 'avion' ? <EquipoPropio {...props} /> : null}

      {eq && visible ? (
        <>
          {/* Firmware o app, si la persona lo sabe (docs/02, paso 1). Opcional: sin
              esto el perfil se muestra tal como está, y con esto puede bajar. */}
          <label class="campo">
            <span>{t('eFw')}</span>
            <input
              type="text"
              value={e.firmware}
              onInput={(ev) => set({ firmware: ev.currentTarget.value })}
              placeholder={t('eFwPH')}
              autocomplete="off"
            />
            <span class="apoyo">{t('eFwNote')}</span>
          </label>

          <table class="datos">
            <tbody>
              <Fila k={t('sOut')} v={(eq.salida.formatos ?? ['—']).join(', ')} />
              <Fila k={t('sWhere')} v={eq.salida.carpeta ?? t('sinDato')} />
              {requisitos.length > 0 ? (
                <tr>
                  <th scope="row">{t('sReq')}</th>
                  <td class="varios">
                    <ul>
                      {requisitos.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ) : (
                <Fila k={t('sReq')} v={t('sinDato')} />
              )}
              <Fila k={t('sTested')} v={visible.probada ?? t('sinDato')} />
              <Fila
                k={t('sMark')}
                v={`${t(CLAVE_SELLO[visible.estado])}. ${t(CLAVE_SELLO_DESC[visible.estado])}`}
              />
              <Fila k={t('sVer')} v={eq.version} />
            </tbody>
          </table>

          {/* La versión declarada no es la probada: se documenta, no baja el sello. */}
          {visible.otraVersion ? (
            <Banda sev="informa" rotulo={t('mOtraVersionT')}>
              {t('mOtraVersion', {
                p: visible.probada ?? '—',
                d: visible.declarada ?? '—',
              })}
            </Banda>
          ) : null}

          {/* Un perfil discrepante muestra en qué se contradicen las fuentes, no
              elige una (docs/01 §8). */}
          {eq.verificacion.discrepancia ? (
            <Banda sev="advierte" rotulo={t('mDisc')}>
              {eq.verificacion.discrepancia}
            </Banda>
          ) : null}

          {/* Lo que el perfil no declara, antes de cargar el archivo: con el dato a
              mano todavía se puede elegir otro equipo o conseguir la fuente (P-25). */}
          {cob.huecos.length > 0 ? (
            <section class="tarjeta">
              <h3>{t('faltaT')}</h3>
              <p>
                {t('faltaD', {
                  n: entero(cob.sinVerificar.length, idioma),
                  tot: entero(cob.conPerfil.length, idioma),
                })}
              </p>
              <ul class="avisos">
                {cob.huecos.map((h) => (
                  <li key={h.campo}>
                    {t(CLAVE_CAMPO[h.campo])} — {h.reglas.join(', ')}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <details class="huellas">
            <summary>{t('fuentesT')}</summary>
            <ul class="avisos">
              {eq.fuentes.map((f, i) => (
                <li key={i}>
                  {f.nombre}
                  {f.fecha ? ` (${f.fecha})` : ''}
                  {f.nota ? ` — ${f.nota}` : ''}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </>
  );
}

/* --- 3 Datos --- */
/* --- 3 Datos ---

   Una operación puede llevar más de un producto: siembra y fertilización en el
   mismo archivo, con dosis que no están correlacionadas (D-130, Gon). La pantalla
   arranca con uno solo, como siempre, y ofrece abrir el segundo en una línea. Es
   una opción que se abre, no una pregunta más. */
export function Datos({ e, set, t, idioma }: Props) {
  /* Acá van los productos DECLARADOS, no los de trabajo: esta pantalla es donde la
     persona dice en qué unidad viene el archivo, y el campo tiene que mostrar lo
     que ella eligió. Si se aplicó una conversión, se avisa aparte. */
  const productos = productosDeclaradosDe(e);
  const varios = productos.length > 1;
  /* Solo se ofrece si queda otra columna numérica que pueda ser una dosis. Si lo
     único que sobra es un ID, ofrecer el segundo producto es mandar a la persona a
     elegir el numerador de filas como fertilizante (Gon, 01-12-2026). */
  const otras = (e.lectura?.columnasNumericas ?? []).filter(
    (c) => c.nombre !== e.columna && !pareceIdentificador(c.nombre),
  );

  return (
    <>
      <div>
        <h1>{t('dTitle')}</h1>
        <p>{t('dLead')}</p>
      </div>

      {e.conversion ? (
        <p class="apoyo">
          {t('dConvertida', {
            de: e.conversion.de,
            a: e.conversion.a,
            f: fFactor(e.conversion.factor, idioma),
          })}
        </p>
      ) : null}

      {/* El ancho va una sola vez y no por producto: es de la máquina. Lo escribe la
          persona porque depende del implemento, no del modelo de monitor: una misma
          pantalla maneja un botalón de 24 metros o uno de 36 (D-222). Vacío es una
          respuesta válida y M01 queda no evaluada. */}
      <label class="campo">
        <span>{t('fAncho')}</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={e.anchoDeTrabajo ?? ''}
          onInput={(ev) => {
            const v = ev.currentTarget.value;
            set({ anchoDeTrabajo: v === '' ? null : Number(v) });
          }}
        />
        <span class="apoyo">{t('fAnchoNota')}</span>
      </label>

      {/* De cuándo es el dato. Va con el ancho porque es lo mismo: un dato del
          trabajo que ningún perfil puede traer y ningún archivo declara (D-250).
          Vacío es una respuesta válida y A05 queda no evaluada. */}
      <label class="campo">
        <span>{t('fFechaDato')}</span>
        <input
          type="date"
          value={e.fechaDelDato ?? ''}
          onInput={(ev) => {
            const v = ev.currentTarget.value;
            set({ fechaDelDato: v === '' ? null : v });
          }}
        />
        <span class="apoyo">{t('fFechaDatoNota')}</span>
      </label>

      {productos.map((p, i) => (
        <CamposDeProducto key={i} e={e} set={set} t={t} idioma={idioma} p={p} i={i} varios={varios} />
      ))}

      {!e.producto2 && otras.length > 0 ? (
        <p>
          <button
            type="button"
            class="enlace"
            onClick={() =>
              set({
                producto2: {
                  columna: otras[0]?.nombre ?? '',
                  /* La unidad NO se adivina porque la columna se llame «Ferti»:
                     la declara la persona, y hasta entonces P09 bloquea. */
                  unidad: '',
                  distanciaSurco: null,
                  incremento: null,
                  clase: 'producto',
                  fueraDeZona: null,
                  totalEsperado: null,
                  marbeteMinimo: null,
                  marbeteMaximo: null,
                },
              })
            }
          >
            {t('dProd2')}
          </button>{' '}
          <span class="apoyo">{t('dProd2Nota')}</span>
        </p>
      ) : null}
    </>
  );
}

/** Los campos de UN producto: la columna, la unidad y todo lo que depende de ella.

    Con un solo producto no lleva título y la pantalla queda igual que siempre.
    Con dos, cada bloque dice de qué producto habla y el segundo se puede quitar. */
function CamposDeProducto({
  e,
  set,
  t,
  idioma,
  p,
  i,
  varios,
}: {
  e: Props['e'];
  set: Props['set'];
  t: Props['t'];
  idioma: Props['idioma'];
  p: Producto;
  i: number;
  varios: boolean;
}) {
  /* El primer producto vive en los campos sueltos del estado y el segundo entero
     en `producto2`. Acá se unifica, así los controles no saben la diferencia. */
  const cambiar = (cambio: Partial<Producto>) =>
    set(i === 0 ? cambio : { producto2: { ...p, ...cambio } });

  const resumen = resumenDeColumna(e, p.columna);
  const minima = dosisMinima(e, p.columna);
  const sufijo = i === 0 ? '' : `#${i + 1}`;

  return (
    <section>
      {varios ? (
        <div class="fila">
          <h2>{t('dProdN', { n: i + 1 })}</h2>
          {i > 0 ? (
            <button type="button" class="boton-chico" onClick={() => set({ producto2: null })}>
              {t('dProd2Quitar')}
            </button>
          ) : null}
        </div>
      ) : null}

      <label class="campo">
        <span>{t('fCol')}</span>
        <select value={p.columna} onChange={(ev) => cambiar({ columna: ev.currentTarget.value })}>
          {(e.lectura?.columnasNumericas ?? []).map((c) => (
            <option key={c.nombre} value={c.nombre}>
              {c.nombre}
            </option>
          ))}
        </select>
        {resumen ? (
          <span class="apoyo">
            {t('colNote', {
              n: entero(resumen.distintos.length, idioma),
              v: entero(resumen.vacios, idioma),
            })}
          </span>
        ) : null}
      </label>

      {/* Solo las unidades de la tarea declarada en el paso 1. Antes estaban las
          nueve agrupadas, y el grupo salía de `operaciones[0]`: `L/ha` no aparecía
          nunca bajo Fertilización, aunque sirve, y había que buscarla en el grupo
          equivocado (D-234). La lista ofrece; en qué unidad está el archivo lo
          declara la persona. */}
      <label class="campo">
        <span>{t('fUnit')}</span>
        <select
          value={p.unidad}
          onChange={(ev) => cambiar({ unidad: ev.currentTarget.value })}
        >
          {unidadesDe(e.tarea).map((u) => (
            <option key={u.id} value={u.id}>
              {u.id}
            </option>
          ))}
        </select>
      </label>

      {/* Dosis por metro de surco: el total necesita el distanciamiento, y sin él no
          se calcula ninguno en vez de inventar uno. También se pregunta cuando la
          que pide el equipo es por metro de surco, porque convertir la unidad
          necesita el mismo dato. */}
      {(i === 0 ? haceFaltaElSurco(e) : esPorDistancia(p.unidad)) ? (
        <label class="campo">
          <span>{t('fSurco')}</span>
          <input
            type="number"
            inputMode="decimal"
            min="1"
            step="0.5"
            value={p.distanciaSurco ?? ''}
            onInput={(ev) => {
              const v = ev.currentTarget.value;
              cambiar({ distanciaSurco: v === '' ? null : Number(v) });
            }}
          />
          <span class="apoyo">{t('fSurcoNota')}</span>
        </label>
      ) : null}

      {/* El escalón del controlador de caudal. Lo escribe la persona y NUNCA sale de
          un perfil: no es del modelo de monitor sino del controlador, que es otro
          aparato y se configura por máquina (D-222). Vacío es una respuesta válida:
          M03 queda no evaluada, que es distinto de aprobada. */}
      {p.unidad ? (
        <label class="campo">
          <span>{t('fIncremento')}</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={p.incremento ?? ''}
            onInput={(ev) => {
              const v = ev.currentTarget.value;
              cambiar({ incremento: v === '' ? null : Number(v) });
            }}
          />
          <span class="apoyo">{t('fIncrementoNota')}</span>
        </label>
      ) : null}

      {/* Mezcla o producto es una pregunta de pulverización: sembrando no hay caldo
          que preparar, y fertilizando tampoco (P-38). */}
      {e.tarea === 'pulverizacion' ? (
        <fieldset class="grupo">
          <legend>{t('fKind')}</legend>
          <div class="fila">
            {(['mezcla', 'producto'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={p.clase === k}
                onClick={() => cambiar({ clase: k })}
              >
                {t(k === 'mezcla' ? 'kMix' : 'kProd')}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset class="grupo">
        <legend>{t('fZone')}</legend>
        <div class="fila">
          {(
            [
              [null, 'zUndef'],
              [0, 'zZero'],
              ...(minima === null ? [] : ([[minima, 'zMin']] as const)),
            ] as const
          ).map(([v, clave]) => (
            <button
              key={clave}
              type="button"
              aria-pressed={p.fueraDeZona === v}
              onClick={() => {
                cambiar({ fueraDeZona: v });
                if (v !== null) {
                  void registrarDecision(e, set, {
                    tipo: 'valor-declarado',
                    sobre: `M05${sufijo}`,
                    detalle: `${t('fZone')} · ${p.columna}: ${v} ${p.unidad}`,
                  });
                }
              }}
            >
              {clave === 'zMin' && v !== null ? `${t(clave)} · ${fDosis(v, idioma)} ${p.unidad}` : t(clave)}
            </button>
          ))}
        </div>
      </fieldset>

      <label class="campo">
        <span>{t('fExp')}</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          value={p.totalEsperado ?? ''}
          onInput={(ev) => {
            const v = ev.currentTarget.value;
            cambiar({ totalEsperado: v === '' ? null : Number(v) });
          }}
        />
      </label>

      <fieldset class="grupo">
        <legend>{t('fMarbT')}</legend>
        <p class="apoyo">{t('fMarbNota')}</p>
        <label class="campo">
          <span>{t('fMarbMin')}</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={p.marbeteMinimo ?? ''}
            onInput={(ev) => {
              const v = ev.currentTarget.value;
              cambiar({ marbeteMinimo: v === '' ? null : Number(v) });
            }}
          />
        </label>
        <label class="campo">
          <span>{t('fMarbMax')}</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={p.marbeteMaximo ?? ''}
            onInput={(ev) => {
              const v = ev.currentTarget.value;
              cambiar({ marbeteMaximo: v === '' ? null : Number(v) });
            }}
          />
        </label>
      </fieldset>

      <Balance e={e} t={t} idioma={idioma} i={i} />
    </section>
  );
}

function Balance({
  e,
  t,
  idioma,
  i,
}: {
  e: Props['e'];
  t: Props['t'];
  idioma: Props['idioma'];
  i: number;
}) {
  /* Todo del mapa de trabajo y en su unidad: con una reparación puesta, la superficie
     salía del archivo original y el total del mapa reparado (D-266). */
  const p = productosDe(e)[i];
  if (!p || !resumenDeColumna(e, p.columna)) return null;

  const porDosis = repartoDe(e, i);
  const calculado = totalDeProductoDe(e, i);
  const base = baseDe(p.unidad);
  const hectareasConDosis = porDosis.reduce((a, b) => a + b.hectareas, 0);
  /* La dosis media se saca de la columna, no del total: el total puede estar en
     otra unidad (semillas) y la dosis media va siempre en la unidad declarada. */
  const sumaDosis = porDosis.reduce((a, b) => a + b.dosis * b.hectareas, 0);
  const media = hectareasConDosis > 0 ? sumaDosis / hectareasConDosis : 0;

  const esperado = p.totalEsperado;
  const dif = esperado === null || calculado === null ? null : calculado - esperado;
  const fuera = dif !== null && esperado !== null && Math.abs(dif) / esperado > CONFIG.umbralBalance;
  const margen = porcentajeCorto(CONFIG.umbralBalance * 100, idioma);

  return (
    <section>
      <h2>{t('bT')}</h2>
      <table class="datos">
        <tbody>
          <Fila k={t('bArea')} v={`${hectareas(hectareasConDosis, idioma)} ha`} />
          <Fila k={t('bAvg')} v={`${fDosis(media, idioma)} ${p.unidad}`} />
          <Fila
            k={t(claveDelTotal(e.tarea, p.clase))}
            v={
              calculado === null
                ? t('sinTotal')
                : `${entero(Math.round(calculado), idioma)} ${base}`
            }
          />
          {esperado !== null ? (
            <Fila k={t('bExp')} v={`${entero(esperado, idioma)} ${base}`} />
          ) : null}
          {dif !== null ? (
            <Fila k={t('bDiff')} v={`${entero(Math.round(dif), idioma)} ${base}`} />
          ) : null}
        </tbody>
      </table>
      {/* El umbral se escribe desde la configuración y no adentro de la oración
          (D-164, cierra P-20). Estaba en los tres idiomas como «10%», y el número
          de verdad vive en `CONFIG.umbralBalance`: el día que cambie, el texto
          decía un margen y la app usaba otro. */}
      {esperado === null ? null : fuera ? (
        <Banda sev="advierte" rotulo={t('bWarn', { pct: margen })} />
      ) : (
        <p class="apoyo">{t('bOk', { pct: margen })}</p>
      )}
    </section>
  );
}


/* --- 4 Revisión --- */
/** El orden en que se leen los grupos: primero lo que frena. */
const SEVERIDADES = ['bloquea', 'advierte', 'informa', 'listo'] as const;

const CLAVE_SEVERIDAD = {
  bloquea: 'gBloquea',
  advierte: 'gAdvierte',
  informa: 'gInforma',
  listo: 'gListo',
} as const;

export function Revision({ e, set, t, ir, idioma }: Props) {
  const { hallazgos: lista } = auditoriaDe(e);
  const faltan = porConfirmar(lista, e.confirmadas);

  /* Agrupados por severidad (D-158). El motor ya los devuelve en ese orden, así
     que esto no reordena nada: solo los separa y les pone un título con cuántos
     hay, que es lo que deja leer la pantalla sin contar bandas de colores. */
  const noEvaluadas = lista.filter((h) => h.id.startsWith('no-verificable'));
  const conHallazgo = lista.filter((h) => !h.id.startsWith('no-verificable'));
  const porSeveridad = {
    bloquea: conHallazgo.filter((h) => h.sev === 'bloquea'),
    advierte: conHallazgo.filter((h) => h.sev === 'advierte'),
    informa: conHallazgo.filter((h) => h.sev === 'informa'),
    listo: conHallazgo.filter((h) => h.sev === 'listo'),
  };
  /* Qué hallazgo está mostrando sus polígonos en el mapa. Uno por vez: dibujar un
     lienzo por hallazgo con 300 polígonos cada uno no lo aguanta ningún celular. */
  const [marcado, setMarcado] = useState<string | null>(null);

  /* Toda confirmación queda en la bitácora, con o sin modo experto (docs/01 §13).
     También queda la que se deshace: la bitácora no se edita, se agrega. */
  const confirmar = (id: string, rotulo: string) => {
    const desconfirmando = e.confirmadas.has(id);
    set((v) => {
      const s = new Set(v.confirmadas);
      if (desconfirmando) s.delete(id);
      else s.add(id);
      return { confirmadas: s };
    });
    /* Dar de baja una confirmación tiene su propio tipo, como deshacer una
       reparación. Antes era una `confirmacion` con el detalle «— Entendido», que
       es el rótulo del botón y no lo que pasó: leída después parecía una
       confirmación más. La bitácora no se edita, se agrega (D-162). */
    void registrarDecision(e, set, {
      tipo: desconfirmando ? 'confirmacion-deshecha' : 'confirmacion',
      sobre: id,
      detalle: rotulo,
    });
  };

  /** Una ficha, con lo que se puede hacer con ese hallazgo adentro. */
  const ficha = (h: (typeof lista)[number]) => {
    const hecho = e.confirmadas.has(h.id);
    const vars = medidasLegibles(h.vars, idioma);
    /* «Solo el límite» cambia lo que significa el hallazgo: esto no frena la
       prescripción (D-47). «No evaluada» ya no hace falta: esas van en su propio
       grupo, con el título escrito. */
    const etiquetas = h.alcance === 'limite' ? [t('limBlockTag')] : [];

    return (
      <Ficha
        key={h.id}
        sev={h.sev}
        /* Con dos productos, cada hallazgo dice de cuál habla: «la dosis se va del
           rango» sin decir si es la semilla o el fertilizante no le sirve a nadie
           (D-130). Va en el rótulo y no en una etiqueta de color (regla 9). */
        rotulo={h.producto ? `${t(h.titulo)} · ${h.producto}` : t(h.titulo)}
        etiquetas={etiquetas}
      >
        <p>{t(h.detalle, vars)}</p>

        {h.seConfirma || h.resolverEn || h.registros?.length ? (
          <div class="fila hallazgo-acciones">
            {h.seConfirma ? (
              <button type="button" aria-pressed={hecho} onClick={() => confirmar(h.id, t(h.titulo))}>
                {hecho ? t('acked') : t('ack')}
              </button>
            ) : null}
            {/* Decir «12 polígonos» sin mostrar cuáles deja a la persona
                buscándolos a mano en el SIG (pedido de Gon, 30-11-2026). */}
            {h.registros?.length ? (
              <button
                type="button"
                aria-pressed={marcado === h.id}
                aria-expanded={marcado === h.id}
                onClick={() => setMarcado(marcado === h.id ? null : h.id)}
              >
                {marcado === h.id ? t('verMapaCerrar') : t('verMapa')}
              </button>
            ) : null}
            {h.resolverEn && h.resolverCon ? (
              <button type="button" onClick={() => h.resolverEn && ir(DONDE_SE_RESUELVE[h.resolverEn])}>
                {t(h.resolverCon)}
              </button>
            ) : null}
          </div>
        ) : null}

        {marcado === h.id && h.registros?.length ? (
          <MapaDelHallazgo e={e} t={t} idioma={idioma} registros={h.registros} regla={h.id} />
        ) : null}
      </Ficha>
    );
  };

  return (
    <>
      <div>
        <h1>{t('rTitle')}</h1>
        <p>{t('rLead')}</p>
      </div>

      {/* «Sumar el limite» esta siempre disponible desde Revision (docs/06 9). */}
      {e.limite.clase === 'no-cargado' ? (
        <div class="fila">
          <button type="button" onClick={() => ir('archivo')}>
            {t('limAdd')}
          </button>
          <span class="apoyo">{t('limNoneD')}</span>
        </div>
      ) : null}

      <div>
        <p class="apoyo resumen-sev">
          {SEVERIDADES.filter((s) => porSeveridad[s].length > 0).map((s) => (
            <span key={s}>
              {t(CLAVE_SEVERIDAD[s])} {entero(porSeveridad[s].length, idioma)}
            </span>
          ))}
          {noEvaluadas.length > 0 ? (
            <span>
              {t('gNoEval')} {entero(noEvaluadas.length, idioma)}
            </span>
          ) : null}
        </p>
        <p aria-live="polite" class="apoyo">
          {faltan.length === 0
            ? t('allAck')
            : faltan.length === 1
              ? t('pend1')
              : t('pendN', { n: faltan.length })}
        </p>
      </div>

      {SEVERIDADES.filter((s) => porSeveridad[s].length > 0).map((s) => (
        <section key={s} class="grupo-sev">
          <h2>
            {t(CLAVE_SEVERIDAD[s])} ({entero(porSeveridad[s].length, idioma)})
          </h2>
          <ul class="hallazgos">{porSeveridad[s].map(ficha)}</ul>
        </section>
      ))}

      {/* Las «no evaluada» juntas y plegadas: no son cosas que pasaron sino reglas
          que no se pudieron correr, y mezcladas con las demás ocupaban dos bloques
          del mismo título en medio de la lista. El informe las lista una por una
          igual (D-37). */}
      {noEvaluadas.length > 0 ? (
        <details class="grupo-sev">
          <summary>
            {t('gNoEval')} ({entero(noEvaluadas.length, idioma)})
          </summary>
          <ul class="hallazgos">{noEvaluadas.map(ficha)}</ul>
        </details>
      ) : null}
    </>
  );
}

/* --- 6 Exportar --- */
export function Exportar({ e, set, t, idioma, ir }: Props) {
  /* Con una cuenta en curso la lista está incompleta: ni los bloqueos ni las
     advertencias se dan por resueltos, y no se exporta. Frenar el botón de avanzar no
     alcanzaba, porque acá también se llega por la barra de pasos (D-261). */
  const puerta = puertaDeSalida(e);
  const sinBloqueos = !puerta.calculando && puerta.frenan.length === 0;
  const todoConfirmado = !puerta.calculando && puerta.faltaConfirmar.length === 0;
  /** Lo primero que falta, y adónde ir a resolverlo. */
  const falta: { porque: Clave; ir?: [Paso, Clave] } | null = puerta.calculando
    ? { porque: 'h7' }
    : puerta.faltaElEquipo
      ? { porque: 'x.faltaEquipo', ir: ['equipo', 'x.irAlEquipo'] }
      : puerta.faltaElArchivo
        ? { porque: 'x.faltaArchivo', ir: ['archivo', 'x.irAlArchivo'] }
        : !sinBloqueos
          ? { porque: 'x.faltaBloqueo', ir: ['reparaciones', 'seeRep'] }
          : !todoConfirmado
            ? { porque: 'x.faltaConfirmar', ir: ['revision', 'x.irAConfirmar'] }
            : null;
  const delLimite = frenanElLimite(e);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<Dicho | null>(null);

  const destinos = [
    ['usb', 'dUsb'],
    ['sd', 'dSd'],
    ['compartir', 'dShare'],
    ['descargar', 'dDl'],
  ] as const;

  /* Qué va a pasar de verdad con este destino, dicho ANTES de apretar: si el
     navegador no escribe en carpetas, el botón «Pendrive» baja un .zip, y eso se
     avisa en vez de prometer el pendrive y dejarlo en Descargas. */
  const anticipo = loQueVaAPasar(e.destino, e.salida?.archivos ?? []);

  const exportar = async () => {
    setTrabajando(true);
    setError(null);
    try {
      /* Se genera una sola vez: si ya hay salida, se vuelve a entregar la misma.
         Dos corridas darían los mismos bytes, pero no hay por qué recalcularlos. */
      const salida = e.salida ?? (await generarSalida(e, t, idioma, new Date()));
      if (!salida) {
        setError({ clave: 'x.errorT' });
        return;
      }
      const entrega = await entregar(e.destino, {
        archivos: salida.archivos,
        base: salida.exportacion.base,
        fecha: new Date(salida.informe.generadoEl),
      });
      set({
        salida,
        entrega,
        // un pendrive lleno no es una exportación hecha: el cierre no se habilita
        exportado: entrega.clase !== 'cancelado' && entrega.clase !== 'error',
      });
    } catch (err) {
      setError(dichoDe(err).mensaje);
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <>
      <div>
        <h1>{t('xTitle')}</h1>
        <p>{t('xLead')}</p>
      </div>

      <section>
        <h2>{t('gateT')}</h2>
        <ul class="puertas">
          <Puerta ok={sinBloqueos} texto={t('gate1')} pendiente={t('miss')} />
          <Puerta ok={todoConfirmado} texto={t('gate2')} pendiente={t('miss')} />
        </ul>
      </section>

      {/* Desde D-163 el nombre lleva el lote, la fecha y el equipo, así que dos
          equipos ya no escriben la misma ruta. Queda un caso: el mismo equipo, el
          mismo lote y el mismo día. Pisarlo es cosa del sistema de archivos y no de
          la app, así que se avisa antes (M9, bloque 4). */}
      {huboOtroEquipo(e.bitacora) ? (
        <Banda sev="advierte" rotulo={t('xPisaT')}>
          {t('xPisaD')}
        </Banda>
      ) : null}

      <fieldset class="grupo">
        <legend>{t('destT')}</legend>
        <div class="fila">
          {destinos.map(([id, clv]) => (
            <button
              key={id}
              type="button"
              aria-pressed={e.destino === id}
              onClick={() => set({ destino: id })}
            >
              {t(clv)}
            </button>
          ))}
        </div>
        {/* Con «Descargar», el .zip es lo que se pidió y no un plan B: decir que el
            navegador «no escribe en carpetas» sería echarle la culpa de algo que
            nadie le pidió. El aviso del plan B queda para pendrive y tarjeta. */}
        <p class="apoyo" role="status">
          {t(
            anticipo === 'carpeta'
              ? 'x.vaCarpeta'
              : anticipo === 'compartir'
                ? 'x.vaCompartir'
                : e.destino === 'descargar'
                  ? 'x.vaDescarga'
                  : 'x.vaZip',
          )}
        </p>
      </fieldset>

      {/* Qué viaja al equipo además de la receta. Va acá, junto al mapa de prueba,
          porque las dos preguntas son la misma: qué archivos salen. El límite se
          apaga sobre todo cuando no coincide con la prescripción y la persona
          prefiere llevar la receta sola antes que un contorno que miente
          (Gon, 21-12-2026). */}
      {delLimite.length > 0 ? (
        <Banda sev="advierte" rotulo={t('x.limiteNoSaleT')}>
          {t('x.limiteNoSaleD', { v: delLimite.map((h) => t(h.titulo)).join(' · ') })}
          <div class="fila">
            <button type="button" onClick={() => ir('revision')}>
              {t('x.irAlLimite')}
            </button>
          </div>
        </Banda>
      ) : e.limite.clase === 'cargado' && e.limite.respuesta ? (
        <section class="tarjeta">
          <h3>{t('limSalidaT')}</h3>
          <p>
            <label class="casilla">
              <input
                type="checkbox"
                checked={e.limiteEnLaSalida}
                onChange={(ev) => {
                  const puesto = ev.currentTarget.checked;
                  set({ limiteEnLaSalida: puesto });
                  /* Regla 11: lo que la persona decide queda en la bitácora, o el
                     informe no explica por qué faltaba un archivo. */
                  void registrarDecision(e, set, {
                    tipo: 'valor-declarado',
                    sobre: 'limite',
                    detalle: t(puesto ? 'log.limiteSalidaSi' : 'log.limiteSalidaNo'),
                  });
                }}
              />{' '}
              {t('limSalidaPedir')}
            </label>
          </p>
          <p class="apoyo">{t(e.limiteEnLaSalida ? 'limSalidaSi' : 'limSalidaNo')}</p>
        </section>
      ) : null}

      <section class="tarjeta proba-parado">
        <h3>{t('testT')}</h3>
        <div>
          <p>{t('testD')}</p>
          {/* Apagada por defecto. El mapa de prueba son cinco polígonos de juguete
              y antes salía siempre, metido en la carpeta de la Rx, donde cualquiera
              podía aplicarlo creyendo que era la receta (Gon, 17-12-2026). Ahora lo
              pide quien lo va a usar, y va a la raíz. */}
          <p>
            <label class="casilla">
              <input
                type="checkbox"
                checked={e.conMapaDePrueba}
                onChange={(ev) => set({ conMapaDePrueba: ev.currentTarget.checked })}
              />{' '}
              {t('testPedir')}
            </label>
          </p>
          <p class="apoyo">{t(e.conMapaDePrueba ? 'testSiD' : 'testNoD')}</p>
          <ol>
            <li>{t('c1')}</li>
            <li>{t('c2')}</li>
            <li>{t('c3')}</li>
            <li>{t('c4')}</li>
            <li>{t('c5')}</li>
          </ol>
        </div>
      </section>

      <SalidaVencida e={e} t={t} />

      <div class="fila">
        <button
          type="button"
          data-primario
          disabled={!puerta.puede || trabajando}
          onClick={() => void exportar()}
        >
          {e.exportado ? t('x.deNuevo') : t('exportBtn')}
        </button>
        {trabajando ? (
          <p class="motivo" role="status" aria-busy="true">
            {t('x.exportando')}
          </p>
        ) : null}
        {/* El botón gris decía por qué en una lista de puertas arriba de todo, a
            dos pantallazos del botón, y la advertencia se confirma dos pasos atrás.
            Acá va el motivo y el camino, como ya hacen los demás pasos. */}
        {!trabajando && falta ? (
          <p class="motivo">
            {t(falta.porque)}{' '}
            {falta.ir ? (
              <button type="button" class="enlace" onClick={() => falta.ir && ir(falta.ir[0])}>
                {t(falta.ir[1])}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>

      {error ? (
        <Banda sev="bloquea" rotulo={t('x.errorT')}>
          {decir(error, t, idioma)}
        </Banda>
      ) : null}

      {e.entrega ? <Entrega r={e.entrega} t={t} idioma={idioma} /> : null}

      {e.salida ? <Generado s={e.salida} t={t} idioma={idioma} /> : null}
    </>
  );
}

/** Se exportó y después cambió algo. Se dice, y no se borra callado: la persona
    puede tener los archivos de antes en el pendrive (D-260). */
function SalidaVencida({ e, t }: { e: Props['e']; t: T }) {
  return e.salidaVencida ? (
    <Banda sev="advierte" rotulo={t('x.vencidaT')}>
      {t('x.vencidaD')}
    </Banda>
  ) : null;
}

/** Qué pasó con la entrega, dicho sin adornos y en el idioma elegido. */
function Entrega({ r, t, idioma }: { r: Resultado; t: T; idioma: Idioma }) {
  if (r.clase === 'cancelado') {
    return (
      <Banda sev="informa" rotulo={t('x.cancelado')}>
        {t('x.vaCarpeta')}
      </Banda>
    );
  }
  if (r.clase === 'error') {
    return (
      <Banda sev="bloquea" rotulo={t('x.errorT')}>
        {r.detalle}
      </Banda>
    );
  }
  if (r.clase === 'carpeta') {
    return (
      <Banda sev="listo" rotulo={t('doneT')}>
        {t('x.okCarpeta', { c: r.carpeta, n: entero(r.archivos, idioma) })}
      </Banda>
    );
  }
  if (r.clase === 'compartido') {
    return (
      <Banda sev="listo" rotulo={t('doneT')}>
        {t('x.okCompartido', { n: entero(r.archivos, idioma) })}
      </Banda>
    );
  }
  /* El .zip puede ser lo que se pidió o el plan B. Si es el plan B, se dice por
     qué: la persona apretó «Pendrive» y le quedó un archivo en Descargas. */
  return (
    <Banda sev="listo" rotulo={t('doneT')}>
      {t('x.okZip', { nombre: r.nombre, n: entero(r.archivos, idioma) })}
      {r.porque ? ` ${t(r.porque === 'sin-api' ? 'x.zipSinApi' : 'x.zipFallo')}` : ''}
    </Banda>
  );
}

/** La lista de lo que se generó, con las huellas y los ajustes del perfil. */
function Generado({ s, t, idioma }: { s: Salida; t: T; idioma: Idioma }) {
  return (
    <>
      {/* Que los archivos están tiene que anunciarse: con el aviso solo en el
          `summary` de un desplegable, un lector de pantalla no se entera de que la
          exportación terminó (crítica de diseño, 01-12-2026). */}
      <p class="apoyo" role="status">
        {t('doneT')} ({s.archivos.length})
      </p>

      {s.exportacion.ajustes.length > 0 ? (
        <section>
          <h2>{t('x.ajustesT')}</h2>
          <ul>
            {s.exportacion.ajustes.map((a, i) => (
              <li key={i}>{decir(a, t, idioma)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <details class="huellas">
        <summary>
          {t('x.archivosT')} ({s.archivos.length})
        </summary>
        <table class="datos">
          <tbody>
            {s.archivos.map((a) => (
              <tr key={a.ruta}>
                <th scope="row">{a.ruta}</th>
                <td class="cifra">{huellaCorta(a.huella)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <div class="fila">
        <button type="button" onClick={() => window.print()}>
          {t('hoja.btn')}
        </button>
      </div>

      <HojaDePrueba d={s.hoja} t={t} idioma={idioma} />
    </>
  );
}

const Puerta = ({ ok, texto, pendiente }: { ok: boolean; texto: string; pendiente: string }) => (
  <li>
    <span class="puerta" data-ok={ok ? 'si' : 'no'} aria-hidden="true" />
    <span>{texto}</span>
    {ok ? null : <span class="apoyo"> — {pendiente}</span>}
  </li>
);

/* --- 7 Cierre --- */
export function Cierre({ e, t, ir, idioma, set }: Props) {
  const eq = perfilDe(e);
  const decisiones = e.bitacora.length;

  /** Empezar de nuevo para otro equipo, con el mismo archivo. */
  const otroEquipo = async () => {
    /* Se registra ANTES de soltar el equipo: la entrada tiene que quedar con el
       perfil del que se viene, que es de quien eran las decisiones de arriba. */
    await registrarDecision(e, set, {
      tipo: 'otro-equipo',
      sobre: eq?.id ?? '—',
      detalle: t('logOtroEquipo', { v: eq ? nombreDe(eq) : '—' }),
    });
    /* Qué se conserva y qué se reinicia está en `flujo.ts`, con el resto de las
       reglas del flujo, y tiene su propia prueba. */
    set(paraOtroEquipo(e));
    ir('equipo');
  };

  return (
    <>
      <div>
        <h1>{t('zTitle')}</h1>
        <p>{t('zLead')}</p>
      </div>

      <section>
        <table class="datos">
          <tbody>
            <Fila k={t('sumEq')} v={eq ? nombreDe(eq) : '—'} />
            <Fila k={t('sumPoly')} v={entero(poligonosActuales(e), idioma)} />
            <Fila k={t('sumHa')} v={`${hectareas(hectareasActuales(e), idioma)} ha`} />
            {productosDe(e).map((p, i, todos) => {
              const total = totalDeProductoDe(e, i);
              return (
                <Fila
                  key={p.columna}
                  k={todos.length > 1 ? `${t('sumProd')} · ${p.columna}` : t('sumProd')}
                  v={
                    total === null
                      ? t('sinTotal')
                      : `${entero(Math.round(total), idioma)} ${baseDe(p.unidad)}`
                  }
                />
              );
            })}
            <Fila k={t('sumDec')} v={entero(decisiones, idioma)} />
          </tbody>
        </table>
        {/* El informe declara si el modo experto SE USÓ, no si está encendido ahora.
            Si alguien saltea un bloqueo y después apaga el modo, el informe lo tiene
            que seguir diciendo: es justo el caso para el que existe la bitácora
            (docs/01 §7). */}
        <p class="apoyo">
          {seUsoModoExperto(e.bitacora)
            ? t('exp.report.on', { n: e.bitacora.filter((x) => x.modo === 'experto').length })
            : t('exp.report.off')}
        </p>
        {huboBloqueosSalteados(e.bitacora) ? (
          <Banda sev="advierte" rotulo={t('fP04sT')}>
            {t('fP04sD')}
          </Banda>
        ) : null}
        <Informes e={e} t={t} idioma={idioma} />
      </section>

      <Bitacora e={e} t={t} idioma={idioma} />

      {/* Un solo bloque de devolución (D-160). Eran dos que preguntaban casi lo
          mismo —«¿lo probaste en el monitor?» y «¿te funcionó en el equipo?»—,
          apilados después del entregable junto con dos pedidos más. */}
      <Devolucion e={e} t={t} />

      {/* Espinal y los aportes, en una fila y sin tarjeta: son dos ofertas y no
          dos pedidos, y van después de lo que la persona vino a buscar. */}
      <section>
        <p class="apoyo">{t('zMas')}</p>
        <div class="fila">
          <Afuera clase="boton" secundario href={ESPINAL.sitio} t={t}>
            {t('eCta2')}
          </Afuera>
          <button type="button" onClick={() => ir('aportes')}>
            {t('supCta2')}
          </button>
        </div>
      </section>

      {/* Varios equipos en una pasada (M9, bloque 4). El caso es el de siempre:
          la misma prescripción va a dos terminales distintos, y volver a cargar el
          archivo y a declarar la columna, la unidad y el distanciamiento es trabajo
          repetido en el que se puede escribir otra cosa sin querer.

          Lo que sigue es el archivo y lo que la persona declaró sobre él. Lo que se
          reinicia es todo lo que era de ESE equipo: las reparaciones, la conversión
          de unidad, las advertencias confirmadas y los bloqueos salteados. La
          bitácora NO se corta: cortarla perdería la cadena de huellas, que es lo
          único que la hace valer algo. Queda la entrada del cambio y el informe del
          equipo nuevo avisa arriba que el archivo pasó por los dos. */}
      <p class="apoyo">{t('zOtroD')}</p>

      <div class="fila">
        <button type="button" onClick={() => void otroEquipo()}>
          {t('zOtroT')}
        </button>
        <button
          type="button"
          onClick={() => {
            set(paraOtroTrabajo(e));
            ir('inicio');
          }}
        >
          {t('again')}
        </button>
      </div>
    </>
  );
}

/* La bitácora, visible en el paso 7 (docs/02). Muestra las entradas de los dos
   modos: en modo normal cada una dice «Registrado automáticamente».
   Y dice si la cadena de huellas está entera, que es lo que hace que sirva. */
function Bitacora({ e, t, idioma }: { e: Props['e']; t: Props['t']; idioma: Props['idioma'] }) {
  const [roturas, setRoturas] = useState<Rotura[] | null>(null);

  useEffect(() => {
    let vigente = true;
    void revisarCadena(e.bitacora).then((r) => {
      if (vigente) setRoturas(r);
    });
    return () => {
      vigente = false;
    };
  }, [e.bitacora]);

  return (
    <details class="bitacora">
      <summary>
        {t('log.title')} ({e.bitacora.length})
      </summary>

      {e.bitacora.length === 0 ? (
        <p class="apoyo">{t('logVacia')}</p>
      ) : (
        <>
          <p class="apoyo">
            {roturas === null
              ? '…'
              : roturas.length === 0
                ? t('logCadenaOk')
                : t('logCadenaRota', { n: roturas[0]?.n ?? 0 })}
          </p>
          <ol class="entradas">
            {e.bitacora.map((entrada) => {
              const sobre = sobreLegible(entrada.sobre, t);
              /* El detalle de una reparación suele ser su nombre, que ya está en el
                 renglón de arriba: escribirlo dos veces no agrega nada. */
              const resto = [
                entrada.detalle === sobre ? '' : entrada.detalle,
                entrada.justificacion ? `«${entrada.justificacion}»` : '',
              ].filter(Boolean);
              return (
                <li key={entrada.n}>
                  <strong>{t(CLAVE_TIPO[entrada.tipo])}</strong> · {sobre}
                  {resto.length > 0 ? <div class="apoyo">{resto.join(' — ')}</div> : null}
                  <div class="apoyo cifra">
                    {fechaHora(entrada.fechaHora, idioma)} ·{' '}
                    {t(entrada.modo === 'experto' ? 'logModoExperto' : 'logModoNormal')}
                    {entrada.modo === 'normal' ? ` · ${t('log.auto')}` : ''}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </details>
  );
}

/* Los dos informes y la hoja, otra vez en el paso 7: el PDF y el JSON ya están
   generados desde el paso 6, así que acá solo se vuelven a bajar los mismos bytes.
   Si alguien llegó al cierre sin exportar, los botones no prometen nada. */
function Informes({ e, t, idioma }: { e: Props['e']; t: Props['t']; idioma: Idioma }) {
  const s = e.salida;
  const bajarInforme = (ext: 'pdf' | 'json') => {
    const archivo = s?.archivos.find((a) => a.ruta.endsWith(`.${ext}`));
    if (!archivo) return;
    bajar(archivo.datos, archivo.ruta, ext === 'pdf' ? 'application/pdf' : 'application/json');
  };

  return (
    <>
      <SalidaVencida e={e} t={t} />
      <div class="fila">
        <button type="button" data-primario disabled={!s} onClick={() => bajarInforme('pdf')}>
          {t('pdf')}
        </button>
        <button type="button" disabled={!s} onClick={() => bajarInforme('json')}>
          {t('json')}
        </button>
        {s ? (
          <button type="button" onClick={() => window.print()}>
            {t('hoja.btn')}
          </button>
        ) : null}
      </div>
      {s ? null : (
        <p class="apoyo" role="status">
          {t('h6')}
        </p>
      )}
      {s ? <HojaDePrueba d={s.hoja} t={t} idioma={idioma} /> : null}
    </>
  );
}

/* La invitación a mandar la verificación (docs/02 paso 7, docs/01 §8).

   El botón arma la propuesta ya completada con lo que la app sabe —qué perfil, qué
   versión, qué huella, qué firmware declaró la persona— y la baja como archivo. No
   manda nada a ningún lado, y no lleva ningún dato del archivo auditado: ni el
   nombre, ni la columna, ni las dosis. Lo único que viaja del trabajo es la huella
   del mapa de prueba, que la app generó y que no se puede leer al revés. */
/** «¿Te funcionó en el equipo?», y un mail con lo que al perfil le falta.

    Pedido de Gon (01-12-2026). El archivo .md de la propuesta de verificación no
    le sirve: lo que necesita es que le llegue.

    Qué viaja y qué no: el equipo, la versión del perfil y su huella, el firmware
    que declaró la persona, si anduvo o no, y qué campos del perfil están vacíos.
    **Nada del archivo ni del lote.** Un `mailto:` no adjunta: abre el cliente de
    correo de la persona con el texto escrito, y lo manda ella si quiere. */
/** El único bloque de devolución del cierre (D-160).

    Antes eran dos tarjetas seguidas que preguntaban casi lo mismo: «¿lo probaste
    en el monitor?», que bajaba la propuesta en markdown, y «¿te funcionó en el
    equipo?», que escribe el mail. Gon ya había dicho que el markdown solo no le
    servía (D-145), y la respuesta es la misma en los dos casos.

    Ahora se pregunta una vez. Respondido el sí o el no se despliegan los dos
    caminos: el mail, que es el que llega, y la propuesta en markdown, que es la
    que alimenta la plantilla del repositorio. */
function Devolucion({ e, t }: { e: Props['e']; t: Props['t'] }) {
  const [anduvo, setAnduvo] = useState<boolean | null>(null);
  const eq = perfilDe(e);
  const [huella, setHuella] = useState<string | null>(null);
  const [bajada, setBajada] = useState<string | null>(null);

  useEffect(() => {
    if (!eq) return;
    let vivo = true;
    void huellaDePerfil(eq).then((h) => {
      if (vivo) setHuella(h);
    });
    return () => {
      vivo = false;
    };
  }, [eq]);

  if (!eq) return null;

  const faltan = cobertura(eq, e.tarea).huecos.map((h) => t(CLAVE_CAMPO[h.campo]));
  const lineas = [
    `${NOMBRE} ${VERSION}`,
    `${t('fb.mail.equipo')}: ${nombreDe(eq)} (${eq.id}, perfil ${eq.version})`,
    `${t('fb.mail.huella')}: ${huella ?? '—'}`,
    `${t('fb.mail.firmware')}: ${e.firmware.trim() || t('fb.mail.sinFirmware')}`,
    `${t('fb.mail.anduvo')}: ${anduvo === null ? '—' : anduvo ? t('fb.si') : t('fb.no')}`,
    '',
    `${t('fb.mail.faltan')}: ${faltan.length > 0 ? faltan.join(' · ') : t('fb.mail.nadaFalta')}`,
    '',
    `${t('fb.mail.contame')}`,
    '',
  ];
  const url =
    `mailto:${CORREO_DE_REPORTES}?subject=` +
    encodeURIComponent(`${NOMBRE} — ${nombreDe(eq)} — ${anduvo === null ? '—' : anduvo ? t('fb.si') : t('fb.no')}`) +
    `&body=${encodeURIComponent(lineas.join('\n'))}`;

  const preparar = async () => {
    const x = e.salida?.exportacion;
    const prueba = x?.basePrueba
      ? x.archivos.find((a) => a.ruta.endsWith(`${x.basePrueba}.shp`))
      : undefined;
    const datos = {
      perfil: eq,
      huellaDelPerfil: await huellaDePerfil(eq),
      firmwareDeclarado: e.firmware.trim() || null,
      app: { nombre: NOMBRE, version: VERSION },
      huellaDelMapaDePrueba: prueba?.huella ?? null,
      fecha: new Date().toISOString().slice(0, 10),
    };
    const nombre = nombreDeLaPropuesta(datos);
    bajar(new TextEncoder().encode(propuestaComoMarkdown(datos)), nombre, 'text/markdown');
    setBajada(nombre);
  };

  return (
    <section class="tarjeta">
      <h3>{t('fb.t')}</h3>
      <p>{t('fb.d')}</p>
      <div class="fila">
        {([true, false] as const).map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={anduvo === v}
            onClick={() => setAnduvo(v)}
          >
            {t(v ? 'fb.si' : 'fb.no')}
          </button>
        ))}
      </div>
      {anduvo === null ? null : (
        <>
          <p class="apoyo">{anduvo ? t('fb.graciasSi') : t('fb.graciasNo')}</p>
          <div class="fila">
            {/* Secundario: contarnos cómo le fue es un favor que nos hace, no lo
                que vino a hacer. El negro del cierre es el informe (D-159). */}
            <a class="boton" data-secundario href={url}>
              {t('fb.mailCta')}
            </a>
          </div>
          <p class="apoyo">{t('fb.queViaja')}</p>

          {/* El camino formal, para quien quiera que quede en el repositorio. Era
              un bloque aparte que preguntaba casi lo mismo: ahora se despliega
              acá, después de la misma respuesta (D-160). */}
          <p class="apoyo">
            {t('vD2')} {t('vSinDatos')}
          </p>
          <div class="fila">
            <button type="button" onClick={() => void preparar()}>
              {t('vBtn')}
            </button>
          </div>
          {bajada ? <p class="apoyo">{t('vListo', { v: bajada })}</p> : null}
        </>
      )}
    </section>
  );
}

/* El mapa de un hallazgo: los polígonos que nombra, marcados con línea punteada
   gruesa sobre el mapa de trabajo (pedido de Gon, 30-11-2026).

   Se dibuja el mapa DE TRABAJO y no el archivo original: después de una reparación
   los polígonos ya no son los mismos, y los números del hallazgo son los de ahora.
   Un número que no esté en el mapa no marca nada, no rompe. */
function MapaDelHallazgo({
  e,
  t,
  idioma,
  registros,
  regla,
}: {
  e: Props['e'];
  t: Props['t'];
  idioma: Props['idioma'];
  registros: readonly number[];
  regla: string;
}) {
  const l = e.lectura;
  const mapa = mapaDeTrabajo(e);
  if (!l || !mapa) return null;

  /* G04 sabe el punto exacto donde el contorno se cruza. Marcar el polígono entero
     no alcanza cuando tiene cuatrocientos vértices. */
  const puntos =
    regla === 'G04'
      ? revisarGeometria(mapa.registros).flatMap((p) => (p.punto ? [p.punto] : []))
      : [];

  const porDosis = repartoDe(e);
  const { cortes, metodo } = cortesDe(porDosis.map((d) => d.dosis));
  // el mapa de un hallazgo pinta la rampa del primer producto
  const clases = clasificar(
    mapa.dosis.map((d) => d[0] ?? null),
    cortes,
  );
  const marcados = new Set(registros);
  const enElMapa = mapa.registros.filter((r) => marcados.has(r.numero)).length;

  return (
    <div class="hallazgo-mapa">
      <VistaPrevia
        lectura={l}
        registros={mapa.registros}
        crs={mapa.crs}
        clases={clases}
        porDosis={porDosis}
        unidad={productosDe(e)[0].unidad}
        metodo={metodo}
        marcados={marcados}
        {...(puntos.length > 0 ? { puntos } : {})}
        t={t}
        idioma={idioma}
        {...(e.limite.clase === 'cargado' && e.limite.respuesta
          ? {
              limite: {
                lotes: e.limite.lotes,
                exclusiones: e.limite.exclusiones,
                crs: e.limite.leido.crs,
              },
            }
          : {})}
      />
      <p class="apoyo">
        {enElMapa === 1 ? t('verMapa1') : t('verMapaN', { n: entero(enElMapa, idioma) })}
        {puntos.length === 1 ? ` ${t('verMapaCruce1')}` : ''}
        {puntos.length > 1 ? ` ${t('verMapaCruce', { n: entero(puntos.length, idioma) })}` : ''}
      </p>
    </div>
  );
}
