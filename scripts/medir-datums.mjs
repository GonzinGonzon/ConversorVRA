/* SPDX-License-Identifier: AGPL-3.0-only
   Copyright (C) 2026 Gonzalo Amieva García
   Conversor de prescripciones. Sin NINGUNA GARANTIA; ver LICENSE. */
/* P-32: qué hace proj4 con un .prj argentino.

   Se corre con el proj4 que tiene instalado el proyecto, que es el que va a correr
   en el navegador. Punto de prueba: zona rural de San Luis. */

import proj4 from 'proj4';

const PUNTO = [-65.9, -33.6]; // lon, lat

/* Distancia sobre el elipsoide, aproximada con haversine: alcanza y sobra para
   medir corrimientos de decenas o cientos de metros. */
const R = 6371008.8;
const rad = (g) => (g * Math.PI) / 180;
function metros(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const la1 = rad(a[1]);
  const la2 = rad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const CASOS = [
  {
    nombre: 'Campo Inchauspe — ESRI, SIN TOWGS84 (lo que trae un .prj de ArcGIS)',
    wkt: 'GEOGCS["GCS_Campo_Inchauspe",DATUM["D_Campo_Inchauspe",SPHEROID["International_1924",6378388.0,297.0]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',
  },
  {
    nombre: 'Campo Inchauspe — EPSG:4221 CON TOWGS84[-148,136,90]',
    wkt: 'GEOGCS["Campo Inchauspe",DATUM["Campo_Inchauspe",SPHEROID["International 1924",6378388,297,AUTHORITY["EPSG","7022"]],TOWGS84[-148,136,90,0,0,0,0],AUTHORITY["EPSG","6221"]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4221"]]',
  },
  {
    nombre: 'POSGAR 94 — EPSG:4694 con TOWGS84[0,0,0]',
    wkt: 'GEOGCS["POSGAR 94",DATUM["Posiciones_Geodesicas_Argentinas_1994",SPHEROID["GRS 1980",6378137,298.257222101],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4694"]]',
  },
  {
    nombre: 'POSGAR 98 — EPSG:4190 con TOWGS84[0,0,0]',
    wkt: 'GEOGCS["POSGAR 98",DATUM["Posiciones_Geodesicas_Argentinas_1998",SPHEROID["GRS 1980",6378137,298.257222101],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4190"]]',
  },
  {
    nombre: 'POSGAR 2007 — EPSG:5340 con TOWGS84[0,0,0]',
    wkt: 'GEOGCS["POSGAR 2007",DATUM["Posiciones_Geodesicas_Argentinas_2007",SPHEROID["GRS 1980",6378137,298.257222101],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","5340"]]',
  },
  {
    nombre: 'POSGAR 98 — ESRI, SIN TOWGS84',
    wkt: 'GEOGCS["GCS_POSGAR_1998",DATUM["D_POSGAR_1998",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',
  },
  {
    nombre: 'Gauss-Krüger faja 3 sobre Campo Inchauspe — EPSG:22173, SIN TOWGS84 (ESRI)',
    wkt: 'PROJCS["Campo_Inchauspe_Argentina_3",GEOGCS["GCS_Campo_Inchauspe",DATUM["D_Campo_Inchauspe",SPHEROID["International_1924",6378388.0,297.0]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",3500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",-66.0],PARAMETER["Scale_Factor",1.0],PARAMETER["Latitude_Of_Origin",-90.0],UNIT["Meter",1.0]]',
    proyectado: true,
  },
  {
    nombre: 'Gauss-Krüger faja 3 — EPSG:22173 CON TOWGS84[-148,136,90]',
    wkt: 'PROJCS["Campo Inchauspe / Argentina 3",GEOGCS["Campo Inchauspe",DATUM["Campo_Inchauspe",SPHEROID["International 1924",6378388,297],TOWGS84[-148,136,90,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",-90],PARAMETER["central_meridian",-66],PARAMETER["scale_factor",1],PARAMETER["false_easting",3500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    proyectado: true,
  },
  {
    nombre: 'SIRGAS 2000 — ESRI, SIN TOWGS84 (P-85)',
    wkt: 'GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',
  },
];

console.log(`proj4 ${proj4.version ?? '(sin version expuesta)'}`);
console.log(`punto de prueba: ${PUNTO[0]}, ${PUNTO[1]} (San Luis rural)\n`);

/* Para los proyectados hace falta primero llevar el punto a esas coordenadas
   planas; se usa la MISMA definición, así el ida y vuelta aísla el datum. */
for (const caso of CASOS) {
  try {
    const t = proj4(caso.wkt, 'EPSG:4326');
    let entrada = PUNTO;
    if (caso.proyectado) entrada = t.inverse(PUNTO);
    const salida = t.forward(entrada);
    const d = metros(PUNTO, salida);
    console.log(`${caso.nombre}`);
    console.log(
      `   salida: ${salida[0].toFixed(7)}, ${salida[1].toFixed(7)}   corrimiento: ${d.toFixed(1)} m`,
    );
  } catch (e) {
    console.log(`${caso.nombre}`);
    console.log(`   ROMPIÓ: ${e instanceof Error ? e.message : String(e)}`);
  }
  console.log('');
}

/* El caso proyectado, bien medido: se toma una coordenada plana de verdad y se la
   lee con las DOS definiciones. La diferencia entre las dos salidas es lo que
   sufre un archivo real de Gauss-Krüger. */
console.log('--- Gauss-Kruger faja 3: la misma coordenada plana, leida de dos formas ---');
{
  const conTowgs = CASOS[7].wkt;
  const sinTowgs = CASOS[6].wkt;
  // una coordenada plana plausible en faja 3 (centro -66, falso este 3.500.000)
  const plana = [3490800, 6281500];
  const a = proj4(sinTowgs, 'EPSG:4326').forward(plana);
  const b = proj4(conTowgs, 'EPSG:4326').forward(plana);
  console.log(`   plana: ${plana[0]}, ${plana[1]}`);
  console.log(`   sin TOWGS84: ${a[0].toFixed(7)}, ${a[1].toFixed(7)}`);
  console.log(`   con TOWGS84: ${b[0].toFixed(7)}, ${b[1].toFixed(7)}`);
  console.log(`   diferencia entre las dos lecturas: ${metros(a, b).toFixed(1)} m`);
}
console.log('');

/* ¿proj4 conoce los códigos EPSG de memoria, o hay que darle el WKT? */
console.log('--- ¿conoce los códigos EPSG sin que se los definan? ---');
for (const codigo of ['EPSG:4326', 'EPSG:4221', 'EPSG:22173', 'EPSG:5340', 'EPSG:4190']) {
  try {
    proj4(codigo, 'EPSG:4326');
    console.log(`   ${codigo}: lo conoce`);
  } catch (e) {
    console.log(`   ${codigo}: NO (${e instanceof Error ? e.message : String(e)})`);
  }
}
