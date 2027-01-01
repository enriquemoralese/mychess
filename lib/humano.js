import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { VALOR, probabilidad } from './evaluacion.js';

const { centros, rasgos, pesos } = JSON.parse(readFileSync(new URL('../recursos/humano.json', import.meta.url), 'utf8'));
export const RASGOS = ['perdida', 'raiz', 'mejor', 'captura', 'botin', 'recaptura', 'jaque', 'cuelga', 'huye', 'olvida', 'amenaza', 'n', 'b', 'r', 'q', 'k', 'enroque', 'retrocede', 'distancia', 'insiste', 'centro', 'corona'];
const COLUMNAS = 'abcdefgh';
const contrario = (color) => (color === 'w' ? 'b' : 'w');
const valor = (tipo) => (tipo === 'k' ? 10 : VALOR[tipo]);

export const nivelLichess = (rating) => 620 + 0.72 * rating;
export const nivelChesscom = (rating) => Math.round((rating - 620) / 0.72);

function enPeligro(tablero, casilla, { type, color }) {
  const atacantes = tablero.attackers(casilla, contrario(color));
  if (!atacantes.length) return false;
  const menor = Math.min(...atacantes.map((desde) => valor(tablero.get(desde).type)));
  return menor < valor(type) || !tablero.attackers(casilla, color).length;
}

function rasgosDe(jugada, perdida, { tablero, ultima, propia, expuestas }) {
  const { from, to, piece, color, captured } = jugada;
  const despues = new Chess(jugada.after);
  const pieza = { type: jugada.promotion ?? piece, color };
  const avance = (Number(to[1]) - Number(from[1])) * (color === 'w' ? 1 : -1);
  const ancho = COLUMNAS.indexOf(to[0]) - COLUMNAS.indexOf(from[0]);
  const cuelga = enPeligro(despues, to, pieza) && valor(pieza.type) > (captured ? VALOR[captured] : 0);
  const amenaza = tablero.board().flat().some((otra) => otra && otra.color !== color && valor(otra.type) > valor(pieza.type) && despues.attackers(otra.square, color).includes(to));
  const enroque = jugada.san.startsWith('O-O');
  return [
    perdida / 10,
    Math.sqrt(perdida / 10),
    perdida === 0,
    Boolean(captured),
    captured ? VALOR[captured] / 3 : 0,
    Boolean(captured) && ultima?.slice(2, 4) === to,
    despues.inCheck(),
    cuelga ? VALOR[pieza.type] / 3 : 0,
    expuestas.has(from) ? VALOR[piece] / 3 : 0,
    expuestas.size > 0 && !expuestas.has(from) && !captured,
    amenaza,
    piece === 'n', piece === 'b', piece === 'r', piece === 'q', piece === 'k' && !enroque,
    enroque,
    avance < 0 && piece !== 'k',
    Math.max(Math.abs(avance), Math.abs(ancho)) / 7,
    propia?.slice(2, 4) === from,
    1 - Math.max(Math.abs(COLUMNAS.indexOf(to[0]) - 3.5), Math.abs(Number(to[1]) - 4.5)) / 3.5,
    Boolean(jugada.promotion) && jugada.promotion === 'q',
  ].map(Number);
}

export function describir(fen, lineas, previas = []) {
  const tablero = new Chess(fen);
  const turno = tablero.turn();
  const porJugada = new Map(lineas.map((linea) => [linea.pv[0], probabilidad(linea)]));
  const mejor = Math.max(...porJugada.values());
  const expuestas = new Set(tablero.board().flat().filter((pieza) => pieza && pieza.color === turno && pieza.type !== 'k' && pieza.type !== 'p' && enPeligro(tablero, pieza.square, pieza)).map(({ square }) => square));
  const contexto = { tablero, ultima: previas.at(-1), propia: previas.at(-2), expuestas };
  return tablero.moves({ verbose: true })
    .filter(({ lan }) => porJugada.has(lan))
    .map((jugada) => {
      const perdida = mejor - porJugada.get(jugada.lan);
      return { uci: jugada.lan, san: jugada.san, fen: jugada.after, captura: jugada.captured ?? null, perdida, rasgos: rasgosDe(jugada, perdida, contexto) };
    });
}

const ANCLA = 450;
const FILO = { raiz: 1.5 };

export function pesosDe(rating, estilo = {}) {
  const nivel = Math.min(centros.at(-1), Math.max(centros[0], nivelLichess(rating)));
  const tramo = Math.max(0, Math.min(centros.length - 2, centros.findLastIndex((centro) => centro <= nivel)));
  const parte = (nivel - centros[tramo]) / (centros[tramo + 1] - centros[tramo]);
  return RASGOS.map((nombre) => {
    const i = rasgos.indexOf(nombre);
    return pesos[tramo][i] * (1 - parte) + pesos[tramo + 1][i] * parte + (estilo[nombre] ?? 0) - (FILO[nombre] ?? 0) * (rating - ANCLA) / 1000;
  });
}

export function repartir(jugadas, vector) {
  const puntajes = jugadas.map(({ rasgos: valores }) => valores.reduce((total, dato, i) => total + dato * vector[i], 0));
  const mayor = Math.max(...puntajes);
  const crudas = puntajes.map((puntaje) => Math.exp(puntaje - mayor));
  const total = crudas.reduce((a, b) => a + b, 0);
  return crudas.map((cruda) => cruda / total);
}

export function sortear(opciones, partes, azar = Math.random) {
  let resto = azar() * partes.reduce((a, b) => a + b, 0);
  for (const [i, parte] of partes.entries()) {
    resto -= parte;
    if (resto <= 0) return opciones[i];
  }
  return opciones.at(-1);
}

export const elegirHumana = (jugadas, { rating, estilo, azar }) => sortear(jugadas, repartir(jugadas, pesosDe(rating, estilo)), azar);
