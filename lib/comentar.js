import { Chess } from 'chess.js';
import { UMBRAL } from './analisis.js';
import { defensoresDe, piezasAtacadas } from './evaluacion.js';
import { descifrar, explicarAcierto, ideaDe, puntos } from './explicar.js';
import { nombrar } from './notacion.js';
import { modoDeColgar } from './patrones.js';

const PRISA = 5;
const CON_TIEMPO = 30;
const LINEA = 5;
const MATE_LARGO = 5;
const DEJADAS = new Set(['tactica_perdida', 'mate_perdido']);
const dejada = ({ tema, propia }) => DEJADAS.has(tema) || (tema === 'peon' && propia >= 0);
const VOCES = {
  propia: { sujeto: 'You', tu: 'your', te: 'you', otro: 'They' },
  ajena: { sujeto: 'They', tu: 'their', te: 'them', otro: 'You' },
};
const MODOS = {
  amenazada: ' It was already under attack before this move.',
  sin_guardia: ' This move took away a guard.',
  linea_abierta: ' This move opened a line to it.',
};

const enLinea = (pasos) => pasos.slice(0, LINEA).map(({ san }) => san).join(' ');
const contrario = (color) => (color === 'w' ? 'b' : 'w');
export const reloj = (segundos) => `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`;

function doble(golpe, color, tu) {
  const objetivos = piezasAtacadas(golpe.fen, golpe.hasta, contrario(color));
  if (objetivos.length < 2) return '';
  const [uno, dos] = objetivos.toSorted((a, b) => 'kqrbn'.indexOf(a.type) - 'kqrbn'.indexOf(b.type));
  return `, which hits ${tu} ${nombrar(uno.type)} and ${nombrar(dos.type)} at once`;
}

function colgada({ jugada, golpe, cambiada, ...datos }, momento, { tu, otro }) {
  const pieza = `${tu} ${nombrar(golpe.captura)}`;
  const costo = `That costs ${puntos(-cambiada)}.`;
  const modo = modoDeColgar({ ...datos, jugada, golpe, antes: momento.antes, color: momento.color });
  if (modo === 'entregada') return `This puts ${pieza} on ${golpe.hasta}, where it can be taken with ${golpe.san}. ${costo}`;
  const sola = defensoresDe(jugada.fen, golpe.hasta, momento.color) === 0;
  return `${otro} can take ${pieza} on ${golpe.hasta}${sola ? ', which nothing defends,' : ''} with ${golpe.san}.${MODOS[modo] ?? ''} ${costo}`;
}

function falla(datos, momento, voz) {
  const { tema, jugada, castigo, ideal, propia, posible, golpe } = datos;
  const { sujeto, te, tu, otro } = voz;
  if (new Chess(jugada.fen).isStalemate()) return 'This is stalemate. The game ends in a draw on the spot.';
  if (tema === 'mate_recibido') return `This allows mate in ${momento.respuesta.mate}${golpe ? `, starting with ${golpe.san}` : ''}.`;
  if (tema === 'mate_perdido' && momento.mejor.mate > MATE_LARGO) return `${sujeto} missed ${ideal[0].san}, the start of a long forced mate.`;
  if (tema === 'mate_perdido') return `${sujeto} had mate in ${momento.mejor.mate}, starting with ${ideal[0].san}.`;
  if (tema === 'colgada') return colgada(datos, momento, voz);
  if (tema === 'tactica_recibida') return `This allows ${golpe.san}${doble(golpe, momento.color, tu)}. The line ${enLinea(castigo.slice(1))} costs ${te} ${puntos(-propia)}.`;
  if (tema === 'tactica_perdida') return `${sujeto} missed ${ideal[0].san}. The line ${enLinea(ideal)} wins ${puntos(posible)}.`;
  if (tema === 'peon' && propia < 0) return `After ${enLinea(castigo.slice(1))}, ${te === 'you' ? 'you are' : 'they are'} ${puntos(-propia)} down.`;
  if (tema === 'peon') return `${sujeto} passed up ${ideal[0].san}, which was worth ${puntos(posible - propia)}.`;
  if (!golpe) return 'This gives away part of the position.';
  const idea = ideaDe(jugada.fen, golpe.uci);
  return `${otro} can answer ${golpe.san}${idea ? `, which ${idea}` : ''}.`;
}

function mejorDe({ ideal }, momento) {
  const [primera] = ideal;
  if (momento.mejor.mate > 0) return `Best was ${primera.san}, with mate in ${momento.mejor.mate}.`;
  const idea = ideaDe(momento.antes, primera.uci);
  return `Best was ${primera.san}${idea ? `, which ${idea}` : ''}.`;
}

function remate(datos, propia, siguiente) {
  if (!siguiente) return null;
  const tomada = siguiente.perdida < UMBRAL.imprecision;
  if (dejada(datos)) {
    if (tomada) return `After ${siguiente.san}, ${propia ? 'your' : 'their'} chance was gone.`;
    return propia ? `They gave you another chance with ${siguiente.san}.` : `You gave them another chance with ${siguiente.san}.`;
  }
  if (propia) return tomada ? `They made you pay with ${siguiente.san}.` : `They missed it and played ${siguiente.san}.`;
  return tomada ? `You took the chance with ${siguiente.san}.` : `You let the chance go with ${siguiente.san}.`;
}

function ritmo({ gastado, reloj: quedaba, apuro }) {
  if (quedaba === null || gastado === null) return null;
  if (apuro) return `Played with ${reloj(quedaba)} on the clock.`;
  return gastado < PRISA && quedaba > CON_TIEMPO ? `Played in ${Math.max(1, Math.round(gastado))} s with ${reloj(quedaba)} on the clock.` : null;
}

export function comentar(momento, { jugada, siguiente, propia, ventaja }) {
  if (ventaja !== null) {
    const { texto, contraste } = explicarAcierto({ ...momento, ventaja });
    return { texto, mejor: null, notas: [contraste].filter(Boolean), tema: null };
  }
  if (jugada.clase === 'mejor' || (!jugada.seria && jugada.perdida < UMBRAL.imprecision)) {
    const idea = ideaDe(momento.antes, momento.uci);
    return { texto: idea ? `${jugada.san} ${idea}.` : '', mejor: null, notas: [], tema: null };
  }
  const datos = descifrar(momento);
  return {
    texto: falla(datos, momento, propia ? VOCES.propia : VOCES.ajena),
    mejor: dejada(datos) ? null : mejorDe(datos, momento),
    notas: jugada.seria ? [remate(datos, propia, siguiente), ritmo(jugada)].filter(Boolean) : [],
    tema: jugada.seria ? datos.tema : null,
  };
}
