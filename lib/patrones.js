import { Chess } from 'chess.js';
import { VALOR } from './evaluacion.js';

const PRISA_SEGUNDOS = 5;
const CASOS_MINIMOS = 3;
const PARTE_MINIMA = 0.4;
const PLURALES = { n: 'knights', b: 'bishops', r: 'rooks', q: 'queens' };
const contrario = (color) => (color === 'w' ? 'b' : 'w');

export const FRASE_DEL_MODO = {
  entregada: 'You moved it into danger.',
  amenazada: 'It was already under attack.',
  sin_guardia: 'Your move took away a guard.',
  linea_abierta: 'Your move opened a line to it.',
};

function cerco(fen, casilla, color) {
  const tablero = new Chess(fen);
  return { atacantes: tablero.attackers(casilla, contrario(color)).length, defensores: tablero.attackers(casilla, color).length };
}

function capturasPosibles(fen, casilla, color) {
  const [piezas, , enroques] = fen.split(' ');
  return new Chess(`${piezas} ${contrario(color)} ${enroques} - 0 1`).moves({ verbose: true }).filter(({ to }) => to === casilla);
}

export function modoDeColgar({ antes, jugada, golpe, color }) {
  if (golpe.hasta === jugada.hasta) return 'entregada';
  const previo = cerco(antes, golpe.hasta, color);
  const capturas = capturasPosibles(antes, golpe.hasta, color);
  const barata = capturas.some(({ piece }) => piece !== 'k' && VALOR[piece] < VALOR[golpe.captura]);
  if (capturas.length && (barata || capturas.length > previo.defensores)) return 'amenazada';
  const luego = cerco(jugada.fen, golpe.hasta, color);
  if (luego.defensores < previo.defensores) return 'sin_guardia';
  return luego.atacantes > previo.atacantes ? 'linea_abierta' : null;
}

const conPrisa = ({ gastado }) => gastado !== null && gastado !== undefined && gastado < PRISA_SEGUNDOS;
const conModo = (...modos) => ({ detalle }) => modos.includes(detalle?.modo);

const PATRONES = [
  {
    cumple: conPrisa,
    valido: (casos) => casos.filter(({ apuro }) => apuro).length * 2 <= casos.length,
    dato: (a, b) => `You hung ${a} of ${b} pieces in under ${PRISA_SEGUNDOS} seconds.`,
    regla: 'Count to five, then ask: what can they take?',
  },
  { cumple: conModo('amenazada'), dato: (a, b) => `${a} of your ${b} hung pieces were already under attack.`, regla: 'Before you move, look for your pieces under attack.' },
  { cumple: conModo('entregada'), dato: (a, b) => `${a} of ${b} times, you moved the piece into danger.`, regla: 'Before you let go, check who attacks that square.' },
  { cumple: conModo('sin_guardia', 'linea_abierta'), dato: (a, b) => `${a} of ${b} times, you removed a guard or opened a line.`, regla: 'Before you move a piece, ask: what was it protecting?' },
  ...Object.entries(PLURALES).map(([pieza, plural]) => ({
    cumple: ({ detalle }) => detalle?.pieza === pieza,
    dato: (a, b) => `${a} of your ${b} hung pieces were ${plural}.`,
    regla: `Before every move, check that your ${plural} are safe.`,
  })),
];

export function patronDe(errores) {
  const colgadas = errores.filter(({ tema }) => tema === 'colgada');
  const [mayor] = PATRONES
    .map((patron) => ({ ...patron, casos: colgadas.filter(patron.cumple) }))
    .filter(({ casos, valido = () => true }) => casos.length >= CASOS_MINIMOS && casos.length >= colgadas.length * PARTE_MINIMA && valido(casos))
    .toSorted((a, b) => b.casos.length - a.casos.length);
  if (!mayor) return null;
  return { cumple: mayor.cumple, dato: mayor.dato(mayor.casos.length, colgadas.length), regla: mayor.regla };
}
