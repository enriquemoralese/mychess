import { familiaApertura } from './panel.js';

const PUNTOS_SIN_REDUCIR = 240;
const TRAMOS = 120;
const ULTIMAS = 30;
const FILAS = 5;
const MINIMO_PARTIDAS = 20;
const Z_CLARA = 2.5;
const DIFERENCIA_MINIMA = 0.05;
export const PARTIDAS_DE_AJUSTE = 10;
const SIN_NOMBRE = new Set(['Undefined', 'Unclassified']);

const suma = (lista, valor) => lista.reduce((total, elemento) => total + valor(elemento), 0);

export function reducir(ratings) {
  if (ratings.length <= PUNTOS_SIN_REDUCIR) return ratings.map((_, i) => i);
  const elegidos = new Set([0, ratings.length - 1]);
  for (let tramo = 0; tramo < TRAMOS; tramo += 1) {
    const desde = Math.floor((tramo * ratings.length) / TRAMOS);
    const hasta = Math.floor(((tramo + 1) * ratings.length) / TRAMOS);
    let minimo = desde;
    let maximo = desde;
    for (let i = desde + 1; i < hasta; i += 1) {
      if (ratings[i] < ratings[minimo]) minimo = i;
      if (ratings[i] > ratings[maximo]) maximo = i;
    }
    elegidos.add(minimo).add(maximo);
  }
  return [...elegidos].toSorted((a, b) => a - b);
}

export function mejorEstable(partidas) {
  const lugar = (lista) => lista.reduce((elegido, { rating }, i) => (rating > lista[elegido].rating ? i : elegido), 0);
  if (!partidas.length) return null;
  const tope = lugar(partidas);
  if (partidas.length <= PARTIDAS_DE_AJUSTE) return { i: tope, estable: false, tope: partidas[tope].rating };
  return { i: PARTIDAS_DE_AJUSTE + lugar(partidas.slice(PARTIDAS_DE_AJUSTE)), estable: true, tope: partidas[tope].rating };
}

const porRitmo = (partidas) => [...Map.groupBy(partidas.filter(({ rating, oficial }) => rating && oficial), ({ ritmo }) => ritmo)];

export const mejoresRatings = (partidas) => Object.fromEntries(porRitmo(partidas).flatMap(([ritmo, lista]) => {
  const { i, estable, tope } = mejorEstable(lista);
  return estable ? [[ritmo, { rating: lista[i].rating, fecha: lista[i].fecha, tope }]] : [];
}));

function serieDe(ritmo, partidas) {
  const punto = (i) => {
    const { fecha, rating, rival, resultado } = partidas[i];
    return { i, fecha, rating, rival, resultado };
  };
  const ratings = partidas.map(({ rating }) => rating);
  const { i: mejor, tope } = mejorEstable(partidas);
  const elegidos = [...new Set([...reducir(ratings), mejor])].toSorted((a, b) => a - b);
  return {
    ritmo,
    partidas: partidas.length,
    mejor: { ...punto(mejor), trasElInicio: tope > ratings[mejor] },
    puntos: elegidos.map(punto),
    ultimas: partidas.slice(-ULTIMAS).map((_, i) => punto(Math.max(0, partidas.length - ULTIMAS) + i)),
  };
}

const esperado = ({ rating, ratingRival }) => 1 / (1 + 10 ** ((ratingRival - rating) / 400));

export function medirApertura(partidas) {
  const esperados = partidas.map(esperado);
  const puntos = suma(partidas, ({ resultado }) => resultado);
  const diferencia = puntos - suma(esperados, (valor) => valor);
  const desviacion = Math.sqrt(suma(esperados, (valor) => valor * (1 - valor)));
  const z = desviacion ? diferencia / desviacion : 0;
  const mismoLado = Math.sign(puntos / partidas.length - 0.5) === Math.sign(z);
  const clara = mismoLado && partidas.length >= MINIMO_PARTIDAS && Math.abs(z) >= Z_CLARA && Math.abs(diferencia / partidas.length) >= DIFERENCIA_MINIMA;
  return { partidas: partidas.length, puntaje: Math.round((100 * puntos) / partidas.length), z, veredicto: clara ? Math.sign(z) : 0 };
}

function aperturasDe(partidas) {
  const validas = partidas.filter(({ apertura, jugadas, rating, ratingRival }) => jugadas > 0 && rating && ratingRival && !SIN_NOMBRE.has(apertura));
  if (!validas.length) return null;
  const grupos = [...Map.groupBy(validas, ({ apertura, color }) => `${color}|${familiaApertura(apertura)}`)]
    .map(([clave, lista]) => ({ color: clave[0], nombre: clave.slice(2), ...medirApertura(lista) }))
    .toSorted((a, b) => b.partidas - a.partidas || b.puntaje - a.puntaje);
  const porZ = grupos.filter(({ veredicto }) => veredicto).toSorted((a, b) => b.z - a.z);
  const mejor = porZ.find(({ veredicto }) => veredicto > 0) ?? null;
  const peor = porZ.findLast(({ veredicto }) => veredicto < 0) ?? null;
  const limpia = (grupo) => grupo && { color: grupo.color, nombre: grupo.nombre, partidas: grupo.partidas, puntaje: grupo.puntaje };
  const filas = (color) => {
    const delColor = grupos.filter((grupo) => grupo.color === color);
    return delColor.filter((grupo, i) => i < FILAS || grupo === mejor || grupo === peor).map(limpia);
  };
  return {
    partidas: validas.length,
    juzgables: grupos.filter((grupo) => grupo.partidas >= MINIMO_PARTIDAS).length,
    w: filas('w'),
    b: filas('b'),
    mejor: limpia(mejor),
    peor: limpia(peor),
  };
}

export function armarTrayectoria(partidas) {
  return {
    total: partidas.length,
    ritmos: porRitmo(partidas).map(([ritmo, lista]) => serieDe(ritmo, lista)),
    aperturas: {
      vivo: aperturasDe(partidas.filter(({ ritmo }) => ritmo !== 'diaria')),
      diaria: aperturasDe(partidas.filter(({ ritmo }) => ritmo === 'diaria')),
    },
  };
}
