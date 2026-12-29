/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Las reglas ★ de docs/01-direccion-v0.2.md §5, menos las del límite, que viven en
   `reglas-limite.ts`. El total lo cuenta el código, no este comentario: ya mintió una
   vez quedándose en 15 cuando eran 33.

   Cada regla es una función del contexto a hallazgos. Una regla que necesita un
   dato que el perfil no declara **no pasa en silencio**: devuelve `noSePuede`, y el
   motor junta todas y las informa. Dar por buena una regla que no se pudo correr
   sería mentir sobre lo que se revisó. */

import { nada, noEvaluada, noSePuede, soloHallazgos, type Contexto, type Regla } from './contexto';
import { CLASES_AL_REDUCIR, delProducto } from './mapa';
import { hayParaAgrandar } from './limite/recortar';
import { ES_NUMERICO } from '../io/dbf';
import {
  aHectareas,
  cajaDe,
  celdasDe,
  pareceGeografica,
  perimetroDelRegistro,
  revisarArea,
  revisarGeometria,
} from '../io/geometria';
import { areaDelRegistro } from '../io/partes';
import { dosisConDecimales } from '../io/decimales';
import { enMetros, sePuedeReproyectar } from '../io/a-wgs84';
import { clasificarDatum } from '../io/datums';
import { describir, esWgs84, unidadDe } from '../io/prj';
import { baseDe, CLAVE_TAREA, factorDelTotal, sePuedeConvertir } from '../config/unidades';
import { pideEnteros, unidadDelEquipo, type FormatoSalida, type UnidadLimite } from '../profiles/esquema';
import type { Registro } from '../io/shp';
import { CONFIG } from '../config/app';
import type { Clave } from '../i18n/index';

/* ---------- G01: archivo completo y legible ---------- */
/* Si llegamos acá, el .shp, el .shx y el .dbf están: sin ellos la lectura ni
   arranca. Lo que falta revisar es el .prj, que hace falta cuando el perfil pide
   un sistema de coordenadas concreto. */
const G01: Regla = {
  id: 'G01',
  que: 'el conjunto de archivos está completo',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const tienePrj = Boolean(c.lectura.conjunto.partes.prj);
    if (tienePrj) return nada;
    const declarado = c.lectura.crs.clase === 'declarado';
    const loPide = c.perfil?.geometria.crs !== undefined;
    if (!loPide && !declarado) return nada; // G02 se ocupa igual
    return soloHallazgos({
      id: 'G01',
      sev: declarado ? 'advierte' : 'bloquea',
      titulo: 'rG01T',
      detalle: declarado ? 'rG01decD' : 'rG01D',
      vars: { v: c.lectura.conjunto.base },
      seConfirma: declarado,
      resolverEn: 'archivo',
      resolverCon: 'changeFile',
    });
  },
};

/* ---------- G02: sistema de coordenadas ---------- */
const G02: Regla = {
  id: 'G02',
  que: 'el sistema de coordenadas es WGS84, y nunca se adivina',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    /* El sistema del mapa DE TRABAJO y no el de la lectura: si mirara la lectura,
       reproyectar no se vería y G02 seguiría bloqueando un archivo ya arreglado. */
    const crs = c.mapa.crs ?? c.lectura.crs;
    /* En metros no hay nada que saltear: el equipo leería los metros como grados y el
       lote caería en cualquier lado. «En UTM se deben bloquear, y reproyectar a WGS84»
       (Gon, 27-12-2026, D-257). También cuando el .prj falta o no se reconoce y los
       números no pueden ser grados: no se sabe qué sistema es, pero sí que no sirve. */
    const caja = cajaDe(c.mapa.registros);
    const metros =
      enMetros(crs) || (caja !== null && !pareceGeografica(caja)) ? { noSeSaltea: true } : {};
    if (crs.clase === 'sin-prj') {
      return soloHallazgos({
        id: 'G02',
        sev: 'bloquea',
        titulo: 'crsFaltaT',
        detalle: 'crsFaltaD',
        seConfirma: false,
        ...metros,
        resolverEn: 'archivo',
        resolverCon: 'crsDeclarar',
      });
    }
    if (!esWgs84(crs)) {
      /* No alcanza con saber que no es WGS84: hay que saber si reproyectar va a
         servir de algo. `proj4` cambia el datum solo si el WKT trae los
         parámetros (ADR 0003), y sin ellos devuelve el punto donde estaba. */
      const d = clasificarDatum('wkt' in crs ? crs.wkt : '');
      const v = describir(crs);

      if (d.clase === 'alineado' && crs.clase === 'geografico') {
        /* Medido, no deducido: un punto en POSGAR y el mismo punto en WGS84 caen
           en el mismo lugar. El archivo se puede usar, y la app lo dice.

           Solo si está en grados. Que el datum coincida no dice nada de las
           coordenadas: un Gauss-Krüger sobre POSGAR está en metros, y pasaba (D-257). */
        return soloHallazgos({
          id: 'G02',
          sev: 'informa',
          titulo: 'crsAlineadoT',
          detalle: 'crsAlineadoD',
          vars: { v, d: d.nombre },
          seConfirma: false,
        });
      }

      if (d.clase === 'corrido') {
        /* Acá estaría el daño: la reparación correría, diría que reproyectó, y no
           movería nada. Se bloquea y se manda a reproyectar afuera. */
        return soloHallazgos({
          id: 'G02',
          sev: 'bloquea',
          titulo: 'crsSinParamsT',
          detalle: 'crsSinParamsD',
          vars: { v, d: d.nombre, m: d.metros },
          seConfirma: false,
          ...metros,
          resolverEn: 'archivo',
          resolverCon: 'changeFile',
        });
      }

      if (d.clase === 'desconocido') {
        return soloHallazgos({
          id: 'G02',
          sev: 'bloquea',
          titulo: 'crsDatumDesconocidoT',
          detalle: 'crsDatumDesconocidoD',
          vars: { v },
          seConfirma: false,
          ...metros,
          resolverEn: 'archivo',
          resolverCon: 'changeFile',
        });
      }

      if (!sePuedeReproyectar(crs, c.lectura.caja)) {
        /* El datum está bien y la cuenta no se puede hacer: una proyección que no
           conocemos, o un sistema compuesto. Mandar a reparaciones sería mandar a
           una pantalla vacía. */
        return soloHallazgos({
          id: 'G02',
          sev: 'bloquea',
          titulo: 'crsNoConvT',
          detalle: 'crsNoConvD',
          vars: { v },
          seConfirma: false,
          ...metros,
          resolverEn: 'archivo',
          resolverCon: 'changeFile',
        });
      }

      return soloHallazgos({
        id: 'G02',
        sev: 'bloquea',
        titulo: 'crsNoT',
        detalle: 'crsNoD',
        vars: { v },
        seConfirma: false,
        ...metros,
        resolverEn: 'reparaciones',
        resolverCon: 'seeRep',
      });
    }
    return nada;
  },
};

/* ---------- G03: coordenadas dentro del área de trabajo ---------- */
/* El área es Sudamérica continental desde que Gon la amplió (D-111, cierra P-24):
   `CONFIG.areaDeTrabajo`. Sigue atrapando los ejes invertidos de un lote argentino,
   que caen muy lejos de ese recuadro. */
const G03: Regla = {
  id: 'G03',
  que: 'las coordenadas caen dentro del área de trabajo',
  aplicaA: 'prescripcion',
  mideEnElTerreno: true,
  evaluar: (c) => {
    /* El mapa de trabajo y no la lectura, igual que G02: si no, intercambiar los ejes
       los dejaba bien y G03 seguía bloqueando. */
    const caja = cajaDe(c.mapa.registros);
    const area = revisarArea(caja, c.areaDeTrabajo);
    if (area.entraSiSeIntercambian) {
      return soloHallazgos({
        id: 'G03',
        sev: 'bloquea',
        titulo: 'ejesT',
        detalle: 'ejesD',
        seConfirma: false,
        resolverEn: 'reparaciones',
        resolverCon: 'seeRep',
      });
    }
    /* El sistema dice grados y los números no pueden serlo: son metros con un .prj
       que miente, o con WGS84 declarado a mano. Antes solo advertía (D-257). */
    if (caja && !pareceGeografica(caja) && unidadDe(c.mapa.crs ?? c.lectura.crs) === 'grados') {
      return soloHallazgos({
        id: 'G03',
        sev: 'bloquea',
        titulo: 'noSonGradosT',
        detalle: 'noSonGradosD',
        seConfirma: false,
        noSeSaltea: true,
        resolverEn: 'archivo',
        resolverCon: 'changeFile',
      });
    }
    if (!area.dentro && caja) {
      return soloHallazgos({
        id: 'G03',
        sev: 'advierte',
        titulo: 'areaFueraT',
        detalle: 'areaFueraD',
        seConfirma: true,
      });
    }
    return nada;
  },
};

/* ---------- G04: geometrías válidas ---------- */
const G04: Regla = {
  id: 'G04',
  que: 'las geometrías son válidas y no se cruzan a sí mismas',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    /* Mira el mapa DE TRABAJO y no la lectura: si mirara la lectura, una reparación
       aplicada no se vería y G04 seguiría bloqueando con el archivo ya arreglado. */
    const p = revisarGeometria(c.mapa.registros);
    if (p.length === 0) return nada;
    /* Un contorno cruzado o sin cerrar se arregla acá mismo. Una coordenada que no
       es un número, o un registro sin anillos, no: eso es volver a exportar. */
    const reparable = p.every(
      (x) => x.clase === 'autointerseccion' || x.clase === 'anillo-abierto',
    );
    return soloHallazgos({
      id: 'G04',
      sev: 'bloquea',
      titulo: 'arcGeoT',
      detalle: reparable ? 'arcGeoRepD' : 'arcGeoD',
      vars: { n: new Set(p.map((x) => x.registro)).size, tot: c.mapa.registros.length },
      registros: [...new Set(p.map((x) => x.registro))],
      seConfirma: false,
      resolverEn: reparable ? 'reparaciones' : 'archivo',
      resolverCon: reparable ? 'seeRep' : 'changeFile',
    });
  },
};

/* ---------- G05: columna de dosis numérica, sin vacíos ni negativos ---------- */
const G05: Regla = {
  id: 'G05',
  porProducto: true,
  que: 'la columna de dosis es numérica, sin vacíos ni negativos',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    if (!c.columna) {
      return soloHallazgos({
        id: 'G05',
        sev: 'bloquea',
        titulo: 'rG05faltaT',
        detalle: 'rG05faltaD',
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goData',
      });
    }
    const campo = c.lectura.dbf.campos.find((x) => x.nombre === c.columna);
    if (!campo) return nada;
    if (!ES_NUMERICO(campo.tipo)) {
      return soloHallazgos({
        id: 'G05',
        sev: 'bloquea',
        titulo: 'rG05tipoT',
        detalle: 'rG05tipoD',
        vars: { v: c.columna, tipo: campo.tipo },
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goData',
      });
    }
    const r = c.resumen;
    if (!r) return nada;
    const malos = r.vacios + r.negativos + r.noNumericos;
    if (malos === 0) return nada;
    return soloHallazgos({
      id: 'G05',
      sev: 'bloquea',
      titulo: 'rG05T',
      detalle: 'rG05D',
      vars: {
        v: c.columna,
        n: r.vacios,
        max: r.negativos,
        tot: r.noNumericos,
      },
      seConfirma: false,
      resolverEn: 'datos',
      resolverCon: 'goData',
    });
  },
};

/* ---------- G06: solo polígonos ---------- */
const G06: Regla = {
  id: 'G06',
  que: 'no hay puntos ni líneas mezclados con los polígonos',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const t = c.lectura.tiposNoPoligono;
    if (t.length === 0) return nada;
    return soloHallazgos({
      id: 'G06',
      sev: 'bloquea',
      titulo: 'arcTipoT',
      detalle: 'arcTipoD',
      vars: {
        n: t.reduce((a, b) => a + b.cuantos, 0),
        tot: c.lectura.shp.registros.length,
        tipo: t.map((x) => x.nombre),
      },
      seConfirma: false,
      resolverEn: 'archivo',
      resolverCon: 'changeFile',
    });
  },
};

/* ---------- A04: contraste entre zonas ---------- */
/* Solo informa (docs/01 §5, P-26). No hay umbral y no lo inventamos: cuánto
   contraste es «mucho» depende del cultivo, del insumo y del criterio de quien
   prescribe, y esta herramienta no aconseja. Lo que hace es poner el número
   adelante, que es lo que nadie mira hasta que la aplicación ya salió.

   Por qué importa: una prescripción de 1 a 3 L/ha le pide al controlador que
   triplique el caudal entre zona y zona. Con poco contraste, en cambio, la
   variable quizá no justifique el trabajo. Las dos cosas se ven en un número. */
const A04: Regla = {
  id: 'A04',
  porProducto: true,
  que: 'cuánto se separan la dosis más alta y la más baja',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const reparto = delProducto(c.cifras, c.indiceProducto).repartoDosis;
    const dosis = [...reparto.keys()].sort((a, b) => a - b);
    /* Con una sola dosis no hay contraste del que hablar, y decirlo sería ruido:
       que la prescripción tenga una sola clase ya lo dice G05. */
    if (dosis.length < 2) return nada;
    const min = dosis[0] as number;
    const max = dosis[dosis.length - 1] as number;

    /* Con una zona en cero el contraste no es un número: es «hay superficie que no
       se aplica». Dividir por cero daría infinito y eso no se le muestra a nadie. */
    if (min <= 0) {
      return soloHallazgos({
        id: 'A04',
        sev: 'informa',
        titulo: 'rA04T',
        detalle: 'rA04ceroD',
        vars: { n: dosis.length, max: { n: max, u: c.unidad } },
        seConfirma: false,
      });
    }

    const veces = max / min;
    return soloHallazgos({
      id: 'A04',
      sev: 'informa',
      titulo: 'rA04T',
      detalle: 'rA04D',
      vars: {
        veces: { n: veces, d: 1 },
        n: dosis.length,
        min: { n: min, u: c.unidad },
        max: { n: max, u: c.unidad },
      },
      seConfirma: false,
    });
  },
};

/* ---------- M02: demasiadas dosis distintas en zonas chicas ---------- */
/* El controlador persigue la dosis (docs/01 §5). Cuando la prescripcion esta
   partida mas fino de lo que el equipo alcanza a seguir, la maquina pasa el lote
   cambiando de caudal sin llegar nunca al valor de cada zona: lo que se aplica no
   es lo que dice el mapa, y nadie se entera.

   **El umbral es un sustituto y se dice.** Lo que de verdad decide si alcanza a
   estabilizar es el ancho de trabajo y el tiempo de respuesta del controlador, y
   ningun perfil los declara (regla 6, D-219). Mientras tanto se mira el tamano de
   la zona, que es lo unico que se puede medir sin inventar nada. Los dos numeros
   estan en `CONFIG` marcados como propuesta.

   Advierte, no bloquea: una prescripcion asi se puede aplicar igual, y hay quien
   la quiere asi. La reparacion que corresponde es «reducir clases». */
const M02: Regla = {
  id: 'M02',
  porProducto: true,
  que: 'la prescripción no está partida más fino de lo que el equipo puede seguir',
  aplicaA: 'prescripcion',
  mideEnElTerreno: true,
  evaluar: (c) => {
    /* Con una sola dosis no hay nada que perseguir, por chicas que sean las zonas. */
    if (delProducto(c.cifras, c.indiceProducto).repartoDosis.size < 2) return nada;

    let haTotal = 0;
    let haChicas = 0;
    let chicas = 0;
    const dosisEnChicas = new Set<number>();
    for (let i = 0; i < c.mapa.registros.length; i++) {
      const d = (c.mapa.dosis[i] ?? [])[c.indiceProducto];
      if (d === null || d === undefined) continue;
      const ha = aHectareas(areaDelRegistro(c.mapa.registros[i] as Registro));
      haTotal += ha;
      if (ha >= CONFIG.zonaChicaHa) continue;
      haChicas += ha;
      chicas++;
      dosisEnChicas.add(d);
    }

    if (haTotal === 0) return nada;
    /* Si todas las zonas chicas llevan la misma dosis no hay persecucion: el
       equipo entra, se queda en ese valor y sale. El problema es el cambio. */
    if (dosisEnChicas.size < 2) return nada;
    const proporcion = haChicas / haTotal;
    if (proporcion < CONFIG.zonaChicaProporcion) return nada;

    return soloHallazgos({
      id: 'M02',
      sev: 'advierte',
      titulo: 'rM02T',
      detalle: 'rM02D',
      vars: {
        n: chicas,
        total: c.mapa.registros.length,
        ha: { n: CONFIG.zonaChicaHa, d: 2 },
        pct: { n: Math.round(proporcion * 100), u: '%' },
        dosis: dosisEnChicas.size,
      },
      seConfirma: true,
      /* Reducir clases deja tres: con tres o menos no hay nada que reducir. */
      ...(delProducto(c.cifras, c.indiceProducto).repartoDosis.size > CLASES_AL_REDUCIR
        ? { resolverEn: 'reparaciones' as const, resolverCon: 'seeRep' as const }
        : {}),
    });
  },
};

/* ---------- M01: zonas más angostas que una pasada ---------- */
/* El equipo aplica de a pasadas. Una zona más angosta que el botalón no se puede
   aplicar a su propia dosis: la máquina la cubre junto con lo que tiene al lado y
   lo que sale es un promedio que no está en ningún lado del mapa.

   El ancho lo escribe la persona porque NO es del monitor: una misma pantalla
   maneja un botalón de 24 metros o uno de 36 (D-222). Sin ancho, no evaluada.

   **Cómo se estima el ancho de una zona.** Con `2·área / perímetro`. Para una
   franja larga eso da exactamente su ancho, que es el caso que importa. Para una
   zona compacta da alrededor de la mitad de su diámetro, así que avisa de más
   cerca del umbral. Se eligió errar para ese lado: una zona compacta del tamaño
   de una pasada también es justa, y esto advierte, no bloquea. */
const M01: Regla = {
  id: 'M01',
  porProducto: true,
  que: 'no haya zonas más angostas que el ancho de trabajo',
  aplicaA: 'prescripcion',
  mideEnElTerreno: true,
  evaluar: (c) => {
    const ancho = c.anchoDeTrabajo;
    if (ancho === null || !(ancho > 0)) return noEvaluada('M01', 'falta-ancho');

    let angostas = 0;
    let haAngostas = 0;
    let haTotal = 0;
    let masAngosta = Infinity;
    for (let i = 0; i < c.mapa.registros.length; i++) {
      const d = (c.mapa.dosis[i] ?? [])[c.indiceProducto];
      if (d === null || d === undefined) continue;
      const r = c.mapa.registros[i] as Registro;
      const m2 = Math.abs(areaDelRegistro(r));
      const per = perimetroDelRegistro(r);
      haTotal += aHectareas(m2);
      if (per <= 0) continue;
      const anchoDeLaZona = (2 * m2) / per;
      if (anchoDeLaZona >= ancho) continue;
      angostas++;
      haAngostas += aHectareas(m2);
      masAngosta = Math.min(masAngosta, anchoDeLaZona);
    }

    if (angostas === 0 || haTotal === 0) return nada;

    /* ¿Hay algo para ofrecer? Remuestrear, si en alguna celda del ancho de trabajo
       conviven dos dosis. Agrandar, si alguna zona no llega al ancho: es lo que sirve
       con manchones sueltos, y quedaba sin ofrecerse porque acá se miraba solo lo
       primero (D-267). Si no hay nada, el aviso se da igual pero sin el botón, que
       llevaría a una pantalla vacía (como en D-214). */
    const celdas = celdasDe(c.mapa.registros, ancho);
    const dosisPorCelda = new Map<string, number>();
    let hayMezcla = false;
    for (let i = 0; i < c.mapa.registros.length && !hayMezcla; i++) {
      const d = (c.mapa.dosis[i] ?? [])[c.indiceProducto];
      if (d === null || d === undefined) continue;
      const clave = celdas[i] ?? '';
      if (clave === '') continue;
      const vista = dosisPorCelda.get(clave);
      if (vista === undefined) dosisPorCelda.set(clave, d);
      else if (vista !== d) hayMezcla = true;
    }

    return soloHallazgos({
      id: 'M01',
      sev: 'advierte',
      titulo: 'rM01T',
      detalle: 'rM01D',
      vars: {
        n: angostas,
        total: c.mapa.registros.length,
        ancho: { n: ancho, u: 'm' },
        min: { n: masAngosta, u: 'm', d: 1 },
        pct: { n: Math.round((haAngostas / haTotal) * 100), u: '%' },
      },
      seConfirma: true,
      ...(hayMezcla || hayParaAgrandar(c.mapa, ancho) ? { resolverEn: 'reparaciones' as const, resolverCon: 'seeRep' as const } : {}),
    });
  },
};

/* ---------- M03: dosis que el controlador no puede dar ---------- */
/* El controlador de caudal se mueve de a escalones. Una dosis que cae entre dos
   escalones la redondea, así que lo aplicado no es lo que dice el mapa.

   El escalón lo escribe la persona: el manual del Trimble CFX-750 dice que las
   dosis tienen que coincidir con los pasos «del controlador Rawson», que es otro
   aparato, y en los manuales de control de siembra el incremento aparece como
   ajuste configurable (D-222). Sin escalón, no evaluada. */
const M03: Regla = {
  id: 'M03',
  porProducto: true,
  que: 'las dosis caigan justo en un escalón del controlador',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const paso = c.productos[c.indiceProducto]?.incremento ?? null;
    if (paso === null || !(paso > 0)) return noEvaluada('M03', 'falta-incremento');

    const reparto = delProducto(c.cifras, c.indiceProducto).repartoDosis;
    const fuera: number[] = [];
    for (const dosis of reparto.keys()) {
      /* En coma flotante 0,3 / 0,1 no da 3 exacto. La tolerancia relativa evita
         marcar una dosis que en realidad cae justo. */
      const veces = dosis / paso;
      const resto = Math.abs(veces - Math.round(veces));
      if (resto > 1e-6) fuera.push(dosis);
    }

    if (fuera.length === 0) return nada;
    fuera.sort((a, b) => a - b);
    return soloHallazgos({
      id: 'M03',
      sev: 'advierte',
      titulo: 'rM03T',
      detalle: 'rM03D',
      vars: {
        n: fuera.length,
        total: reparto.size,
        paso: { n: paso, u: c.unidad },
        cuales: { n: fuera.slice(0, 4), mas: fuera.length > 4 },
      },
      seConfirma: true,
    });
  },
};

/* ---------- G08: la tabla y el mapa tienen lo mismo ---------- */
/* La dosis de cada polígono es la de la fila que está en la misma posición. Con
   distinta cantidad no se sabe cuál es de cuál, y era apenas un aviso al leer el
   archivo: se podía exportar con las dosis corridas de lugar (D-266). */
const G08: Regla = {
  id: 'G08',
  que: 'la tabla tiene una fila por polígono',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const g = c.lectura.shp.registros.length;
    const f = c.lectura.dbf.filas.length;
    if (g === f) return nada;
    return soloHallazgos({
      id: 'G08',
      sev: 'bloquea',
      titulo: 'rG08T',
      detalle: 'rG08D',
      vars: { g, f },
      seConfirma: false,
      resolverEn: 'archivo',
      resolverCon: 'changeFile',
    });
  },
};

/* ---------- G09: filas marcadas como borradas ---------- */
/* Un SIG borra una fila marcándola, y la saca recién al compactar la tabla. Hay
   programas que la esconden y otros que no: lo que la persona ve en su SIG puede no
   ser lo que está en el archivo. Acá se cuentan todas y salen todas. */
const G09: Regla = {
  id: 'G09',
  que: 'no hay polígonos marcados como borrados en la tabla',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const { borradas } = c.lectura.dbf;
    if (borradas.length === 0) return nada;
    const { registros } = c.lectura.shp;
    // reparado, los números ya no son los del archivo: no se marcan otros en el mapa
    const cuales =
      c.mapa.registros.length === registros.length
        ? borradas.flatMap((i) => registros[i]?.numero ?? [])
        : [];
    return soloHallazgos({
      id: 'G09',
      sev: 'advierte',
      titulo: 'rG09T',
      detalle: 'rG09D',
      vars: { n: borradas.length },
      ...(cuales.length > 0 ? { registros: cuales } : {}),
      seConfirma: true,
      resolverEn: 'archivo',
      resolverCon: 'changeFile',
    });
  },
};

/* ---------- P01: dónde va el archivo ---------- */
/* La app genera la carpeta al exportar (M5), así que acá no puede fallar: lo único
   útil es decir dónde va, o avisar que el perfil no lo declara. */
const P01: Regla = {
  id: 'P01',
  que: 'la estructura de carpetas que pide el equipo',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['salida.carpeta'],
  evaluar: (c) => {
    if (!c.perfil) return nada;
    if (!c.perfil.salida.carpeta) return noSePuede('P01', 'salida.carpeta');
    return soloHallazgos({
      id: 'P01',
      sev: 'informa',
      titulo: 'rP01T',
      detalle: 'rP01D',
      vars: { v: c.perfil.salida.carpeta },
      seConfirma: false,
    });
  },
};

/* ---------- P02: largo del nombre del archivo ---------- */
/* Informa y no bloquea, igual que P03: al exportar se arma un nombre nuevo, se acorta
   a lo que acepta el equipo y se renombra la columna. Bloquear mandaba a Reparaciones,
   donde no hay ninguna que haga eso: con un equipo propio no se salía (D-266). */
const P02: Regla = {
  id: 'P02',
  que: 'el nombre del archivo entra en el límite del equipo',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['salida.largoNombre'],
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const limite = c.perfil.salida.largoNombre;
    if (limite === undefined) return noSePuede('P02', 'salida.largoNombre');
    const nombre = c.lectura.conjunto.base;
    if (nombre.length <= limite) return nada;
    return soloHallazgos({
      id: 'P02',
      sev: 'informa',
      titulo: 'rP02T',
      detalle: 'rP02D',
      vars: { v: nombre, n: nombre.length, max: limite },
      seConfirma: false,
    });
  },
};

/* ---------- P03: nombres de columna del .dbf ---------- */
/* El límite de 10 caracteres es del formato, no del equipo: vale siempre. Lo que
   depende del perfil es el nombre que el equipo espera. */
const P03: Regla = {
  id: 'P03',
  que: 'los nombres de columna entran en el .dbf y la de dosis se llama como espera el equipo',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['atributos.columnaDosis'],
  evaluar: (c) => {
    const largos = c.lectura.dbf.campos.filter((x) => x.nombre.length > 10);
    if (largos.length > 0) {
      return soloHallazgos({
        id: 'P03',
        sev: 'informa',
        titulo: 'rP03largoT',
        detalle: 'rP03largoD',
        vars: { v: largos.map((x) => x.nombre).join(', '), n: largos.length },
        seConfirma: false,
      });
    }
    if (!c.perfil) return nada;
    const esperada = c.perfil.atributos.columnaDosis;
    if (esperada === undefined) return noSePuede('P03', 'atributos.columnaDosis');
    if (!c.columna || c.columna === esperada) return nada;
    /* Hay terminales que te dejan elegir la columna al importar: ahí se dice cuál
       elegir, que es la del archivo exportado y no la del original. */
    const elige = c.perfil.atributos.eligeColumna === true;
    return soloHallazgos({
      id: 'P03',
      sev: 'informa',
      titulo: 'rP03nombreT',
      detalle: elige ? 'rP03eligeD' : 'rP03nombreD',
      vars: { v: c.columna, max: esperada },
      seConfirma: false,
    });
  },
};

/* ---------- P04: límite de polígonos, partes o vértices ---------- */

/** Los textos de P04, uno por unidad.

    P04 cuenta lo que el equipo mire —objetos, partes o vértices— pero hasta el
    09-12-2026 decía «polígonos» en los tres casos: contaba bien y nombraba mal
    (D-188, cierra P-70). No se veía porque el único perfil con límite mide en
    objetos, así que esperaba al primer equipo que midiera distinto.

    Dice «el mapa» y no «el límite» a propósito: `medir()` recorre los registros de
    la prescripción, no el contorno del lote. El texto huérfano que guardó P-70
    decía «el límite tiene N vértices» y señalaba la cosa equivocada. */
const TEXTOS_P04 = {
  objetos: { pasa: 'fP04Tobj', detalle: 'fP04Dobj', entra: 'fP04oTobj' },
  partes: { pasa: 'fP04Tpar', detalle: 'fP04Dpar', entra: 'fP04oTpar' },
  vertices: { pasa: 'fP04Tver', detalle: 'fP04Dver', entra: 'fP04oTver' },
} as const satisfies Record<UnidadLimite, { pasa: Clave; detalle: Clave; entra: Clave }>;
const P04: Regla = {
  id: 'P04',
  que: 'el mapa entra en el límite de polígonos del equipo',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['geometria.limite'],
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const limite = c.perfil.geometria.limite;
    if (!limite) return noSePuede('P04', 'geometria.limite');

    if (c.salteados.has('P04')) {
      return soloHallazgos({
        id: 'P04',
        sev: 'advierte',
        titulo: 'fP04sT',
        detalle: 'fP04sD',
        seConfirma: false,
      });
    }

    const cuantos = contarSegun(c, limite.unidad);
    const texto = TEXTOS_P04[limite.unidad];
    if (cuantos <= limite.valor) {
      return soloHallazgos({
        id: 'P04',
        sev: 'listo',
        titulo: texto.entra,
        detalle: 'fP04oD',
        vars: { opt: cuantos },
        seConfirma: false,
      });
    }
    return soloHallazgos({
      id: 'P04',
      sev: 'bloquea',
      titulo: texto.pasa,
      detalle: texto.detalle,
      vars: { n: cuantos, max: limite.valor },
      seConfirma: false,
      resolverEn: 'reparaciones',
      resolverCon: 'seeRep',
    });
  },
};

/** Algunos equipos cuentan objetos, otros partes y otros vértices (docs/01 §4).
    Se cuenta sobre el mapa de trabajo: después de agrupar en multiparte, los
    objetos bajan pero las partes no, y hay equipos que miran una u otra. */
function contarSegun(c: Contexto, unidad: 'objetos' | 'partes' | 'vertices'): number {
  if (unidad === 'objetos') return c.cifras.objetos;
  if (unidad === 'partes') return c.cifras.partes;
  return c.cifras.vertices;
}

/* ---------- P05: política de cero y fuera de zona ---------- */
const P05: Regla = {
  id: 'P05',
  que: 'qué hace el equipo con la dosis cero y fuera de zona',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['ceroYFueraDeZona'],
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const pol = c.perfil.ceroYFueraDeZona;
    if (pol.aceptaCero === undefined && pol.cortaFueraDeZona === undefined) {
      return noSePuede('P05', 'ceroYFueraDeZona');
    }
    // un cero en CUALQUIER producto: el equipo lo va a leer igual
    const hayCero = c.cifras.porProducto.some((x) => x.repartoDosis.has(0));
    if (hayCero && pol.aceptaCero === false) {
      return soloHallazgos({
        id: 'P05',
        sev: 'advierte',
        titulo: 'rP05T',
        detalle: 'rP05D',
        seConfirma: true,
      });
    }
    return nada;
  },
};

/* ---------- P06: firmware, licencias y desbloqueos ---------- */
/* La app no puede comprobarlo: lo muestra como lista para que la persona lo revise
   antes de ir al campo (docs/01 §5). */
const P06: Regla = {
  id: 'P06',
  que: 'los requisitos previos del equipo',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const req = c.perfil.requisitosExternos ?? [];
    if (req.length === 0) return nada;
    return soloHallazgos({
      id: 'P06',
      sev: 'advierte',
      titulo: 'rP06T',
      detalle: 'rP06D',
      vars: { v: req.join(' · ') },
      seConfirma: true,
    });
  },
};

/* ---------- P09: unidad de la dosis ---------- */
/* «Bloquea si falta» (docs/01 §5): sin unidad, los totales no significan nada. */
const P09: Regla = {
  id: 'P09',
  porProducto: true,
  que: 'la unidad de la dosis está fijada y coincide con la que pide el equipo',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['atributos.unidad'],
  evaluar: (c) => {
    if (!c.unidad) {
      return soloHallazgos({
        id: 'P09',
        sev: 'bloquea',
        titulo: 'rP09faltaT',
        detalle: 'rP09faltaD',
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goData',
      });
    }
    /* Que FALTE la unidad se revisa para todos los productos: sin unidad, los
       totales no significan nada, venga de donde venga la columna. Compararla
       contra la que pide el equipo, en cambio, depende de la tarea, y la persona
       declara la del primero. La del segundo no se deduce: kg/ha sirve para
       fertilizar y para sembrar. Queda sin evaluar (D-269). */
    if (c.indiceProducto > 0) return noEvaluada('P09', 'falta-tarea');
    if (!c.perfil) return nada;
    const esperada = unidadDelEquipo(c.perfil, c.tarea);
    if (esperada === undefined) return noSePuede('P09', 'atributos.unidad');
    if (esperada === c.unidad) return nada;

    /* Que no coincida no quiere decir que haya que volver a empezar: si las dos
       unidades miden lo mismo, la app puede convertir la columna y el bloqueo se
       resuelve en Reparaciones (M9, bloque 2). Sigue bloqueando: la conversión
       cambia la dosis y no se aplica sola (regla 3). */
    const puede = sePuedeConvertir(c.unidad, esperada, c.distanciaSurco);

    if (puede.se) {
      return soloHallazgos({
        id: 'P09',
        sev: 'bloquea',
        titulo: 'rP09convT',
        detalle: 'rP09convD',
        vars: { v: c.unidad, max: esperada },
        seConfirma: false,
        resolverEn: 'reparaciones',
        resolverCon: 'seeRep',
      });
    }

    if (puede.porque === 'falta-surco') {
      /* Se puede convertir, pero falta el dato con el que se hace la cuenta. Lo
         declara el productor y la app no lo deduce de ningún lado (D-134). */
      return soloHallazgos({
        id: 'P09',
        sev: 'bloquea',
        titulo: 'rP09sinSurcoT',
        detalle: 'rP09sinSurcoD',
        vars: { v: c.unidad, max: esperada },
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goData',
      });
    }

    if (puede.porque === 'otra-magnitud') {
      return soloHallazgos({
        id: 'P09',
        sev: 'bloquea',
        titulo: 'rP09otraMagT',
        detalle: 'rP09otraMagD',
        vars: { v: c.unidad, max: esperada },
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goData',
      });
    }

    /* `desconocida`: una de las dos unidades no está en la lista. No se dice que
       midan cosas distintas, porque eso no se sabe: se dice lo que hay. */
    return soloHallazgos({
      id: 'P09',
      sev: 'bloquea',
      titulo: 'rP09T',
      detalle: 'rP09D',
      vars: { v: c.unidad, max: esperada },
      seConfirma: false,
      resolverEn: 'datos',
      resolverCon: 'goData',
    });
  },
};

/* ---------- M04: dosis dentro del mínimo y máximo del equipo ---------- */
const M04: Regla = {
  id: 'M04',
  porProducto: true,
  que: 'las dosis entran en el rango del equipo',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['atributos.rango'],
  evaluar: (c) => {
    if (!c.perfil || !c.resumen) return nada;
    /* El rango que declara el perfil es el de UN canal: hoy `atributos` es uno
       solo. Aplicárselo al fertilizante porque es el de la sembradora sería
       inventar un dato de monitor (regla 6). Queda sin evaluar hasta P-43. */
    if (c.indiceProducto > 0) return noSePuede('M04', 'atributos.rango');
    const { minimo, maximo } = c.perfil.atributos;
    if (minimo === undefined && maximo === undefined) return noSePuede('M04', 'atributos.rango');
    const estaFuera = (v: number): boolean =>
      (minimo !== undefined && v < minimo) || (maximo !== undefined && v > maximo);
    const reparto = delProducto(c.cifras, c.indiceProducto).repartoDosis;
    const fuera = [...reparto.keys()].sort((a, b) => a - b).filter(estaFuera);
    if (fuera.length === 0) return nada;
    // qué polígonos tienen esas dosis, para poder marcarlos en el mapa
    const registros = c.mapa.registros
      .filter((_, i) => {
        const d = (c.mapa.dosis[i] ?? [])[c.indiceProducto];
        return d !== null && d !== undefined && estaFuera(d);
      })
      .map((r) => r.numero);
    return soloHallazgos({
      id: 'M04',
      sev: 'advierte',
      titulo: 'rM04T',
      detalle: 'rM04D',
      vars: {
        n: fuera.length,
        v: fuera.join(', '),
        max: `${minimo ?? '—'}–${maximo ?? '—'} ${c.unidad}`,
      },
      registros,
      seConfirma: true,
      resolverEn: 'reparaciones',
      resolverCon: 'seeRep',
    });
  },
};

/* ---------- M05: dosis fuera de zona informada ---------- */
const M05: Regla = {
  id: 'M05',
  porProducto: true,
  que: 'la dosis fuera de zona está declarada',
  aplicaA: 'prescripcion',
  evaluar: (c) =>
    c.fueraDeZona === null
      ? soloHallazgos({
          id: 'M05',
          sev: 'advierte',
          titulo: 'fZT',
          detalle: 'fZD',
          seConfirma: true,
          resolverEn: 'datos',
          resolverCon: 'goData',
        })
      : soloHallazgos({
          id: 'M05',
          sev: 'listo',
          titulo: 'fZoT',
          detalle: 'fZoD',
          vars: { v: `${c.fueraDeZona} ${c.unidad}` },
          seConfirma: false,
        }),
};

/* ---------- A01: balance de producto ---------- */
/* La pregunta mezcla o producto va antes: cambia qué significa el total. Sin total
   esperado, la regla solo informa el calculado, no juzga (docs/01 §5). */
const A01: Regla = {
  id: 'A01',
  porProducto: true,
  que: 'el producto que sale de la cuenta coincide con el que esperás aplicar',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    if (!c.resumen) return nada;
    const calculado = totalDeProducto(c);
    /* Dosis por metro de surco sin distanciamiento declarado: el total no sale, y
       un número inventado acá se multiplicaría por las hectáreas del lote. */
    if (calculado === null) {
      return soloHallazgos({
        id: 'A01',
        sev: 'informa',
        titulo: 'rA01sinSurcoT',
        detalle: 'rA01sinSurcoD',
        vars: { v: c.unidad },
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goDataB',
      });
    }
    if (c.totalEsperado === null) {
      return soloHallazgos({
        id: 'A01',
        sev: 'informa',
        titulo: 'rA01infoT',
        detalle: 'rA01infoD',
        vars: { tot: Math.round(calculado), v: baseDe(c.unidad) },
        seConfirma: false,
        resolverEn: 'datos',
        resolverCon: 'goDataB',
      });
    }
    const dif = Math.abs(calculado - c.totalEsperado);
    const fuera = dif / c.totalEsperado > c.umbralBalance;
    return soloHallazgos(
      fuera
        ? {
            id: 'A01',
            sev: 'advierte',
            titulo: 'fBT',
            detalle: 'fBD',
            vars: { tot: Math.round(calculado), exp: c.totalEsperado, diff: Math.round(dif) },
            seConfirma: true,
            resolverEn: 'datos',
            resolverCon: 'goDataB',
          }
        : {
            id: 'A01',
            sev: 'listo',
            titulo: 'fBoT',
            detalle: 'fBoD',
            vars: { diff: Math.round(dif) },
            seConfirma: false,
          },
    );
  },
};

/* ---------- estado de verificación del equipo ----------
   No es una regla de docs/01 §5: es el sello del perfil, que docs/01 §8 pide mostrar
   y docs/02 pone también como cinta permanente. Va en la lista de hallazgos porque
   es lo que más conviene que la persona no pase por alto: un archivo impecable para
   un equipo que nadie probó sigue necesitando la prueba parado. */
const VERIFICACION: Regla = {
  id: 'verificacion',
  que: 'el equipo fue probado parado en un monitor real',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const estado = c.perfil.verificacion.estado;
    if (estado === 'verificado' || estado === 'confirmado') return nada;
    return soloHallazgos({
      id: 'verificacion',
      sev: 'advierte',
      titulo: 'fEqT',
      detalle: 'fEqD',
      seConfirma: true,
    });
  },
};

/* ---------- A06: un producto que queda en cero ---------- */
/* Salió de probar los archivos reales de Gon: las cuatro prescripciones del
   Cuffia traen la columna `Ferti` en 0 en todo el lote, y la app informaba
   «0 kg» sin decir nada más. Es verdad y se queda corto: si eso sale al equipo,
   va un producto en cero y nadie lo notó (P-44, aprobado por Gon).

   Informa, no advierte: una columna en cero puede ser exactamente lo que se
   quiso, y la herramienta no decide eso (regla 8). Solo habla cuando TODOS los
   valores son cero; los ceros sueltos los mira P05 contra el perfil. */
const A06: Regla = {
  id: 'A06',
  porProducto: true,
  que: 'la columna de dosis no es cero en todo el lote',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const reparto = delProducto(c.cifras, c.indiceProducto).repartoDosis;
    if (reparto.size !== 1 || !reparto.has(0)) return nada;
    const ha = reparto.get(0) ?? 0;
    if (ha <= 0) return nada;
    return soloHallazgos({
      id: 'A06',
      sev: 'informa',
      titulo: 'rA06T',
      detalle: 'rA06D',
      vars: { v: c.columna, ha: { n: ha, d: 2 } },
      seConfirma: false,
      resolverEn: 'datos',
      resolverCon: 'goData',
    });
  },
};

/** Litros o kilos totales. Sale del mapa de trabajo, así que una reparación
    aplicada se ve en el balance. */
export function totalDeProducto(c: Contexto): number | null {
  const factor = factorDelTotal(c.unidad, c.distanciaSurco);
  return factor === null ? null : delProducto(c.cifras, c.indiceProducto).producto * factor;
}

/** Las 15 con ★ de docs/01 §5, más G06, que la lectura ya permite evaluar gratis. */
/* ---------- P11: el equipo acepta el formato que la app escribe ---------- */
/* La app exporta shapefile y nada más (D-142), pero hasta ahora nada comprobaba
   que el equipo lo leyera. El esquema admite `iso-xml`, `geojson`, `kml`,
   `geotiff` y `json`, así que un perfil que declarara solo `iso-xml` dejaba que la
   persona se llevara al lote un archivo que el equipo no abre, sin una palabra
   (P-52).

   **Bloquea**, y no advierte, porque de este lado no hay arreglo: la app no sabe
   escribir esos formatos. Advertir sería dejar seguir hacia un archivo que no
   sirve, y eso se descubre en el lote.

   Un perfil que no declara formatos queda **sin evaluar**, no aprobado: `formatos`
   es opcional en el esquema y la mayoría de los perfiles de hoy no lo trae. Eso lo
   dice el paso 1 por `pideDelPerfil`, antes de cargar el archivo. */

/** Lo único que escribe esta app. Si alguna vez escribe otra cosa, esto crece y
    la regla sigue sirviendo sin tocarla. */
/* Lo que la app sabe escribir hoy. El ISO-XML entró con D-244: sale junto al
   shapefile cuando el perfil lo declara. Esta lista es la que usa P11 para
   decidir si bloquea, así que agregar acá un formato que no se escribe de verdad
   haría que P11 deje pasar un caso que no tiene salida. */
const FORMATOS_QUE_ESCRIBE: readonly FormatoSalida[] = ['shapefile', 'iso-xml'];

/* ---------- P12: el equipo documenta la tarea que vas a hacer ---------- */
/* Elegís sembrar y el perfil del dron solo documenta pulverización. El archivo va
   a salir igual, pero puede que la máquina no sepa qué hacer con él.

   **Avisa, no bloquea**, y la diferencia la decidió Gon (D-234). Bloquear sería
   leer «no documentado» como «no puede», y eso es inventar un dato del monitor,
   justo lo que prohíbe la regla 6. Hoy solo cuatro de los ocho perfiles declaran
   sus tareas, y los Agras llevan tolva además de picos: el dato está incompleto,
   no cerrado. Frenar a alguien cuyo equipo sí puede hacerlo sería peor que el
   problema que se quiere evitar.

   El perfil que no declara `operaciones` queda **sin evaluar**, no aprobado, igual
   que P11 con los formatos. */
const P12: Regla = {
  id: 'P12',
  que: 'el equipo documenta la tarea declarada',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['operaciones'],
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const declaradas = c.perfil.operaciones;
    if (!declaradas?.length) return noSePuede('P12', 'operaciones');
    if (declaradas.includes(c.tarea)) return nada;
    return soloHallazgos({
      id: 'P12',
      sev: 'advierte',
      titulo: 'rP12T',
      detalle: 'rP12D',
      vars: {
        // las claves y no los identificadores: «pulverizacion» no es inglés (D-255)
        tarea: { claves: [CLAVE_TAREA[c.tarea]] },
        documenta: { claves: declaradas.map((x) => CLAVE_TAREA[x]) },
      },
      seConfirma: true,
    });
  },
};

/* ---------- P13: el equipo pide la dosis en números enteros ---------- */
/* Si todas son enteras, salen sin decimales y no hay nada que decir. Si alguna no lo es,
   sale como está: redondearla cambia la dosis, y eso no se hace solo (regla 3). Lo que
   haga el equipo con la coma no lo sabemos, así que avisa y no bloquea (D-268).

   No va en `pideDelPerfil`: sin el dato no hay una verificación pendiente, hay un archivo
   con dos decimales, como siempre. */
const P13: Regla = {
  id: 'P13',
  porProducto: true,
  que: 'las dosis son números enteros, si el equipo los pide',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    if (!c.perfil) return nada;
    // la tarea declarada es la del primer producto
    if (c.indiceProducto > 0 && Array.isArray(c.perfil.atributos.dosisEntera))
      return noEvaluada('P13', 'falta-tarea');
    if (!pideEnteros(c.perfil, c.tarea)) return nada;
    // el factor de escala es del primer producto, igual que al exportar
    const factor = c.indiceProducto === 0 ? (c.perfil.atributos.factorEscala ?? 1) : 1;
    const escritas = c.mapa.registros.map((_, i) => (c.mapa.dosis[i]?.[c.indiceProducto] ?? 0) * factor);
    const cuales = dosisConDecimales(escritas);
    if (cuales.length === 0) return nada;
    return soloHallazgos({
      id: 'P13',
      sev: 'advierte',
      titulo: 'rP13T',
      detalle: 'rP13D',
      vars: {
        n: cuales.length,
        total: new Set(escritas).size,
        cuales: { n: cuales.slice(0, 4), mas: cuales.length > 4 },
      },
      registros: c.mapa.registros
        .filter((_, i) => cuales.includes(escritas[i] as number))
        .map((r) => r.numero),
      seConfirma: true,
    });
  },
};

const P11: Regla = {
  id: 'P11',
  que: 'el equipo acepta el formato que la app escribe',
  aplicaA: 'prescripcion',
  pideDelPerfil: ['salida.formatos'],
  evaluar: (c) => {
    if (!c.perfil) return nada;
    const declarados = c.perfil.salida.formatos;
    if (!declarados?.length) return noSePuede('P11', 'salida.formatos');
    if (declarados.some((f) => FORMATOS_QUE_ESCRIBE.includes(f))) return nada;
    return soloHallazgos({
      id: 'P11',
      sev: 'bloquea',
      titulo: 'rP11T',
      detalle: 'rP11D',
      vars: { v: declarados.join(', '), esc: FORMATOS_QUE_ESCRIBE.join(', ') },
      seConfirma: false,
    });
  },
};

/* ---------- A03: las dosis entran en el rango del marbete ---------- */
/* El rango lo carga la persona leyendo la etiqueta del producto. La app no sabe
   qué se está aplicando y no recomienda dosis: lo único que hace acá es comparar
   lo que trae el archivo contra los dos números que le dieron, y decir cuáles se
   salen y en qué polígonos.

   **No es M04 con otro nombre**, y por eso las dos pueden saltar juntas: M04 dice
   que el EQUIPO no va a poder aplicar esa dosis, y sale del perfil; A03 dice que la
   dosis está fuera de lo que declara el marbete, que es del producto y lo decide
   quien lo aplica. Un mismo valor puede estar bien para el monitor y fuera del
   marbete, o al revés.

   **Sin rango cargado no evalúa, y no devuelve `noSePuede`.** `noSePuede` nombra un
   dato que falta EN EL PERFIL y lo muestra en el paso 1 como algo que conseguir;
   esto no es un dato de equipo y que falte no es una carencia del perfil. La regla
   corre con el mínimo solo, con el máximo solo, o con los dos.

   Se confirma con «Entendido»: la decisión de aplicar igual es de la persona, y
   queda en la bitácora y en el informe. */
const A03: Regla = {
  id: 'A03',
  porProducto: true,
  que: 'las dosis entran en el rango del marbete que cargó la persona',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    if (!c.resumen) return nada;
    const min = c.marbeteMinimo;
    const max = c.marbeteMaximo;
    if (min === null && max === null) return nada;
    const estaFuera = (v: number): boolean => (min !== null && v < min) || (max !== null && v > max);
    const reparto = delProducto(c.cifras, c.indiceProducto).repartoDosis;
    const fuera = [...reparto.keys()].sort((a, b) => a - b).filter(estaFuera);
    if (fuera.length === 0) return nada;
    // qué polígonos tienen esas dosis, para poder marcarlos en el mapa
    const registros = c.mapa.registros
      .filter((_, i) => {
        const d = (c.mapa.dosis[i] ?? [])[c.indiceProducto];
        return d !== null && d !== undefined && estaFuera(d);
      })
      .map((r) => r.numero);
    /* El rango se escribe como lo cargó la persona: con un solo extremo no se
       inventa el otro poniendo 0 o infinito, que diría algo que no dijo. */
    const rango =
      min !== null && max !== null
        ? `${min} – ${max}`
        : min !== null
          ? `≥ ${min}`
          : `≤ ${max}`;
    return soloHallazgos({
      id: 'A03',
      sev: 'advierte',
      titulo: 'rA03T',
      detalle: 'rA03D',
      vars: {
        n: fuera.length,
        v: fuera.join(', '),
        rango,
        u: c.unidad,
      },
      seConfirma: true,
      registros,
    });
  },
};

/** Cuantos dias pasaron entre dos fechas `aaaa-mm-dd`. `null` si falta alguna o
    si no es una fecha de verdad.

    Se comparan a mediodia UTC y no a medianoche: asi un cambio de horario de
    verano no corre la cuenta un dia entero. Es el mismo truco que usa
    `FECHA_MINIMA` en `destinos.ts`. */
function diasEntre(desde: string | null, hasta: string): number | null {
  if (!desde || !/^\d{4}-\d{2}-\d{2}$/.test(desde)) return null;
  const a = Date.parse(`${desde}T12:00:00Z`);
  const b = Date.parse(`${hasta}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  /* Que el calendario exista: `2026-02-31` parsea en algunos motores. */
  if (new Date(a).toISOString().slice(0, 10) !== desde) return null;
  return Math.round((b - a) / 86_400_000);
}

/* ---------- A05: antiguedad del dato ---------- */
/* La ultima de P-26 que se podia hacer. Las otras tres -P07, P08 y P10- piden
   campos que ningun perfil declara, y sin fuente no se inventan (regla 6, D-219).

   Solo informa, y SIN UMBRAL, por lo mismo que A04: cuantos dias son «muchos»
   depende del cultivo, de la epoca y de que se esta midiendo. Un NDVI de trigo en
   macollaje envejece en una semana; un mapa de suelo sirve por anios. Decidirlo
   por la persona seria aconsejar, y esta herramienta no aconseja.

   Lo que hace es poner la fecha adelante. Una prescripcion no dice de cuando es
   el dato con el que se dibujo: el shapefile no lo trae, y en la pantalla del
   monitor menos. Pasa que se aplica en noviembre un mapa de agosto sin que nadie
   lo note, y eso no lo descubre ninguna regla de geometria.

   La fecha la escribe la persona por trabajo, que es lo que Gon decidio para los
   otros dos datos que ningun perfil trae (D-223, «pedirlos por trabajo»). */
const A05: Regla = {
  id: 'A05',
  que: 'de cuando es el dato con el que se dibujo la prescripcion',
  aplicaA: 'prescripcion',
  evaluar: (c) => {
    const dias = diasEntre(c.fechaDelDato, c.hoy);
    if (dias === null) return noEvaluada('A05', 'falta-fecha');
    /* La cadena cruda; el orden de los campos lo pone la pantalla (D-249). */
    const f = { iso: c.fechaDelDato as string };

    /* Una fecha posterior a hoy casi seguro es un error de tipeo, pero no se
       corrige ni se descarta: se dice lo que dice el archivo. Quien la escribio es
       el unico que sabe si queria poner otro anio. */
    if (dias < 0) {
      return soloHallazgos({
        id: 'A05',
        sev: 'informa',
        titulo: 'rA05T',
        detalle: 'rA05futuroD',
        vars: { f },
        seConfirma: false,
      });
    }

    return soloHallazgos({
      id: 'A05',
      sev: 'informa',
      titulo: 'rA05T',
      detalle: dias === 0 ? 'rA05hoyD' : 'rA05D',
      vars: { f, n: dias },
      seConfirma: false,
    });
  },
};

export const REGLAS: readonly Regla[] = [
  G01,
  G02,
  G03,
  G04,
  G05,
  G06,
  G08,
  G09,
  P01,
  P02,
  P03,
  P04,
  P05,
  P06,
  P09,
  P11,
  P12,
  P13,
  M04,
  M05,
  A01,
  A03,
  A04,
  M02,
  M01,
  M03,
  A06,
  VERIFICACION,
  A05,
];

/** Las que `docs/01` marca con ★ para v0.1. G06 y `verificacion` no llevan ★. */
export const CON_ESTRELLA = [
  'G01',
  'G02',
  'G03',
  'G04',
  'G05',
  'P01',
  'P02',
  'P03',
  'P04',
  'P05',
  'P06',
  'P09',
  'M04',
  'M05',
  'A01',
] as const;
