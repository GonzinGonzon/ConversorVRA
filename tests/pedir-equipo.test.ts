/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* Qué fija esta prueba: que el mail de «¿No está tu monitor?» lleve los datos del
   equipo y **nada del archivo ni del lote**, y que vaya a la dirección de contacto
   de Espinal y no a otra.

   Por qué importa lo segundo. Es el mismo agujero que D-172 tapó con los datos de
   cobro: en un repositorio público, cambiar `contacto@espinal.com.ar` por otra
   dirección pasa todas las revisiones. Los tipos no miran el contenido de una
   cadena, `npm run red` mira orígenes de red y un `mailto:` no lo es, y la política
   de seguridad de contenido no se mete con a dónde apunta un enlace de adentro.
   Así que acá está escrita de nuevo, a propósito.

   Y lo primero es la promesa de la portada. El texto de la pantalla dice «Nada del
   archivo ni del lote»: esta prueba es lo que lo sostiene cuando alguien agregue un
   campo al mail sin pensar de dónde sale. La lista de renglones se compara entera,
   así que un campo nuevo rompe la prueba y obliga a decidir a mano si ese dato puede
   viajar. */
import { describe, expect, it } from 'vitest';
import { pedidoComoMailto, pedidoComoTexto, type Pedido } from '../src/profiles/pedido';
import { DECLARADOS_VACIOS, type DatosDeclarados } from '../src/profiles/desde-archivo';
import { CORREO_DE_REPORTES } from '../src/config/espinal';
import { IDIOMAS, interpolar, traductor, type Diccionario, type Idioma } from '../src/i18n/index';
import esAR from '../i18n/es-AR.json';
import en from '../i18n/en.json';
import ptBR from '../i18n/pt-BR.json';

const DICCIONARIOS: Record<Idioma, Diccionario> = {
  'es-AR': esAR as Diccionario,
  en: en as Diccionario,
  'pt-BR': ptBR as Diccionario,
};
const t = traductor(DICCIONARIOS['es-AR']);

const APP = { nombre: 'Conversor de prescripciones', version: '0.0.1' };

const DECLARADO: DatosDeclarados = {
  ...DECLARADOS_VACIOS,
  marca: 'Marca Inventada',
  modelos: 'Modelo A\nModelo B',
  unidad: 'L/ha',
  carpeta: 'PRESCRIP',
  firmware: '4.2.1',
  nota: 'Lo probé con una pasada de 18 m.',
};

const pedido = (declarado: DatosDeclarados | null): Pedido => ({ declarado, app: APP });

describe('el mail va a la dirección de contacto de Espinal', () => {
  it('y a ninguna otra', () => {
    expect(CORREO_DE_REPORTES).toBe('contacto@espinal.com.ar');
    expect(pedidoComoMailto(pedido(DECLARADO), t)).toMatch(
      /^mailto:contacto@espinal\.com\.ar\?/,
    );
  });

  it('no lleva ninguna otra dirección adentro', () => {
    const url = pedidoComoMailto(pedido(DECLARADO), t);
    const arrobas = [...decodeURIComponent(url).matchAll(/[\w.+-]+@[\w.-]+/g)].map((m) => m[0]);
    expect(arrobas).toEqual(['contacto@espinal.com.ar']);
  });
});

describe('qué viaja y qué no', () => {
  it('lleva los datos del equipo que la persona declaró, y nada más', () => {
    /* La comparación es de la lista entera a propósito: así un campo agregado sin
       pensarlo rompe acá y no en el mail de alguien. */
    expect(pedidoComoTexto(pedido(DECLARADO), t).split('\n')).toEqual([
      'Marca: Marca Inventada',
      'Modelos: Modelo A, Modelo B',
      'Unidad de la dosis que acepta el equipo: L/ha',
      'Carpeta en el equipo: PRESCRIP',
      'Firmware o app declarado: 4.2.1',
      'Algo más para dejar anotado: Lo probé con una pasada de 18 m.',
      '',
      'Contame qué equipo es y, si lo probaste, qué pasó:',
      '',
      '',
      '— Conversor de prescripciones 0.0.1',
    ]);
  });

  it('los modelos van en un renglón, aunque se escriban en varios', () => {
    const texto = pedidoComoTexto(pedido({ ...DECLARADO, modelos: 'A\nB\nC' }), t);
    expect(texto).toContain('Modelos: A, B, C');
    expect(texto.split('\n').filter((l) => l.startsWith('Modelos:'))).toHaveLength(1);
  });

  it('sin nada declarado el mail sirve igual, con los campos en blanco', () => {
    const texto = pedidoComoTexto(pedido(null), t);
    expect(texto.split('\n').slice(0, 6).every((l) => l.endsWith('Sin declarar'))).toBe(true);
    /* Sin marca, el asunto no inventa un equipo. */
    const asunto = decodeURIComponent(pedidoComoMailto(pedido(null), t));
    expect(asunto).toContain('subject=Conversor de prescripciones — pedido de equipo');
    expect(asunto).not.toContain('— pedido de equipo —');
  });

  it('con marca, el asunto la nombra: el mail se ordena solo en la bandeja', () => {
    expect(decodeURIComponent(pedidoComoMailto(pedido(DECLARADO), t))).toContain(
      'subject=Conversor de prescripciones — pedido de equipo — Marca Inventada',
    );
  });
});

describe('los seis textos están en los tres idiomas', () => {
  const CLAVES = ['ped.t', 'ped.d', 'ped.cta', 'ped.queViaja', 'ped.asunto', 'ped.contame'];

  it.each(IDIOMAS)('%s: sin faltantes y sin marcadores sueltos', (idioma) => {
    const dic = DICCIONARIOS[idioma] as Record<string, string>;
    for (const clave of CLAVES) {
      expect(dic[clave], `falta ${clave} en ${idioma}`).toBeTruthy();
      expect(interpolar(dic[clave] as string, {})).not.toMatch(/\{\w+\}/);
    }
  });

  it.each(IDIOMAS)('%s: el cuerpo del mail se arma entero', (idioma) => {
    const texto = pedidoComoTexto(pedido(DECLARADO), traductor(DICCIONARIOS[idioma]));
    expect(texto).not.toMatch(/\{\w+\}/);
    /* Una clave sin traducir se vería como el nombre de la clave. */
    expect(texto).not.toMatch(/\bped\.\w+/);
    expect(texto).toContain('Marca Inventada');
  });
});
