/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Ninguna pantalla ni el motor escriben un texto a mano (D-255, D-256, regla 10).

   La paridad de los diccionarios no alcanza: prueba que lo que pasa por `t()`
   está en los tres idiomas, y no dice nada de lo que nunca pasó por ahí. La
   leyenda del mapa estuvo en castellano para todos desde el principio y las
   pruebas daban bien.

   Se mira el árbol del código y no el texto con una expresión regular: así un
   comentario, una clase de CSS o una comparación no cuentan, y un texto partido
   en dos ramas de un condicional sí.

   Cubre lo que se dibuja (`src/app`, `src/ui`), lo que esas pantallas anotan en la
   bitácora, y las frases que arman los lectores y los que escriben (`src/io`): esas
   salen como clave y cifras, y el texto lo pone quien dibuja. */

import { readFileSync, readdirSync } from 'node:fs';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';

/** Nombres propios y siglas: no se traducen. */
const NO_SE_TRADUCE = ['@espinal.relevamientos', 'espinal.com.ar', 'Espinal', '(EPSG:'];

const HAY_PALABRA = /\p{L}{3,}/u;
const ATRIBUTO_QUE_SE_LEE = /^(title|alt|placeholder|aria-label|rotulo|titulo|label)$/;

type Nodo = { type: string; start: number; [k: string]: unknown };
const esNodo = (x: unknown): x is Nodo =>
  typeof x === 'object' && x !== null && typeof (x as Nodo).type === 'string';

/** Los textos escritos a mano en un componente, con su renglón. */
function textosAMano(codigo: string): string[] {
  const salida: string[] = [];
  const anotar = (n: Nodo, texto: string) => {
    const limpio = texto.replace(/\s+/g, ' ').trim();
    if (!HAY_PALABRA.test(limpio) || NO_SE_TRADUCE.includes(limpio)) return;
    salida.push(`${codigo.slice(0, n.start).split('\n').length}: ${limpio}`);
  };

  /** `seLee`: lo que hay acá termina delante de una persona. */
  const mirar = (x: unknown, seLee: boolean): void => {
    if (Array.isArray(x)) return x.forEach((y) => mirar(y, seLee));
    if (!esNodo(x)) return;
    switch (x.type) {
      case 'JSXText':
        return anotar(x, x['value'] as string);
      case 'JSXAttribute': {
        const nombre = (x['name'] as { name?: unknown }).name;
        return mirar(x['value'], typeof nombre === 'string' && ATRIBUTO_QUE_SE_LEE.test(nombre));
      }
      case 'JSXElement':
      case 'JSXFragment':
        mirar((x['openingElement'] as Nodo | undefined)?.['attributes'], false);
        return mirar(x['children'], true);
      case 'Property': {
        /* Lo que se anota en la bitácora se lee después en la pantalla y en el PDF. */
        const clave = (x['key'] as { name?: unknown }).name;
        return mirar(x['value'], clave === 'detalle');
      }
      // lo que entra a una función —`t('clave')`— no es lo que sale
      case 'CallExpression':
        mirar(x['callee'], false);
        return mirar(x['arguments'], false);
      case 'ConditionalExpression':
        mirar(x['test'], false);
        mirar(x['consequent'], seLee);
        return mirar(x['alternate'], seLee);
      case 'BinaryExpression':
        if (x['operator'] !== '+') return;
        break;
      case 'MemberExpression':
        return mirar(x['object'], false);
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
      case 'FunctionDeclaration':
        return mirar(x['body'], false);
      case 'Literal':
        if (seLee && typeof x['value'] === 'string') anotar(x, x['value']);
        return;
      case 'TemplateLiteral':
        if (seLee) {
          for (const q of x['quasis'] as Nodo[]) anotar(q, (q['value'] as { cooked: string }).cooked);
        }
        return mirar(x['expressions'], seLee);
      default:
    }
    for (const [k, v] of Object.entries(x)) if (k !== 'type') mirar(v, seLee);
  };

  mirar(parseAst(codigo, { lang: 'tsx' }), false);
  return salida;
}

describe('la guarda ve lo que tiene que ver', () => {
  /* Una guarda que no encuentra nada puede estar mirando mal. */
  it.each([
    ['texto suelto', 'const a = <p>Hola mundo</p>;'],
    ['rama de un condicional', "const a = <p>{x === 'uno' ? 'Hola mundo' : t('k')}</p>;"],
    ['atributo que se lee', 'const a = <img alt="Hola mundo" />;'],
    ['plantilla', 'const a = <p>{`Hola mundo ${n}`}</p>;'],
    ['detalle de la bitácora', "anotar({ sobre: 'limite', detalle: si ? 'Hola mundo' : t('k') });"],
  ])('encuentra: %s', (_que, codigo) => {
    expect(textosAMano(codigo)).toEqual(['1: Hola mundo']);
  });

  it.each([
    ['clave del diccionario', "const a = <p>{t('hola.mundo')}</p>;"],
    ['clase de CSS', 'const a = <p class="hola-mundo">{t(\'k\')}</p>;'],
    ['comparación', "const a = <p>{x === 'hola' && <b />}</p>;"],
    ['comentario', 'const a = <p>{/* Hola mundo */}</p>;'],
  ])('deja pasar: %s', (_que, codigo) => {
    expect(textosAMano(codigo)).toEqual([]);
  });
});

describe('ninguna pantalla escribe un texto a mano', () => {
  const archivos = (['app', 'ui'] as const).flatMap((d) =>
    readdirSync(new URL(`../src/${d}/`, import.meta.url), { recursive: true })
      .map((f) => `${d}/${String(f).replace(/\\/g, '/')}`)
      .filter((f) => f.endsWith('.tsx')),
  );

  it('encuentra los componentes', () => {
    expect(archivos.length).toBeGreaterThan(10);
  });

  it.each(archivos)('src/%s', (f) => {
    const codigo = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    expect(textosAMano(codigo), `src/${f} muestra texto que no pasa por el diccionario`).toEqual([]);
  });
});

/* ==================== el motor de lectura y escritura ==================== */

/** Frases de `src/io` que no son un mensaje para nadie. */
const NO_ES_UN_MENSAJE = [
  // es un dato del informe, atado por una prueba a su texto traducido
  'latitud autálica sobre elipsoide WGS84',
  // nombres propios de marcos de referencia
  'Campo Inchauspe', 'POSGAR',
];

/** Dos palabras seguidas, o una letra o un signo que solo está en una frase. */
const ES_FRASE = /\p{L}{2,}[,.:;»]? «?\p{L}{2,}|[áéíóúñ¿¡«»]/iu;
/** El armado de un XML o de una definición de proj no es prosa. */
const ES_CODIGO = /<\/?\w|="|\+proj=/;

/** Las frases escritas adentro de un módulo que no dibuja, con su renglón. */
function frasesAMano(codigo: string): string[] {
  const salida: string[] = [];
  const mirar = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(mirar);
    if (!esNodo(x) || x.type === 'ImportDeclaration') return;
    const texto =
      x.type === 'TemplateElement'
        ? (x['value'] as { cooked: string }).cooked
        : x.type === 'Literal' && typeof x['value'] === 'string'
          ? x['value']
          : '';
    if (ES_FRASE.test(texto) && !ES_CODIGO.test(texto) && !NO_ES_UN_MENSAJE.some((n) => texto.startsWith(n))) {
      salida.push(`${codigo.slice(0, x.start).split('\n').length}: ${texto.replace(/\s+/g, ' ').trim()}`);
    }
    for (const [k, v] of Object.entries(x)) if (k !== 'type') mirar(v);
  };
  mirar(parseAst(codigo, { lang: 'ts' }));
  return salida;
}

const enCarpeta = (d: string, extension: RegExp): string[] =>
  readdirSync(new URL(`../src/${d}/`, import.meta.url), { recursive: true })
    .map((f) => `${d}/${String(f).replace(/\\/g, '/')}`)
    .filter((f) => extension.test(f));

describe('el motor de lectura y escritura no arma frases', () => {
  it.each([
    ['frase', "avisos.push('El archivo llegó cortado');", ['1: El archivo llegó cortado']],
    ['plantilla', 'avisos.push(`Quedaron ${n} bytes sueltos`);', ['1: bytes sueltos']],
    ['una sola palabra con acento', "const n = { 3: 'línea' };", ['1: línea']],
    ['clave', "avisos.push({ clave: 'lee.shpCortado', vars: { n } });", []],
    ['XML', 'const x = `<PDT A="PDT1" B="${n}"/>`;', []],
    ['comentario', '/* El archivo llegó cortado */ const a = 1;', []],
  ])('la guarda distingue: %s', (_que, codigo, espera) => {
    expect(frasesAMano(codigo)).toEqual(espera);
  });

  const archivos = enCarpeta('io', /\.ts$/);
  it('encuentra los módulos', () => expect(archivos.length).toBeGreaterThan(15));
  it.each(archivos)('src/%s', (f) => {
    const codigo = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    expect(frasesAMano(codigo), `src/${f} arma una frase en vez de mandar la clave`).toEqual([]);
  });
});

describe('ninguna pantalla muestra el texto crudo de un error', () => {
  /* El `message` de un error nuestro es la clave. Lo que se muestra sale de
     `dichoDe`, que sabe distinguir un error nuestro de uno ajeno. */
  it.each([...enCarpeta('app', /\.tsx?$/), ...enCarpeta('ui', /\.tsx?$/)])('src/%s', (f) => {
    const codigo = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    expect(codigo).not.toMatch(/\b(err|error|e)\.message\b/);
  });
});
