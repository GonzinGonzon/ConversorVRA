/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Lo que una regla necesita para decidir, y nada más.

   Separar el contexto del estado de la interfaz tiene un motivo: una regla se
   prueba armando un contexto, sin montar la app. Si una regla necesitara mirar la
   pantalla, estaría mal escrita. */

import type { Lectura, ResumenColumna } from '../io/leer';
import type { Cifras, Mapa } from './mapa';
import type { Conversion } from '../config/unidades';
import type { CampoDePerfil, Perfil, Operacion } from '../profiles/esquema';
import type { Area } from '../io/geometria';
import type { Clave, Variables } from '../i18n/index';
import type { LimiteLeido, PoligonoLimite } from '../io/limite/modelo';
import type { MedidaDeRelacion, Solape } from './limite/medir';

export type Severidad = 'bloquea' | 'advierte' | 'informa' | 'listo';

/** Qué mira la regla (docs/06 §4). */
export type AplicaA = 'prescripcion' | 'limite' | 'relacion';

/** Por qué una regla no se pudo correr. No es un error: es la verdad, y se informa
    en vez de dar la regla por aprobada (D-37). */
export type Motivo =
  | 'sin-dato-de-perfil'
  | 'sin-limite'
  | 'falta-L02'
  /** No hay superficie tratada que comparar contra el límite. */
  | 'sin-superficie'
  /** La búsqueda de solapes todavía está corriendo (D-210). */
  | 'solapes-calculandose'
  /** Terminó, y hubo polígonos que no se pudieron comparar entre sí (D-262). */
  | 'solapes-sin-comparar'
  /** La prescripción todavía se está midiendo contra el límite (D-216). */
  | 'limite-midiendose'
  /** Se contestó qué es cada polígono, pero la medición falló (D-262). */
  | 'limite-sin-medir'
  /** La persona no cargó el ancho de trabajo, que no sale de ningún perfil
      porque depende del implemento y no del monitor (D-222). */
  | 'falta-ancho'
  | 'falta-fecha'
  /** La persona no cargó el escalón del controlador de caudal, que tampoco es del
      monitor: es de otro aparato (D-222). */
  | 'falta-incremento'
  /** Del segundo producto no se declara la tarea, y lo que pide el equipo
      depende de ella (D-269). */
  | 'falta-tarea'
  /** El mapa está en metros y la regla mide en el terreno (D-257). */
  | 'falta-wgs84'
  | 'limite-descartado';

/* ---------- el límite del lote ---------- */

export type RespuestaL02 = {
  /** Qué es cada polígono del límite, por número. */
  clases: ReadonlyMap<number, 'lote' | 'exclusion'>;
  /** Cuáles de los lotes corresponden a este trabajo. */
  elegidos: ReadonlySet<number>;
};

export type EstadoLimite =
  | { clase: 'no-cargado' }
  /** Se cargó pero tiene un problema que impide usarlo, y la persona siguió igual. */
  | { clase: 'descartado'; porque: string }
  | {
      clase: 'cargado';
      leido: LimiteLeido;
      /** null hasta que la persona responda L02. */
      respuesta: RespuestaL02 | null;
      /** Lotes elegidos y exclusiones, ya resueltos desde la respuesta. */
      lotes: PoligonoLimite[];
      exclusiones: PoligonoLimite[];
      /** Las mediciones contra la prescripción, si se pudieron hacer. */
      medida: MedidaDeRelacion | null;
      /** Los huecos del contorno se sacaron, porque el equipo no los admite
          (L08, P-53). Vive acá y no solo en `lotes` porque volver a responder L02
          rehace los lotes desde `leido`: sin esto, la reparación se deshacía sola
          y el informe seguía diciendo que estaba aplicada. */
      sinHuecos: boolean;
    };

/** Un producto de la operación: la columna de dosis y todo lo que la acompaña.

    Siembra y fertilización pueden ir en el mismo archivo, con dosis que no están
    correlacionadas, y es UNA operación que se verifica entera (D-130, Gon). La
    geometría es una sola; esto es lo que cambia de un producto al otro. */
export type Producto = {
  columna: string;
  unidad: string;
  distanciaSurco: number | null;
  /** El escalón de dosis del controlador de caudal, en la unidad del producto.
      Lo escribe la persona por trabajo y NUNCA sale de un perfil: no es una
      propiedad del modelo de monitor sino un ajuste del controlador, que es otro
      aparato y se configura por máquina (D-222). `null` = no lo cargó, y M03
      queda no evaluada. */
  incremento: number | null;
  clase: 'mezcla' | 'producto';
  fueraDeZona: number | null;
  totalEsperado: number | null;
  /** Rango de dosis del marbete del producto, el que lee la persona en la etiqueta
      y carga a mano (A03). No sale del perfil ni de ninguna tabla nuestra: la app
      no sabe qué producto se aplica y no recomienda dosis. `null` = no lo cargó, y
      entonces A03 no evalúa. Va en la unidad de trabajo del producto. */
  marbeteMinimo: number | null;
  marbeteMaximo: number | null;
};

export type Contexto = {
  /** El archivo tal como se leyó. No cambia nunca. */
  lectura: Lectura;
  /** El mapa sobre el que se trabaja: igual a la lectura hasta que se repara algo.
      Las reglas que miran geometría o dosis miran ACÁ, no la lectura: si no, una
      reparación aplicada no se vería reflejada en la revisión. */
  mapa: Mapa;
  cifras: Cifras;
  /** null = todavía no eligió equipo. Las reglas de perfil no corren. */
  perfil: Perfil | null;

  /** El límite del lote es opcional (D-46). Sin él, las reglas L quedan no evaluadas. */
  limite: EstadoLimite;
  /** Solapes de la prescripción consigo misma (G07).

      `null` NO es «no hay»: es «todavía no se sabe», porque la búsqueda está
      corriendo en otro hilo (D-210). G07 se declara no verificable, nunca limpia:
      dar por aprobado lo que no se miró sería el peor error que puede cometer
      esta herramienta. */
  solapes: readonly Solape[] | null;

  /** Los registros que no se pudieron comparar con algún otro, o `'todos'` si la
      cuenta se cayó entera y no se sabe cuáles fueron (D-262).

      Lo encontrado vale igual, pero G07 no puede darse por limpia: en lo que no se
      comparó puede haber una superposición que frena. */
  solapesSinComparar: readonly number[] | 'todos';

  /** ¿El worker todavía está midiendo la prescripción contra el límite? (D-216)

      Existe porque `limite.medida` vale `null` tanto cuando no se pudo medir como
      cuando todavía no se midió, y las reglas tienen que decir cuál de las dos
      pasó: una es un problema del archivo y la otra es esperar un segundo. */
  midiendoLimite: boolean;

  /** Ancho de trabajo en metros, el del botalón o la barra. Lo escribe la persona
      por trabajo: depende del implemento, no del monitor (D-222). `null` = no lo
      cargó, y M01 queda no evaluada. */
  /** La tarea declarada en el paso 1 (D-234). La necesita P12, que compara lo que
      vas a hacer contra lo que el perfil documenta. */
  tarea: Operacion;
  anchoDeTrabajo: number | null;

  /** Cuándo se tomó el dato con el que se dibujó la prescripción: el vuelo, el
      pasaje del satélite, el muestreo. En `aaaa-mm-dd`. La escribe la persona por
      trabajo, igual que el ancho (D-223): ningún shapefile la trae. `null` = no la
      cargó, y A05 queda no evaluada. */
  fechaDelDato: string | null;

  /** Hoy, en `aaaa-mm-dd`. La pone la app, no el motor.

      El motor no mira el reloj a propósito: una regla que lee la hora del sistema
      no se puede probar ni repetir, y la auditoría dejaría de depender solo del
      archivo. Es el mismo criterio de `bitacora.ts`, que recibe `ahora`. */
  hoy: string;

  /** Todos los productos de la operación, en orden. Siempre hay al menos uno. */
  productos: readonly Producto[];
  /** El resumen de la columna de cada producto, en el mismo orden. */
  resumenes: readonly (ResumenColumna | null)[];
  /** Qué producto mira esta corrida. 0 cuando hay uno solo, y 0 también para las
      reglas que son de la operación y no de un producto. */
  indiceProducto: number;

  /* Lo que declaró la persona en el paso Datos, PARA EL PRODUCTO DE ESTA CORRIDA.
     El motor los cambia antes de correr una regla `porProducto`, así que las
     reglas siguen leyendo `c.unidad` sin saber que hay más de un producto. */
  columna: string;
  resumen: ResumenColumna | null;
  /** Vacío = todavía no la eligió. P09 bloquea si falta. */
  unidad: string;
  /** Distanciamiento entre surcos en centímetros. Solo hace falta cuando la dosis
      está por metro de surco (sem/m): sin él, el total no se puede calcular. */
  distanciaSurco: number | null;
  clase: 'mezcla' | 'producto';
  fueraDeZona: number | null;
  totalEsperado: number | null;
  marbeteMinimo: number | null;
  marbeteMaximo: number | null;

  /** La conversión de unidad que se aplicó, si se aplicó alguna. Es del PRIMER
      producto: el perfil declara un solo canal (P-43).

      Está acá para que el informe la declare —unidad original, unidad de destino,
      factor y distanciamiento—, no para que una regla decida con ella: las reglas
      ya ven en `unidad` la unidad de trabajo, que es la que tienen las dosis. */
  conversion?: Conversion | null;

  umbralBalance: number;
  /** TODO(P-29): excedente tolerado fuera del límite. Propuesta sin confirmar. */
  excedenteTolerado: number;
  /** TODO(P-29): superposición mínima entre límite y prescripción. Sin confirmar. */
  superposicionMinima: number;
  areaDeTrabajo: Area;

  /** Bloqueos salteados en modo experto, por id de regla. */
  salteados: ReadonlySet<string>;
  modoExperto: boolean;
};

export type Hallazgo = {
  /** Id de la regla de docs/01 §5 o docs/06 §5.2. */
  id: string;
  sev: Severidad;
  titulo: Clave;
  detalle: Clave;
  vars?: Variables;
  /** Las advertencias se confirman con «Entendido». Los bloqueos no. */
  seConfirma: boolean;
  /** El modo experto no lo puede saltear. Es para lo que dejaría un archivo que no
      sirve en ningún lado: metros adentro de un .prj que dice WGS84 (D-257). */
  noSeSaltea?: boolean;
  resolverEn?: 'archivo' | 'datos' | 'reparaciones' | 'limite';
  resolverCon?: Clave;
  /** Números de registro que nombra el hallazgo. La pantalla los marca en el mapa:
      decir «12 polígonos fuera del límite» sin mostrar cuáles deja a la persona
      buscándolos a mano (pedido de Gon, 30-11-2026). */
  registros?: readonly number[];
  /** «limite» = frena solo el uso del límite, no la prescripción (D-47).
      La persona lo arregla o sigue sin límite, y eso queda en la bitácora. */
  alcance?: 'todo' | 'limite';
  /** De qué producto habla, cuando la operación lleva más de uno: el nombre de la
      columna. «La dosis se va del rango» sin decir si es la semilla o el
      fertilizante no le sirve a nadie. */
  producto?: string;
};

/** Una regla que no pudo correr, con el porqué. */
export type NoVerificable = { id: string; motivo: Motivo; campo?: CampoDePerfil };

export type Salida = { hallazgos: Hallazgo[]; noVerificables: NoVerificable[] };

export type Regla = {
  id: string;
  /** Qué mira, en una línea. Va al informe. */
  que: string;
  aplicaA: AplicaA;
  /** Corre una vez por producto. El motor le cambia `columna`, `unidad` y las
      demás antes de cada corrida, y le pone sufijo al id a partir del segundo. */
  porProducto?: boolean;
  /** Compara superficies o distancias del terreno, así que necesita el mapa en
      grados. Con el mapa en metros queda no evaluada sin correr: leería los metros
      como grados y encontraría cualquier cosa, o nada (D-257). */
  mideEnElTerreno?: boolean;
  /** Si falta el límite, la regla queda no evaluada sin correr. */
  requiere?: readonly 'limite'[];
  /** Datos del perfil sin los que esta regla no puede correr. Se declara acá, al
      lado del `noSePuede` que los nombra, para que el paso 1 pueda decir qué no se
      va a poder verificar sin una tabla aparte que se desactualice (P-21). */
  pideDelPerfil?: readonly CampoDePerfil[];
  /** Reglas de las que depende: si no tienen respuesta, queda no evaluada. */
  depende?: readonly string[];
  evaluar: (c: Contexto) => Salida;
};

export const nada: Salida = { hallazgos: [], noVerificables: [] };

export const soloHallazgos = (...h: Hallazgo[]): Salida => ({ hallazgos: h, noVerificables: [] });

export const noSePuede = (id: string, campo: CampoDePerfil): Salida => ({
  hallazgos: [],
  noVerificables: [{ id, motivo: 'sin-dato-de-perfil', campo }],
});

export const noEvaluada = (id: string, motivo: Motivo): Salida => ({
  hallazgos: [],
  noVerificables: [{ id, motivo }],
});

/** El límite está cargado y usable. */
export const limiteUsable = (
  c: Contexto,
): Extract<EstadoLimite, { clase: 'cargado' }> | null =>
  c.limite.clase === 'cargado' ? c.limite : null;

export const SIN_LIMITE: EstadoLimite = { clase: 'no-cargado' };
