/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Reglas del límite del lote: G07 y L01 a L07 (docs/06 §5.2).

   Dos cosas valen para todas:

   - **Sin límite, quedan no evaluadas**, con el motivo, y el informe las lista en
     «Verificaciones no realizadas» (D-46). No se dan por aprobadas.
   - **Un problema del límite no frena la prescripción** (D-47): esos hallazgos
     llevan `alcance: 'limite'`. La persona lo arregla o sigue sin límite, y lo que
     elija queda en la bitácora.

   Los textos salen del juego de claves del anexo (`i18n/patch-limite`), que ya
   trae el estado «en orden» de cada regla además del problema. */

import {
  limiteUsable,
  nada,
  noEvaluada,
  noSePuede,
  soloHallazgos,
  type Contexto,
  type EstadoLimite,
  type Hallazgo,
  type Motivo,
  type Regla,
  type Salida,
} from './contexto';
import { compatibles, describir } from '../io/prj';
import { CONFIG } from '../config/app';
import type { Medida } from '../i18n/index';

/** Hectáreas para un hallazgo: la cifra cruda, con dos decimales pedidos.

    No devuelve texto a propósito. El motor no sabe el idioma, así que el
    separador decimal lo pone la pantalla (`medidasLegibles`, D-249). */
const ha2 = (n: number): Medida => ({ n, d: 2 });

/** Por qué L04 a L07 no tienen con qué trabajar. Son tres cosas distintas y la
    persona hace algo distinto con cada una: esperar, revisar la geometría, o decir
    qué es cada polígono. Decir «falta indicar» cuando ya se indicó la mandaba a
    buscar un problema que no era (D-262). */
const porQueNoHayMedida = (
  c: Contexto,
  l: Extract<EstadoLimite, { clase: 'cargado' }>,
): Motivo => {
  if (c.midiendoLimite) return 'limite-midiendose';
  const hayContraQue = l.respuesta !== null && l.lotes.length + l.exclusiones.length > 0;
  return hayContraQue ? 'limite-sin-medir' : 'falta-L02';
};

const pct1 = (n: number): Medida => ({ n: n * 100, u: '%', d: 1 });

/* Lo que no se pudo comparar (D-262, D-263). Queda «no evaluada» en el informe y
   además es una advertencia que hay que confirmar: en el grupo plegado de las no
   evaluadas se podía exportar sin haberla visto. El id es propio para que confirmar
   «se pisan con la misma dosis» no confirme también esto. */
function loQueNoSeComparo(sin: Contexto['solapesSinComparar']): Salida {
  if (sin !== 'todos' && sin.length === 0) return nada;
  return {
    hallazgos: [
      {
        id: 'G07b',
        sev: 'advierte',
        titulo: 'fG07bT',
        ...(sin === 'todos'
          ? { detalle: 'fG07bTodosD' }
          : { detalle: 'fG07bD', vars: { n: sin.length }, registros: [...sin] }),
        seConfirma: true,
      },
    ],
    noVerificables: noEvaluada('G07', 'solapes-sin-comparar').noVerificables,
  };
}

/* ---------- G07: la prescripción solapada consigo misma ---------- */
/* No es del límite, pero entra con él: hasta ahora nadie miraba si dos polígonos
   de la prescripción se pisan. Con dosis distintas, el valor en esa zona no está
   definido y el monitor hace lo que quiere. Con la misma dosis, la superficie se
   cuenta dos veces en el balance. */
const G07: Regla = {
  id: 'G07',
  que: 'los polígonos de la prescripción no se pisan entre sí',
  aplicaA: 'prescripcion',
  mideEnElTerreno: true,
  evaluar: (c) => {
    /* Todavía no se sabe: la búsqueda corre en otro hilo (D-210). No es limpia. */
    if (c.solapes === null) return noEvaluada('G07', 'solapes-calculandose');
    const falto = loQueNoSeComparo(c.solapesSinComparar);
    if (c.solapes.length === 0) return falto;
    const masLoQueFalto = (h: Hallazgo): Salida => ({
      ...falto,
      hallazgos: [h, ...falto.hallazgos],
    });
    // distintas en cualquiera de los productos (D-130)
    const distintas = c.solapes.filter((s) => !s.iguales);
    const ha = c.solapes.reduce((a, b) => a + b.ha, 0);

    if (distintas.length > 0) {
      return masLoQueFalto({
        id: 'G07',
        sev: 'bloquea',
        titulo: 'fG07T',
        detalle: 'fG07D',
        vars: { ha: ha2(ha), n: distintas.length },
        registros: [...new Set(distintas.flatMap((s) => [s.a, s.b]))],
        seConfirma: false,
      });
    }
    return masLoQueFalto({
      id: 'G07',
      sev: 'advierte',
      titulo: 'fG07wT',
      detalle: 'fG07wD',
      vars: { ha: ha2(ha) },
      registros: [...new Set(c.solapes.flatMap((s) => [s.a, s.b]))],
      seConfirma: true,
      resolverEn: 'reparaciones',
      resolverCon: 'seeRep',
    });
  },
};

/* ---------- L01: anillos y huecos coherentes ---------- */
const L01: Regla = {
  id: 'L01',
  que: 'los anillos del límite y sus huecos son coherentes',
  aplicaA: 'limite',
  requiere: ['limite'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    /* El lector ya clasificó por contención (L01 es su regla). Lo que no pudo
       resolver vino en los avisos: o la superficie cambia según cómo se lea la
       orientación, o hay un hueco que no cuelga de ningún exterior. */
    const ambiguo = l.leido.avisos.some((a) => a.clave === 'leeLim.ambiguo');
    const sueltos = l.leido.avisos.filter((a) => a.clave === 'leeLim.anilloSuelto').length;
    if (!ambiguo && sueltos === 0) return nada;

    return soloHallazgos({
      id: 'L01',
      sev: 'bloquea',
      alcance: 'limite',
      titulo: 'fL01T',
      detalle: 'fL01D',
      vars: { n: sueltos },
      seConfirma: false,
      resolverEn: 'limite',
      resolverCon: 'limFix',
    });
  },
};

/* ---------- L02: qué es cada polígono ---------- */
/* Pregunta previa, no un hallazgo de algo roto: sin la respuesta no se sabe qué es
   lote y qué es exclusión, y L04 a L07 no pueden correr. */
const L02: Regla = {
  id: 'L02',
  que: 'qué polígono del límite es lote y cuál es exclusión',
  aplicaA: 'limite',
  requiere: ['limite'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    // con un solo polígono y sin huecos no hay nada que preguntar
    const simple = l.leido.poligonos.length === 1 && (l.leido.poligonos[0]?.huecos.length ?? 0) === 0;
    if (simple) return nada;

    if (!l.respuesta) {
      return soloHallazgos({
        id: 'L02',
        sev: 'advierte',
        alcance: 'limite',
        titulo: 'fL02T',
        detalle: 'fL02D',
        vars: { n: l.leido.poligonos.length },
        seConfirma: false,
        resolverEn: 'limite',
        resolverCon: 'limQConfirm',
      });
    }
    return soloHallazgos({
      id: 'L02',
      sev: 'listo',
      titulo: 'fL02oT',
      detalle: 'fL02oD',
      vars: { lotes: l.lotes.length, excl: l.exclusiones.length },
      seConfirma: false,
    });
  },
};

/* ---------- L03: vértices repetidos y astillas ---------- */
const L03: Regla = {
  id: 'L03',
  que: 'el límite no tiene vértices repetidos ni anillos degenerados',
  aplicaA: 'limite',
  requiere: ['limite'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    let repetidos = 0;
    let degenerados = 0;
    for (const p of l.leido.poligonos) {
      for (const anillo of [p.exterior, ...p.huecos]) {
        if (anillo.length < 4) degenerados++;
        for (let i = 1; i < anillo.length; i++) {
          const a = anillo[i - 1] as readonly [number, number];
          const b = anillo[i] as readonly [number, number];
          if (a[0] === b[0] && a[1] === b[1]) repetidos++;
        }
      }
    }
    if (repetidos === 0 && degenerados === 0) return nada;
    return soloHallazgos({
      id: 'L03',
      sev: 'informa',
      alcance: 'limite',
      titulo: 'fL03T',
      detalle: 'fL03D',
      vars: { n: repetidos, m: degenerados },
      seConfirma: false,
    });
  },
};

/* ---------- L04: ubicación ---------- */
/* La segunda opinión sobre el CRS: si la prescripción no cae donde está el lote,
   algo anda mal, y puede ser el lote equivocado, el sistema de coordenadas o los
   ejes invertidos. La app lo muestra como pista; no cambia nada sola (D-52). */
const L04: Regla = {
  id: 'L04',
  que: 'la prescripción cae dentro del límite',
  aplicaA: 'relacion',
  mideEnElTerreno: true,
  requiere: ['limite'],
  depende: ['L02'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    if (!l.medida) {
      const motivo = porQueNoHayMedida(c, l);
      if (motivo !== 'limite-sin-medir') return noEvaluada('L04', motivo);
      /* La cuenta falló. En el grupo plegado de las no evaluadas se exportaba sin
         haberlo visto, así que se confirma, como G07b (P-92). */
      return {
        hallazgos: [
          {
            id: 'L04b',
            sev: 'advierte',
            alcance: 'limite',
            titulo: 'fL04bT',
            detalle: 'fL04bD',
            seConfirma: true,
          },
        ],
        noVerificables: noEvaluada('L04', motivo).noVerificables,
      };
    }
    const { haDentro, haTratadas } = l.medida;
    /* Sin superficie tratada no hay nada que comparar: queda sin evaluar y el
       informe lo dice. Antes devolvia «nada», que es aprobar en silencio. */
    if (haTratadas === 0) return noEvaluada('L04', 'sin-superficie');
    /* Recortar y unir no dan exactamente lo mismo: con un contorno cruzado la
       interseccion puede salir unos metros cuadrados por encima del total y el
       porcentaje se iba a 100,1 %. Un numero asi no se puede mostrar. */
    const proporcion = Math.min(1, haDentro / haTratadas);

    if (proporcion === 0) {
      return soloHallazgos({
        id: 'L04',
        sev: 'bloquea',
        alcance: 'limite',
        titulo: 'fL04T',
        detalle: 'fL04D',
        vars: { pct: pct1(0) },
        seConfirma: false,
        resolverEn: 'limite',
        resolverCon: 'limFix',
      });
    }
    if (proporcion < c.superposicionMinima) {
      return soloHallazgos({
        id: 'L04',
        sev: 'advierte',
        alcance: 'limite',
        titulo: 'fL04T',
        detalle: 'fL04D',
        vars: { pct: pct1(proporcion) },
        seConfirma: true,
      });
    }
    return soloHallazgos({
      id: 'L04',
      sev: 'listo',
      titulo: 'fL04oT',
      detalle: 'fL04oD',
      vars: { pct: pct1(proporcion) },
      seConfirma: false,
    });
  },
};

/* ---------- L05: dosis fuera del límite ---------- */
const L05: Regla = {
  id: 'L05',
  que: 'no hay dosis fuera del límite del lote',
  aplicaA: 'relacion',
  mideEnElTerreno: true,
  requiere: ['limite'],
  depende: ['L02'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    if (!l.medida) return noEvaluada('L05', porQueNoHayMedida(c, l));
    const { haFuera, haTratadas, registrosFuera, distanciaMaximaM } = l.medida;

    /* Con 0 ha tratadas no se reviso nada. Decir «toda la dosis esta dentro del
       limite» en un archivo sin poligonos es un verde falso. */
    if (haTratadas === 0) return noEvaluada('L05', 'sin-superficie');

    if (haFuera === 0) {
      return soloHallazgos({
        id: 'L05',
        sev: 'listo',
        titulo: 'fL05oT',
        detalle: 'fL05oD',
        vars: { n: c.mapa.registros.length },
        seConfirma: false,
      });
    }

    const proporcion = haFuera / haTratadas;
    /* La distancia al borde es lo que distingue un error de GPS de uno grueso:
       tres metros es ruido de medición, cien metros es otro lote. */
    const vars = {
      ha: ha2(haFuera),
      pct: pct1(proporcion),
      m: Math.round(distanciaMaximaM),
      n: registrosFuera.length,
    };

    return soloHallazgos(
      proporcion > c.excedenteTolerado
        ? {
            id: 'L05',
            sev: 'advierte',
            titulo: 'fL05T',
            detalle: 'fL05D',
            vars,
            registros: registrosFuera.map((x) => x.registro),
            seConfirma: true,
            resolverEn: 'reparaciones',
            resolverCon: 'seeRep',
          }
        : {
            id: 'L05',
            sev: 'informa',
            titulo: 'fL05iT',
            detalle: 'fL05iD',
            vars,
            registros: registrosFuera.map((x) => x.registro),
            seConfirma: false,
          },
    );
  },
};

/* ---------- L06: dosis sobre exclusiones ---------- */
/* Sin tolerancia más allá del ruido: una laguna o una casa con dosis encima no es
   un error de redondeo. */
const L06: Regla = {
  id: 'L06',
  que: 'no hay dosis sobre las exclusiones',
  aplicaA: 'relacion',
  mideEnElTerreno: true,
  requiere: ['limite'],
  depende: ['L02'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    if (!l.medida) return noEvaluada('L06', porQueNoHayMedida(c, l));
    const { haSobreExclusiones, registrosSobreExclusion } = l.medida;

    if (l.exclusiones.length === 0) return nada;
    if (haSobreExclusiones === 0) {
      return soloHallazgos({
        id: 'L06',
        sev: 'listo',
        titulo: 'fL06oT',
        detalle: 'fL06oD',
        vars: { n: l.exclusiones.length },
        seConfirma: false,
      });
    }
    return soloHallazgos({
      id: 'L06',
      sev: 'advierte',
      titulo: 'fL06T',
      detalle: 'fL06D',
      vars: { ha: ha2(haSobreExclusiones), n: registrosSobreExclusion.length },
      registros: registrosSobreExclusion.map((x) => x.registro),
      seConfirma: true,
      resolverEn: 'reparaciones',
      resolverCon: 'seeRep',
    });
  },
};

/* ---------- L07: superficie tratada frente al lote ---------- */
/* Reemplaza a A02, que estaba fuera porque no había contra qué comparar (D-36,
   D-50). **Nunca advierte**: en una aplicación por manchones el vacío es lo
   esperado, y qué hace el equipo ahí lo dicen P05 y M05. */
const L07: Regla = {
  id: 'L07',
  que: 'cuánto del lote se trata y cuánto queda sin polígono',
  aplicaA: 'relacion',
  mideEnElTerreno: true,
  requiere: ['limite'],
  depende: ['L02'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    if (!l.medida) return noEvaluada('L07', porQueNoHayMedida(c, l));
    const { haDentro, haLote, haSinPoligono } = l.medida;
    if (haLote === 0) return nada;
    return soloHallazgos({
      id: 'L07',
      sev: 'informa',
      titulo: 'fL07T',
      detalle: 'fL07D',
      vars: {
        ha: ha2(haDentro),
        lot: ha2(haLote),
        pct: pct1(haDentro / haLote),
        vac: ha2(haSinPoligono),
      },
      seConfirma: false,
    });
  },
};

/* ---------- L08: el equipo no admite huecos en el límite ---------- */
/* Del T100: los anillos interiores daban «las líneas de perímetro del campo se
   entrecruzan» y el control no podía planificar la ruta; con solo el exterior,
   salió. Los obstáculos no van en el archivo, se marcan en el control (P-50,
   aprobado por Gon).

   Alcance «limite»: no frena la prescripción (D-47). La persona carga un límite
   sin huecos o sigue sin límite, y eso queda en la bitácora (regla 11). */
const L08: Regla = {
  id: 'L08',
  que: 'el límite no lleva huecos, cuando el equipo no los admite',
  aplicaA: 'limite',
  requiere: ['limite'],
  depende: ['L02'],
  pideDelPerfil: ['geometria.limiteSinHuecos'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    if (!c.perfil) return nada;
    if (c.perfil.geometria.limiteSinHuecos === undefined) {
      return noSePuede('L08', 'geometria.limiteSinHuecos');
    }
    if (c.perfil.geometria.limiteSinHuecos !== true) return nada;

    const conHuecos = l.lotes.filter((p) => p.huecos.length > 0);
    if (conHuecos.length === 0) return nada;
    const huecos = conHuecos.reduce((a, p) => a + p.huecos.length, 0);

    return soloHallazgos({
      id: 'L08',
      sev: 'bloquea',
      alcance: 'limite',
      titulo: 'fL08T',
      detalle: 'fL08D',
      vars: { n: huecos, lot: conHuecos.length },
      seConfirma: false,
      resolverEn: 'reparaciones',
      resolverCon: 'seeRep',
    });
  },
};

/* ---------- L09: el límite y la prescripción, en el mismo sistema ---------- */
/* El análisis entero —recortes, superficies, distancias al borde— proyecta las dos
   capas juntas dando por hecho que vienen en grados. Si el límite viene en UTM,
   sus metros se leen como grados y el lote aterriza en otro hemisferio. Con los
   archivos reales de un cliente eso daba «0 ha adentro, 21,34 ha afuera» y un
   lote de 36.924.913.301 ha, sin un solo error (D-213). Por eso bloquea: seguir
   sería firmar un informe cuyos números no significan nada. */
const L09: Regla = {
  id: 'L09',
  que: 'el límite está en el mismo sistema de coordenadas que la prescripción',
  aplicaA: 'relacion',
  mideEnElTerreno: true,
  requiere: ['limite'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l) return nada;
    const crs = c.mapa.crs ?? c.lectura.crs;
    const r = compatibles(crs, l.leido.crs);
    if (r === 'iguales') return nada;
    if (r === 'no-se-sabe') {
      /* Uno de los dos no declara lo suficiente. No se adivina (regla 6), pero
         tampoco se da por bueno: se avisa y la persona decide. */
      return soloHallazgos({
        id: 'L09',
        sev: 'advierte',
        alcance: 'limite',
        titulo: 'fL09dT',
        detalle: 'fL09dD',
        seConfirma: true,
        resolverEn: 'limite',
        resolverCon: 'limFix',
      });
    }
    return soloHallazgos({
      id: 'L09',
      sev: 'bloquea',
      alcance: 'limite',
      titulo: 'fL09T',
      detalle: 'fL09D',
      vars: { p: describir(crs), l: describir(l.leido.crs) },
      seConfirma: false,
      resolverEn: 'limite',
      resolverCon: 'limCrs',
    });
  },
};

/* ---------- L10: la superficie del lote tiene que ser creíble ---------- */
/* La red de seguridad de L09. Un .prj puede mentir o faltar, y entonces los dos
   sistemas «coinciden» y el desastre pasa igual. Una superficie imposible lo
   delata sin depender de lo que declare ningún archivo. */
const L10: Regla = {
  id: 'L10',
  que: 'la superficie del lote es creíble',
  aplicaA: 'relacion',
  mideEnElTerreno: true,
  requiere: ['limite'],
  evaluar: (c) => {
    const l = limiteUsable(c);
    if (!l?.medida) return nada;
    const ha = l.medida.haLote;
    if (!Number.isFinite(ha) || ha <= CONFIG.loteMaximoHa) return nada;
    return soloHallazgos({
      id: 'L10',
      sev: 'bloquea',
      alcance: 'limite',
      titulo: 'fL10T',
      detalle: 'fL10D',
      vars: { ha: { n: Math.round(ha) }, max: { n: CONFIG.loteMaximoHa } },
      seConfirma: false,
      resolverEn: 'limite',
      resolverCon: 'limCrs',
    });
  },
};

export const REGLAS_LIMITE: readonly Regla[] = [G07, L01, L02, L03, L04, L05, L06, L07, L08, L09, L10];

/** Las que `docs/06` marca con ★ para v0.1. */
export const CON_ESTRELLA_LIMITE = ['G07', 'L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07'] as const;
