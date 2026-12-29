import { Chess } from 'chess.js';

export const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function probabilidad(linea) {
  if (linea.mate !== null) return linea.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * linea.cp)) - 1);
}

export function precisionDe(perdida) {
  return Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * perdida) - 3.1669));
}

export function materialDe(fen, color) {
  let balance = 0;
  for (const letra of fen.split(' ')[0]) {
    const valor = VALOR[letra.toLowerCase()];
    if (valor) balance += letra === letra.toUpperCase() ? valor : -valor;
  }
  return color === 'w' ? balance : -balance;
}

const hayRecaptura = ({ fen, hasta }) => new Chess(fen).moves({ verbose: true }).some(({ to }) => to === hasta);

export function gananciaEnLinea(fenInicial, pasos, color) {
  const inicial = materialDe(fenInicial, color);
  let ganancia = 0;
  for (const [i, paso] of pasos.entries()) {
    const siguiente = pasos[i + 1];
    const estable = siguiente ? !siguiente.captura : !paso.captura || !hayRecaptura(paso);
    if (estable) ganancia = materialDe(paso.fen, color) - inicial;
  }
  return ganancia;
}

export function faseDe(fen, jugadaNumero) {
  const piezas = fen.split(' ')[0].match(/[nbrq]/gi)?.length ?? 0;
  if (piezas <= 6) return 'final';
  return jugadaNumero < 20 ? 'apertura' : 'medio';
}

export function piezasAtacadas(fen, casilla, colorAtacante) {
  const tablero = new Chess(fen);
  const rival = colorAtacante === 'w' ? 'b' : 'w';
  const objetivos = [];
  for (const fila of tablero.board()) {
    for (const pieza of fila) {
      if (!pieza || pieza.color !== rival || pieza.type === 'p') continue;
      if (tablero.attackers(pieza.square, colorAtacante).includes(casilla)) objetivos.push(pieza);
    }
  }
  return objetivos;
}

export function defensoresDe(fen, casilla, color) {
  return new Chess(fen).attackers(casilla, color).length;
}
