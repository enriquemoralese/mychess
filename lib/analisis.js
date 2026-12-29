import { Chess } from 'chess.js';
import { faseDe, precisionDe, probabilidad } from './evaluacion.js';
import { explicarAcierto, explicarError } from './explicar.js';

export const VERSION = 5;
export const UMBRAL = { buena: 2, imprecision: 5, error: 10, grave: 15 };
const TOLERANCIA_RESPUESTA = 5;
const SIGUE_EN_JUEGO = 45;
const VENTAJA_BRILLANTE = 12;
const PROFUNDO = { nodos: 600_000, lineas: 3 };

export function clasificar({ perdida, esMejor, probDespues }, { destacada = false, regalo = 0 } = {}) {
  if (destacada) return 'gran';
  if (esMejor) return 'mejor';
  if (perdida >= UMBRAL.error && regalo >= UMBRAL.error && probDespues >= SIGUE_EN_JUEGO) return 'omision';
  if (perdida >= UMBRAL.grave) return 'grave';
  if (perdida >= UMBRAL.error) return 'error';
  if (perdida >= UMBRAL.imprecision) return 'imprecision';
  return perdida >= UMBRAL.buena ? 'buena' : 'excelente';
}

function medir(jugada, antes, despues) {
  const probAntes = probabilidad(antes[0]);
  const esMejor = antes[0].pv[0] === jugada.uci;
  const probDespues = esMejor ? probAntes : 100 - probabilidad(despues[0]);
  const perdida = Math.max(0, probAntes - probDespues);
  return { probAntes, probDespues, perdida, esMejor };
}

const enApuro = (partida, reloj) => partida.base !== null && reloj !== null && reloj <= Math.max(10, partida.base * 0.1);

function esRecaptura(partida, jugada) {
  const previa = partida.jugadas[jugada.n - 1];
  return Boolean(jugada.captura && previa?.captura && previa.uci.slice(2, 4) === jugada.uci.slice(2, 4));
}

function aciertoDestacado(partida, jugada, medida, lineas) {
  if (!medida.esMejor || !lineas[1] || jugada.n < 10 || esRecaptura(partida, jugada)) return null;
  const ventaja = probabilidad(lineas[0]) - probabilidad(lineas[1]);
  const segundaMala = probabilidad(lineas[1]) < 85;
  if (ventaja < VENTAJA_BRILLANTE || !segundaMala || medida.probAntes < 30) return null;
  if (new Chess(jugada.antes).moves().length < 4) return null;
  return ventaja;
}

export async function evaluarPartida(partida, motor, avisar = () => {}) {
  const posiciones = [partida.jugadas[0].antes, ...partida.jugadas.map((jugada) => jugada.despues)];
  const evaluaciones = await Promise.all(
    posiciones.map(async (fen) => {
      const lineas = await motor.analizar(fen);
      avisar();
      return lineas;
    }),
  );
  const dudosas = partida.jugadas.filter(
    (jugada) => jugada.color === partida.color && medir(jugada, evaluaciones[jugada.n], evaluaciones[jugada.n + 1]).perdida >= UMBRAL.error,
  );
  const profundas = new Map();
  await Promise.all(
    dudosas.flatMap(({ n }) => [n, n + 1]).filter((n, i, todas) => todas.indexOf(n) === i).map(async (n) => {
      profundas.set(n, await motor.analizar(posiciones[n], PROFUNDO));
    }),
  );
  return evaluaciones.map((lineas, n) => profundas.get(n) ?? lineas);
}

export function construirAnalisis(partida, evaluaciones) {
  const errores = [];
  const aciertos = [];
  let regalo = 0;
  const jugadas = partida.jugadas.map((jugada) => {
    const antes = evaluaciones[jugada.n];
    const despues = evaluaciones[jugada.n + 1];
    const medida = medir(jugada, antes, despues);
    const propia = jugada.color === partida.color;
    const ventaja = aciertoDestacado(partida, jugada, medida, antes);
    const clase = clasificar(medida, { destacada: ventaja !== null, regalo });
    regalo = medida.perdida;
    const contexto = {
      id: `${partida.id}-${jugada.n}`,
      partida: partida.id,
      rival: partida.rival,
      fecha: partida.fecha,
      n: jugada.n,
      numero: jugada.n,
      color: jugada.color,
      antes: jugada.antes,
      uci: jugada.uci,
      san: jugada.san,
      probAntes: medida.probAntes,
      probDespues: medida.probDespues,
      mejor: antes[0],
    };
    if (propia && !medida.esMejor && medida.perdida >= UMBRAL.error) {
      errores.push({
        ...contexto,
        clase,
        perdida: medida.perdida,
        fase: faseDe(jugada.antes, jugada.n),
        apuro: enApuro(partida, jugada.reloj),
        gastado: jugada.gastado,
        aceptadas: antes.filter((linea) => linea.pv[0] !== jugada.uci && medida.probAntes - probabilidad(linea) <= TOLERANCIA_RESPUESTA).map((linea) => linea.pv[0]),
        ...explicarError({ ...contexto, respuesta: despues[0] }),
      });
    }
    if (propia && ventaja !== null) {
      aciertos.push({ ...contexto, ventaja, ...explicarAcierto({ ...contexto, segunda: antes[1], ventaja }) });
    }
    return {
      n: jugada.n,
      color: jugada.color,
      san: jugada.san,
      uci: jugada.uci,
      fen: jugada.despues,
      reloj: jugada.reloj,
      gastado: jugada.gastado,
      apuro: enApuro(partida, jugada.reloj),
      fase: faseDe(jugada.antes, jugada.n),
      perdida: Math.round(medida.perdida * 10) / 10,
      clase,
      blancas: Math.round((jugada.color === 'w' ? medida.probDespues : 100 - medida.probDespues) * 10) / 10,
      mejorUci: antes[0].pv[0] ?? null,
    };
  });
  const propias = jugadas.filter((jugada) => jugada.color === partida.color);
  const precision = propias.reduce((suma, { perdida }) => suma + precisionDe(perdida), 0) / propias.length;
  const { jugadas: originales, ...datos } = partida;
  return { version: VERSION, ...datos, inicio: originales[0].antes, precision: Math.round(precision * 10) / 10, jugadas, errores, aciertos };
}

export async function juzgar(fen, uci, motor) {
  const [antes, despues] = await Promise.all([
    motor.analizar(fen, { nodos: 400_000, lineas: 1, urgente: true }),
    motor.analizar(new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).after, { nodos: 400_000, lineas: 1, urgente: true }),
  ]);
  const medida = medir({ uci }, antes, despues);
  return { perdida: Math.round(medida.perdida * 10) / 10, aceptada: medida.perdida <= TOLERANCIA_RESPUESTA, clase: clasificar(medida) };
}
