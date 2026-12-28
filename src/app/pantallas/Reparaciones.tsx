/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Paso 5: reparaciones.

   Las dos reglas que mandan acá (docs/01 §6 y regla 3 del proyecto):
   - Ninguna reparación que cambie superficie o dosis se aplica sola.
   - El costo se muestra ANTES de aplicar: la opción se calcula sobre una copia y
     lo que se ve es el resultado real, no una estimación.

   Seguir sin resolver un bloqueo solo existe en modo experto y exige justificación
   escrita. Al apagar el modo, el bloqueo vuelve y queda registrado. */

import { Banda } from '../../ui/Banda';
import { dichoDe } from '../../i18n/error';
import type { Dicho } from '../../i18n/index';
import { decir, dosis as fDosis, entero, factor as fFactor, hectareas, porcentaje } from '../../i18n/formato';
import {
  aplicar,
  fragmentosQueDeja,
  OPCION,
  opcionesPara,
  perdidaAlRedondear,
  type CambioDelLimite,
  type Entorno,
  type IdReparacion,
} from '../../engine/reparaciones';
import { contarFragmentos } from '../../engine/limite/recortar';
import { limiteCon } from '../limite-app';
import { reglasQueEmpeoran } from '../../engine/motor';
import { cambiaAlgo, delProducto, medir, type Cifras, type Presupuesto } from '../../engine/mapa';
import {
  auditoriaDe,
  contextoCon,
  entornoDe,
  mapaDeTrabajo,
  productosDe,
  repartoDe,
} from '../auditoria';
import { clasificar, cortesDe, VistaPrevia } from '../../ui/VistaPrevia';
import type { Producto } from '../../engine/contexto';
import { registrarDecision } from '../bitacora-app';
import { baseDe, factorDelTotal } from '../../config/unidades';
import { CONFIG } from '../../config/app';
import type { Props } from './tipos';

/* Lo que cuesta cada opción, calculado UNA vez por mapa (D-217).

   **Por qué no alcanza `useMemo`.** Estaba acá adentro, con las dependencias
   correctas, y aun así recalculaba: `useMemo` vive en el componente, y salir de la
   pantalla lo desmonta. Volver a entrar arrancaba con el guardado vacío. Medido con
   el archivo real de un cliente, entrar a Reparaciones trababa el hilo 717, 716 y
   671 ms en tres entradas seguidas, porque mostrar lo que cuesta «recortar al
   límite» es recortar los 956 registros de verdad (regla 3: el costo se muestra
   antes de aplicar, y es el resultado real, no una estimación).

   Guardado a nivel módulo, sobrevive a la navegación. Es el mismo patrón de D-211
   y D-212: la cuenta se hace una vez y queda hecha.

   La clave es el mapa, y además se compara TODO con lo que se calculó. Antes se
   comparaban solo el equipo y el límite: cambiar el ancho de trabajo seguía mostrando,
   y aplicando, la cuenta hecha con el ancho anterior (D-265). */
type ResultadoDeOpcion =
  | { ok: true; r: ReturnType<typeof aplicar> }
  | { ok: false; id: IdReparacion; error: Dicho };

const costoGuardado = new WeakMap<
  object,
  { pendientes: string; entorno: Entorno; resultados: ResultadoDeOpcion[] }
>();

/** ¿Se calcularía lo mismo? Se miran todos los campos, los de hoy y los que se sumen.
    Los que son grandes —el perfil, los lotes— no se rearman, así que alcanza con que
    sean el mismo; la conversión se arma en cada pintado y se compara por lo que dice. */
function mismoEntorno(a: Entorno, b: Entorno): boolean {
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Entorno>;
  return [...claves].every(
    (k) =>
      Object.is(a[k], b[k]) ||
      (k === 'conversion' && JSON.stringify(a[k]) === JSON.stringify(b[k])),
  );
}

function costoDeCadaOpcion(
  mapa: NonNullable<ReturnType<typeof mapaDeTrabajo>>,
  pendientes: string[],
  entorno: Entorno,
): ResultadoDeOpcion[] {
  const clave = mapa as unknown as object;
  const firma = pendientes.join(',');
  const guardado = costoGuardado.get(clave);
  if (guardado && guardado.pendientes === firma && mismoEntorno(guardado.entorno, entorno)) {
    return guardado.resultados;
  }

  const resultados = opcionesPara(pendientes, entorno)
    .map((o): ResultadoDeOpcion => {
      try {
        return { ok: true, r: aplicar(o.id, mapa, entorno) };
      } catch (err) {
        return { ok: false, id: o.id, error: dichoDe(err).mensaje };
      }
    })
    // una opción que no cambia nada en ESTE mapa no se ofrece: simplificar no
    // tiene nada que sacar si los polígonos ya son rectángulos, y reducir clases
    // no hace nada si ya hay tres
    /* Las del límite devuelven el mapa igual que entró —el cambio está en los
       lotes—, así que este filtro las descartaría todas. Que haya algo que
       reparar en el límite lo decide `opcionesPara`. */
    .filter(
      (x) =>
        !x.ok || cambiaAlgo(x.r.presupuesto) || Boolean(x.r.cambiaLimite) || Boolean(x.r.cambiaSistema),
    )
    /* Y la que se lleva el mapa entero tampoco. Pasaba al recortar contra un límite de
       otro lote: se ofrecía quedarse sin ningún polígono (D-266). */
    .filter((x) => !x.ok || x.r.mapa.registros.length > 0);

  costoGuardado.set(clave, { pendientes: firma, entorno, resultados });
  return resultados;
}

/** Las que cortan polígonos, que son las que dejan astillas. */
const CORTAN: ReadonlySet<string> = new Set(['recortar-al-limite', 'quitar-sobre-exclusiones']);

/** Solo para las pruebas: que puedan contar cuántas veces se hace la cuenta, sin
    depender de cuánto tarda una máquina cargada. */
export const costoDeCadaOpcionParaPruebas = costoDeCadaOpcion;

export function Reparaciones(props: Props) {
  const { e, t, idioma } = props;
  const mapa = mapaDeTrabajo(e);
  const auditoria = auditoriaDe(e);
  /* Se ofrecen reparaciones para TODO lo que tiene una, no solo para los bloqueos.
     L05 («hay dosis fuera del límite») es una advertencia y se resuelve recortando;
     M04 también advierte y se resuelve recortando al rango. Mirar solo los bloqueos
     dejaba la pantalla vacía con hallazgos que sí tenían qué hacer. */
  const pendientes = [
    ...new Set(
      auditoria.hallazgos
        .filter((h) => h.sev === 'bloquea' || h.resolverEn === 'reparaciones')
        .map((h) => h.id),
    ),
  ];

  /* Lo que el modo experto no puede saltear no va en la tarjeta de seguir sin
     resolver: sería un botón que no destraba (D-257). */
  const noSeSaltean = new Set(auditoria.hallazgos.filter((h) => h.noSeSaltea).map((h) => h.id));
  const salteables = pendientes.filter((id) => !noSeSaltean.has(id));

  const entorno = entornoDe(e);

  /* Qué ofrecer, que no es lo mismo que qué está pendiente (D-267):
     - «M02#2» es M02 dicho del segundo producto, y se resuelve con lo de M02;
     - después de cortar, L05 queda en orden, y con él se iba la opción de fundir las
       astillas justo cuando aparecían. */
  const conQue = [
    ...new Set([
      ...pendientes.map((id) => id.replace(/#\d+$/, '')),
      ...(e.aplicadas.some((id) => CORTAN.has(id)) ? ['astillas'] : []),
    ]),
  ];

  // cada opción se calcula sobre una copia: así se puede mostrar el costo real
  // sin haber tocado nada
  const resultados = mapa ? costoDeCadaOpcion(mapa, conQue, entorno) : [];

  if (!mapa) return null;

  return (
    <>
      <div>
        <h1>{t('pTitle')}</h1>
        <p>{t('pLead')}</p>
      </div>

      {e.aplicadas.length > 0 ? <Aplicadas {...props} /> : null}

      {resultados.length === 0 && e.aplicadas.length === 0 ? (
        <section class="tarjeta">
          <h3>{pendientes.length === 0 ? t('pEmptyT') : t('repNingunaT')}</h3>
          <p>{pendientes.length === 0 ? t('pEmptyD') : t('repNingunaD')}</p>
        </section>
      ) : null}

      <ul class="opciones">
        {resultados.map((x) =>
          x.ok ? (
            <Opcion key={x.r.opcion.id} {...props} resultado={x.r} />
          ) : (
            <li key={x.id} class="tarjeta">
              <Banda sev="informa" rotulo={t('arcErrorT')}>
                {decir(x.error, t, idioma)}
              </Banda>
            </li>
          ),
        )}
      </ul>

      {e.aplicadas.length > 0 ? <ComoQuedo {...props} /> : null}

      {salteables.length > 0 ? <SeguirSinResolver {...props} pendientes={salteables} /> : null}
    </>
  );
}

/** El mapa como quedó después de las reparaciones aplicadas (D-237).

    **Por qué.** La pantalla mostraba el costo de cada reparación en cifras —
    objetos, partes, vértices, hectáreas, producto— y una tabla de seis filas no
    dice si el lote quedó bien. Una reparación puede dar todas las cifras
    razonables y partir el mapa igual: borrar 924 manchones deja «-4,34 ha» en una
    celda y un lote agujereado que nadie vio.

    Va acá y no en el informe porque acá todavía se puede deshacer. */
function ComoQuedo({ e, t, idioma }: Props) {
  const mapa = mapaDeTrabajo(e);
  const l = e.lectura;
  if (!mapa || !l) return null;

  const porDosis = repartoDe(e);
  const { cortes, metodo } = cortesDe(porDosis.map((d) => d.dosis));
  const clases = clasificar(
    mapa.dosis.map((d) => d[0] ?? null),
    cortes,
  );

  return (
    <section class="tarjeta">
      <h3>{t('repVistaT')}</h3>
      <p class="apoyo">
        {e.aplicadas.length === 1
          ? t('repVistaD1', { n: '1' })
          : t('repVistaD', { n: entero(e.aplicadas.length, idioma) })}
      </p>
      <VistaPrevia
        lectura={l}
        registros={mapa.registros}
        crs={mapa.crs}
        clases={clases}
        porDosis={porDosis}
        unidad={productosDe(e)[0].unidad}
        metodo={metodo}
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
    </section>
  );
}

/* Las que pueden terminar ocupando más que antes: agrandar un manchón lo puede encimar
   con el de al lado, y sacar vértices corre los bordes. Las que remuestrean arman una
   grilla nueva, que no se pisa, y las demás recortan o juntan. */
const OCUPAN_MAS: ReadonlySet<IdReparacion> = new Set(['agrandar-al-ancho', 'simplificar']);

function Opcion({ e, set, t, idioma, resultado }: Props & { resultado: ReturnType<typeof aplicar> }) {
  const { opcion, presupuesto: p, familia, mapa } = resultado;
  const declaradaTecnicaPeroNo = opcion.familiaDeclarada === 'tecnica' && familia === 'con-costo';

  /* Qué regla empeora si se aplica esto. Se calcula sobre una copia y se muestra
     ANTES de confirmar, no después (F-R17). El caso típico: recortar al límite
     parte manchones y sube los polígonos por encima del máximo del equipo. */
  /* Para la conversión de unidad, el estado de «después» lleva la conversión
     puesta: si no, se compararían dosis ya convertidas contra la unidad vieja y
     M04 avisaría que empeora justo cuando por fin se puede comparar.
     Para la del límite lleva el límite ya reparado, por lo mismo: sin eso, L04 y
     L07 se medirían contra el lote viejo y se verían iguales. */
  const limiteDespues = resultado.cambiaLimite ? limiteCon(e.limite, mapaDeTrabajo(e), true) : null;
  const estadoDespues = {
    ...e,
    ...(resultado.cambiaUnidad ? { conversion: resultado.cambiaUnidad } : {}),
    ...(limiteDespues ? { limite: limiteDespues } : {}),
  };
  const antes = contextoCon(e, mapaDeTrabajo(e) ?? mapa);
  const despues = contextoCon(estadoDespues, mapa, OCUPAN_MAS.has(opcion.id));
  const empeoran = antes && despues ? reglasQueEmpeoran(antes, despues) : [];

  // cuántas astillas deja: después se van a poder fundir, con su propia confirmación
  const fragmentos = fragmentosQueDeja(resultado, entornoDe(e));

  /* Las astillas que HAY, medidas sobre el mapa de ahora. La frase de absorber
     habla de las que va a fundir, así que su `n` y sus `ha` tienen que salir del
     mismo momento. Antes `n` se contaba DESPUÉS de la reparación y las `ha` eran
     lo que la reparación movía: por eso salía «Quedan 0 pedazos, que suman 4,34
     ha», dos momentos distintos en la misma oración (Gon, 21-12-2026). */
  const astillas = contarFragmentos(mapaDeTrabajo(e) ?? mapa, entornoDe(e).fragmentoMinimoHa);

  const u = resultado.cambiaUnidad;

  /* Lo que se pierde al redondear. Está en la tabla, en la fila del producto, pero
     ahí es una cifra más entre seis: si la conversión se come la prescripción
     entera, eso se dice con todas las letras y no se deja para que lo note quien
     esté mirando la columna correcta. */
  const antesP = productosDe(e)[0];
  const despuesP = productosDe(estadoDespues)[0];
  const perdida = perdidaAlRedondear(
    resultado,
    factorDelTotal(antesP.unidad, antesP.distanciaSurco),
    factorDelTotal(despuesP.unidad, despuesP.distanciaSurco),
  );
  const redondeoNotable =
    perdida && Math.abs(perdida.relativo) > CONFIG.toleranciaTecnica ? perdida : null;

  /* Las cifras que van DENTRO del texto de la opción (D-236).

     Hasta acá el detalle se pintaba con `t(opcion.detalle)` pelado, sin segundo
     argumento, así que los textos que llevan variables salían con las llaves a la
     vista: «Se quitan {ha} ha… Polígonos: de {from} a {to}». Las cifras estaban
     ahí al lado, en la tabla de costo, pero la frase que explica QUÉ se quita no
     las tenía. Son tres opciones y se arreglan juntas; el resto no lleva
     variables y `t` las deja igual. */
  /* ¿Se lleva una parte grande de lo tratado? Solo cuenta lo que QUITA: una
     reparación que agranda también mueve mucho, y eso no es lo mismo que perder
     superficie prescripta. */
  const quitaDemasiado =
    p.antes.hectareas > 0 &&
    p.delta.hectareas < 0 &&
    Math.abs(p.delta.hectareas) / p.antes.hectareas > CONFIG.quitaDemasiado;

  const varsDelDetalle = {
    /* Siempre en positivo: el signo lo pone la frase («se quitan»), y un
       «se quitan -0,58 ha» se lee al revés de lo que pasa. */
    ha:
      opcion.id === 'absorber-fragmentos'
        ? hectareas(astillas.hectareas, idioma)
        : hectareas(Math.abs(p.delta.hectareas), idioma),
    from: entero(p.antes.objetos, idioma),
    to: entero(p.despues.objetos, idioma),
    n:
      opcion.id === 'quitar-sobre-exclusiones'
        ? entero(antes?.limite.clase === 'cargado' ? antes.limite.exclusiones.length : 0, idioma)
        : opcion.id === 'absorber-fragmentos'
          ? entero(astillas.cuantos, idioma)
          : entero(fragmentos.cuantos, idioma),
    min: hectareas(CONFIG.fragmentoMinimoHa, idioma),
  };

  const aplicarla = () => {
    void registrarDecision(e, set, {
      tipo: 'reparacion-aplicada',
      sobre: opcion.id,
      /* La bitácora guarda el factor con el que se multiplicó: sin él, el antes y
         el después de las dosis no se pueden volver a reconstruir. */
      detalle: u
        ? `${t(opcion.titulo)} · ${u.de} -> ${u.a} · x ${fFactor(u.factor, idioma)}`
        : /* La del límite no mueve ni una cifra de la prescripción, así que el antes
             y el después de la bitácora darían iguales. Lo que cambió son las
             hectáreas del lote, y van acá o no quedan en ningún lado (regla 11). */
          resultado.cambiaLimite
          ? `${t(opcion.titulo)} · ${hectareas(resultado.cambiaLimite.haAntes, idioma)} -> ${hectareas(
              resultado.cambiaLimite.haDespues,
              idioma,
            )} ha`
          : t(opcion.titulo),
      antes: p.antes,
      despues: p.despues,
    });
    /* La conversión es media reparación en el mapa y media en el estado: las dosis
       quedan en otra unidad y el estado tiene que decirlo. La del límite es toda
       en el estado: el mapa vuelve igual que entró. */
    set({
      seCayeron: false,
      mapa,
      aplicadas: [...e.aplicadas, opcion.id],
      ...(u ? { conversion: u } : {}),
      ...(limiteDespues ? { limite: limiteDespues } : {}),
    });
  };

  return (
    <li class="tarjeta">
      <div class="fila">
        <h3>{t(opcion.titulo)}</h3>
        <span class="etiqueta">{familia === 'tecnica' ? t('repTecnica') : t('repCosto')}</span>
      </div>
      <p>{t(opcion.detalle, varsDelDetalle)}</p>
      {opcion.nota ? (
        <p class="apoyo">
          {u ? t(opcion.nota, { de: u.de, a: u.a, f: fFactor(u.factor, idioma) }) : t(opcion.nota)}
        </p>
      ) : null}

      {declaradaTecnicaPeroNo ? (
        <Banda sev="advierte" rotulo={t('repDeclaradaT')}>
          {t('repDeclaradaD')}
        </Banda>
      ) : null}

      <TablaCosto
        p={p}
        t={t}
        idioma={idioma}
        productos={productosDe(e)}
        productosDespues={productosDe(estadoDespues)}
        cambiaLimite={resultado.cambiaLimite}
      />

      {familia === 'tecnica' ? <p class="apoyo">{t('repSinCosto')}</p> : null}

      {redondeoNotable && u ? (
        <Banda sev="advierte" rotulo={t('repUniRedT')}>
          {t('repUniRedD', {
            antes: entero(Math.round(redondeoNotable.antes), idioma),
            despues: entero(Math.round(redondeoNotable.despues), idioma),
            b: baseDe(despuesP.unidad),
            // `porcentaje` recibe el numero ya en porciento, no la fraccion
            pct: porcentaje(redondeoNotable.relativo * 100, idioma),
            a: u.a,
          })}
        </Banda>
      ) : null}

      {/* Una reparación que se lleva una parte grande de lo tratado no es una
          limpieza, aunque se llame así. La cifra ya está en la tabla, pero ahí es
          una entre seis: acá se dice sola y con el porcentaje (D-237). */}
      {quitaDemasiado ? (
        <Banda sev="advierte" rotulo={t('repQuitaMuchoT')}>
          {t('repQuitaMuchoD', {
            ha: hectareas(Math.abs(p.delta.hectareas), idioma),
            pct: porcentaje(Math.abs(p.delta.hectareas / p.antes.hectareas) * 100, idioma),
            obj: entero(Math.abs(p.delta.objetos), idioma),
          })}
        </Banda>
      ) : null}

      {empeoran.length > 0 ? (
        <Banda sev="advierte" rotulo={t('repEmpeoraT')}>
          {t('repEmpeoraD', { v: empeoran.map((h) => `${h.id}: ${t(h.titulo)}`).join(' · ') })}
        </Banda>
      ) : null}

      {fragmentos.cuantos > 0 && CORTAN.has(opcion.id) ? (
        <p class="apoyo">
          {t('repDejaFrag', {
            n: fragmentos.cuantos,
            min: hectareas(CONFIG.fragmentoMinimoHa, idioma),
          })}
        </p>
      ) : null}

      <div class="fila">
        <button type="button" data-primario onClick={aplicarla}>
          {t('apply')}
        </button>
      </div>
    </li>
  );
}

/** El antes, el después y el cambio de las seis cifras del presupuesto de error. */
function TablaCosto({
  p,
  t,
  idioma,
  productos,
  productosDespues,
  cambiaLimite,
}: {
  p: Presupuesto;
  t: Props['t'];
  idioma: Props['idioma'];
  productos: readonly Producto[];
  /** Los productos como quedan DESPUÉS de la reparación. Son distintos solo en la
      conversión de unidad, que es la única que cambia la unidad de las dosis: sin
      esto, la columna «después» mostraría los números nuevos con la etiqueta vieja. */
  productosDespues: readonly Producto[];
  /** Las hectáreas del lote, cuando la reparación es del límite. Sin esta fila la
      tabla saldría entera en «—» y parecería que no cuesta nada. */
  cambiaLimite: CambioDelLimite | undefined;
}) {
  /* El total va en la unidad que corresponda —litros, kilos, semillas— y no en «L»
     como decía antes con cualquier unidad. Con dosis por metro de surco y sin
     distanciamiento declarado no hay total que mostrar.

     Con dos productos hay dos filas de producto y dos de dosis media, cada una
     con el nombre de su columna: un total que no dice de qué es no se puede leer
     (D-130). Con uno solo, la tabla queda exactamente como estaba. */
  const varios = productos.length > 1;
  const rotulo = (clave: 'cProd' | 'cMedia' | 'cClases', prod: Producto) =>
    varios ? `${t(clave)} · ${prod.columna}` : t(clave);

  /* Cada fila trae los tres valores ya armados y no una función que lee las cifras.
     Es por la conversión de unidad: el antes y el después quedan en unidades
     distintas, así que el cambio no se puede sacar leyendo `delta` con una sola
     unidad. Donde no hay conversión, da exactamente lo mismo que antes. */
  type Fila = { rotulo: string; antes: string; despues: string; delta: string };

  const deLasCifras = (rot: string, leer: (c: Cifras) => string): Fila => {
    const antes = leer(p.antes);
    const despues = leer(p.despues);
    return { rotulo: rot, antes, despues, delta: antes === despues ? '—' : leer(p.delta) };
  };

  const filasDelProducto = (i: number): Fila[] => {
    const a = productos[i];
    const d = productosDespues[i] ?? a;
    if (!a || !d) return [];
    const fa = factorDelTotal(a.unidad, a.distanciaSurco);
    const fd = factorDelTotal(d.unidad, d.distanciaSurco);
    const total = (c: Cifras, factor: number | null, base: string) =>
      factor === null
        ? t('sinTotal')
        : `${entero(Math.round(delProducto(c, i).producto * factor), idioma)} ${base}`;

    const totalAntes = total(p.antes, fa, baseDe(a.unidad));
    const totalDespues = total(p.despues, fd, baseDe(d.unidad));
    /* El cambio del total se calcula sobre los dos totales ya llevados a su unidad
       base. Restar las cuentas crudas daría la diferencia entre 6 sem/m y 115.385
       sem/ha, que no es un número que signifique nada. */
    const cambioTotal =
      fa === null || fd === null
        ? t('sinTotal')
        : `${entero(
            Math.round(
              delProducto(p.despues, i).producto * fd - delProducto(p.antes, i).producto * fa,
            ),
            idioma,
          )} ${baseDe(d.unidad)}`;

    const mediaAntes = `${fDosis(delProducto(p.antes, i).dosisMedia, idioma)} ${a.unidad}`;
    const mediaDespues = `${fDosis(delProducto(p.despues, i).dosisMedia, idioma)} ${d.unidad}`;
    const cambioMedia =
      a.unidad === d.unidad && mediaAntes !== mediaDespues
        ? `${fDosis(delProducto(p.delta, i).dosisMedia, idioma)} ${a.unidad}`
        : '—';

    return [
      {
        rotulo: rotulo('cProd', a),
        antes: totalAntes,
        despues: totalDespues,
        delta: totalAntes === totalDespues ? '—' : cambioTotal,
      },
      {
        rotulo: rotulo('cMedia', a),
        antes: mediaAntes,
        despues: mediaDespues,
        // dos unidades distintas no se restan
        delta: cambioMedia,
      },
      /* Cuántos valores de dosis distintos quedan. Es la cifra que faltaba y la
         que más decide cuál criterio conviene: con el archivo real de Gon,
         remuestrear al promedio dejaba 312 valores donde el mapa tenía 3, y eso
         no se veía en ningún lado hasta aplicarlo (21-12-2026). Un monitor con
         tope de clases lo rechaza, y un mapa de tres zonas deja de serlo. */
      {
        rotulo: rotulo('cClases', a),
        antes: entero(delProducto(p.antes, i).repartoDosis.size, idioma),
        despues: entero(delProducto(p.despues, i).repartoDosis.size, idioma),
        delta:
          delProducto(p.antes, i).repartoDosis.size === delProducto(p.despues, i).repartoDosis.size
            ? '—'
            : entero(
                delProducto(p.despues, i).repartoDosis.size -
                  delProducto(p.antes, i).repartoDosis.size,
                idioma,
              ),
      },
    ];
  };

  const filas: Fila[] = [
    deLasCifras(t('cObj'), (c) => entero(c.objetos, idioma)),
    deLasCifras(t('cPartes'), (c) => entero(c.partes, idioma)),
    deLasCifras(t('cVert'), (c) => entero(c.vertices, idioma)),
    deLasCifras(t('cHa'), (c) => hectareas(c.hectareas, idioma)),
    ...productos.flatMap((_, i) => filasDelProducto(i)),
    ...(cambiaLimite
      ? [
          {
            rotulo: t('cLote'),
            antes: hectareas(cambiaLimite.haAntes, idioma),
            despues: hectareas(cambiaLimite.haDespues, idioma),
            delta: hectareas(cambiaLimite.haDespues - cambiaLimite.haAntes, idioma),
          },
        ]
      : []),
  ];

  return (
    <table class="datos costo">
      <caption>{t('costT')}</caption>
      <thead>
        <tr>
          <th scope="col"></th>
          <th scope="col">{t('repAntes')}</th>
          <th scope="col">{t('repDespues')}</th>
          <th scope="col">{t('repDelta')}</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((f) => (
          <tr key={f.rotulo} data-cambia={f.antes !== f.despues ? 'si' : undefined}>
            <th scope="row">{f.rotulo}</th>
            <td class="cifra">{f.antes}</td>
            <td class="cifra">{f.despues}</td>
            <td class="cifra">{f.delta}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Lo que ya se aplicó, con deshacer. Deshacer saca la última y lo registra. */
function Aplicadas({ e, set, t, idioma }: Props) {
  const deshacer = () => {
    const ultima = e.aplicadas.at(-1);
    if (!ultima || !e.lectura) return;
    // se rehace desde el original: deshacer no puede dejar un mapa a medias
    const quedan = e.aplicadas.slice(0, -1);
    let m = mapaDeTrabajo({ ...e, mapa: null, aplicadas: [] });
    if (!m) return;
    /* El límite también se rehace desde el archivo, y antes que el mapa: si la que
       se deshizo era la de L08, los huecos tienen que volver, y recortar al límite
       se tiene que rehacer contra el límite que corresponde y no contra el de ahora. */
    const limite = limiteCon(e.limite, m, quedan.includes('quitar-huecos-del-limite'));
    const entorno = entornoDe({ ...e, limite });
    for (const id of quedan) m = aplicar(id as IdReparacion, m, entorno).mapa;

    void registrarDecision(e, set, {
      tipo: 'reparacion-deshecha',
      sobre: ultima,
      detalle: t('undo'),
    });
    /* Si la que se deshizo era la conversión, el estado tiene que volver a la
       unidad declarada: el mapa que se acaba de rehacer está en esa. */
    set({
      // sin ninguna aplicada se vuelve al del archivo, y no a una copia
      mapa: quedan.length > 0 ? m : null,
      aplicadas: quedan,
      conversion: quedan.includes('convertir-unidad') ? e.conversion : null,
      limite,
    });
  };

  const cifras = medir(mapaDeTrabajo(e) ?? { registros: [], dosis: [] });

  return (
    <section>
      <h2>{t('applied')}</h2>
      {/* Aplicar una reparación cambia el mapa y la lista es el único acuse: sin
          región viva, un lector de pantalla no lo anuncia. */}
      <ol class="avisos" aria-live="polite">
        {e.aplicadas.map((id, i) => (
          <li key={`${id}-${i}`}>{t(OPCION(id).titulo)}</li>
        ))}
      </ol>
      <table class="datos">
        <tbody>
          <tr>
            <th scope="row">{t('cObj')}</th>
            <td class="cifra">{entero(cifras.objetos, idioma)}</td>
          </tr>
          <tr>
            <th scope="row">{t('cHa')}</th>
            <td class="cifra">{hectareas(cifras.hectareas, idioma)}</td>
          </tr>
        </tbody>
      </table>
      <div class="fila">
        <button type="button" onClick={deshacer}>
          {t('undo')}
        </button>
      </div>
    </section>
  );
}

/** Seguir con el bloqueo sin resolver: solo en modo experto y con justificación
    escrita, como pide docs/01 §7.

    Con el modo apagado la tarjeta igual aparece, explicando que la opción existe y
    qué cuesta. Antes no aparecía, y desde un bloqueo no había forma de enterarse:
    quien no podía arreglar el archivo se quedaba sin salida (pedido de Gon,
    30-11-2026). Lo que NO cambia es la regla: para saltearlo hay que prender el
    modo experto; lo que se escribe es opcional.

    El mínimo de diez caracteres se sacó por decisión de Gon (P-18, D-195): era una
    propuesta sin confirmar y medía el largo del texto, no si decía algo. El campo
    sigue, y lo que se escriba sigue yendo a la bitácora y al informe: lo único que
    cambia es que ya no frena el botón. */
function SeguirSinResolver({ e, set, t, pendientes }: Props & { pendientes: string[] }) {
  if (!e.modoExperto) {
    return (
      <section class="tarjeta">
        <h3>{t('expSeguirT')}</h3>
        <p>{t('expSeguirOff')}</p>
        <div class="fila">
          <button type="button" onClick={() => set({ modoExperto: true })}>
            {t('expSeguirPrender')}
          </button>
        </div>
      </section>
    );
  }

  const saltear = () => {
    void registrarDecision(e, set, {
      tipo: 'bloqueo-salteado',
      sobre: pendientes.join(', '),
      detalle: t('expSeguirT'),
      justificacion: e.justificacion.trim(),
      ...(e.responsable ? { responsable: e.responsable } : {}),
    });
    set((v) => ({ salteados: new Set([...v.salteados, ...pendientes]) }));
  };

  return (
    <section class="tarjeta">
      <div class="fila">
        <h3>{t('expSeguirT')}</h3>
        <span class="etiqueta">{t('expert')}</span>
      </div>
      <p>{t('expSeguirD')}</p>
      <label class="campo">
        <span>{t('exp.justif.label')}</span>
        <textarea
          rows={2}
          placeholder={t('skipPh')}
          value={e.justificacion}
          onInput={(ev) => set({ justificacion: ev.currentTarget.value })}
        />
      </label>
      <div class="fila">
        <button type="button" onClick={saltear}>
          {t('expSeguirT')}
        </button>
      </div>
    </section>
  );
}
