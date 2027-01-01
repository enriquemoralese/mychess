import { Chess } from 'chess.js';
import { clasificar } from './analisis.js';
import { sugerir } from './aperturas.js';
import { probabilidad } from './evaluacion.js';
import { explicarError } from './explicar.js';
import { describir, elegirHumana, sortear } from './humano.js';
import { bandaDe, claveDe } from './libro.js';
import { moverUci } from './notacion.js';
import { huellaDe } from './partida.js';
import { TEMAS } from './temas.js';

const INICIO = new Chess().fen();
const VISTAZO = { nodos: 25_000, urgente: true };
const REVISION = { nodos: 150_000, lineas: 2, urgente: true };
const RECORDADAS = 80;
const TABLAS = [{ cp: 0, mate: null, pv: [] }];
const esLegal = (fen, uci) => Boolean(moverUci(new Chess(fen), uci));
const HONDO_LIBRO = 16;
const MINIMO_LIBRO = 30;
const MINIMO_PROPIO = 2;
const ESCALON = 50;
const TOPE_NIVEL = 300;
const AVISO = 15;
const GANADA = 85;
const VIVA = 35;
const PERFIL_BASE = 600;

export const CASTIGO = {
  colgada: { nombre: 'The Thief', pieza: 'n', lema: 'Takes every piece you leave loose.', estilo: { amenaza: 1.4, botin: 0.6 }, dato: (veces, partidas) => `You left a piece loose ${veces} times in ${partidas} games.` },
  tactica_recibida: { nombre: 'The Ambusher', pieza: 'n', lema: 'Sets traps two moves ahead.', estilo: { amenaza: 1.6, jaque: 0.6 }, dato: (veces, partidas) => `You fell for ${veces} tactics in ${partidas} games.` },
  mate_recibido: { nombre: 'The King Hunter', pieza: 'q', lema: 'Goes straight for your king.', estilo: { jaque: 1.4, q: 0.6, amenaza: 0.6 }, dato: (veces, partidas) => `You allowed ${veces} mates in ${partidas} games.` },
  tactica_perdida: { nombre: 'The Generous One', pieza: 'b', lema: 'Leaves winning shots. Find them.', estilo: { cuelga: 0.9, olvida: 0.7 }, castiga: false, dato: (veces, partidas) => `You missed ${veces} winning shots in ${partidas} games.` },
  mate_perdido: { nombre: 'The Open King', pieza: 'k', lema: 'Leaves the king open. Finish the job.', estilo: { k: 0.9, enroque: -2 }, castiga: false, dato: (veces, partidas) => `You missed ${veces} mates in ${partidas} games.` },
  peon: { nombre: 'The Pawn Eater', pieza: 'p', lema: 'Eats every loose pawn.', estilo: { captura: 0.9 }, dato: (veces, partidas) => `You lost track of ${veces} pawns in ${partidas} games.` },
};

export const retadorDe = (tema) => CASTIGO[tema]?.nombre ?? null;
const porFecha = (analisis) => analisis.toSorted((a, b) => b.fecha - a.fecha);
const miProbabilidad = ({ blancas }, color) => (color === 'w' ? blancas : 100 - blancas);
const recorrido = ({ inicio, jugadas }, cuantas) => ({ origen: inicio, antes: jugadas.slice(0, cuantas).map(({ uci, fen }) => ({ uci, fen })) });
const alternar = (lista, indice) => (lista.length ? lista[indice % lista.length] : null);

function temaPrincipal(analisis, mision) {
  const cuentas = new Map();
  for (const { errores } of analisis) for (const { tema } of errores) if (CASTIGO[tema]) cuentas.set(tema, (cuentas.get(tema) ?? 0) + 1);
  const [mayor] = [...cuentas].toSorted((a, b) => Number(b[0] === mision) - Number(a[0] === mision) || b[1] - a[1]);
  return mayor ? { tema: mayor[0], veces: mayor[1] } : null;
}

function escapadas(analisis) {
  return porFecha(analisis).filter(({ resultado }) => resultado < 1).flatMap((partida) => {
    const { jugadas, color, rival, fecha, resultado, id } = partida;
    const mejores = jugadas.filter((jugada, i) => jugada.color !== color && i >= 16 && i < jugadas.length - 4 && miProbabilidad(jugada, color) >= GANADA && miProbabilidad(jugada, color) < 99.5);
    const punto = mejores.at(-1);
    return punto ? [{ id, ...recorrido(partida, punto.n + 1), fen: punto.fen, previas: jugadas.slice(Math.max(0, punto.n - 3), punto.n + 1).map(({ uci }) => uci), color, rival, fecha, resultado, ventaja: Math.round(miProbabilidad(punto, color)) }] : [];
  });
}

function revanchas(analisis) {
  return porFecha(analisis).filter(({ resultado }) => resultado === 0).flatMap((partida) => {
    const { errores, jugadas, color, rival, ratingRival, fecha, id } = partida;
    const [peor] = errores.filter(({ probAntes }) => probAntes >= VIVA).toSorted((a, b) => b.perdida - a.perdida);
    return peor ? [{ id, ...recorrido(partida, peor.n), fen: peor.antes, previas: jugadas.slice(Math.max(0, peor.n - 4), peor.n).map(({ uci }) => uci), color, rival, ratingRival, fecha, san: peor.san }] : [];
  });
}

export function repertorioPropio(analisis) {
  const nodos = {};
  for (const { jugadas, inicio, color } of analisis) {
    let fen = inicio;
    for (const jugada of jugadas.slice(0, HONDO_LIBRO)) {
      if (jugada.color === color) {
        const cuentas = (nodos[claveDe(fen)] ??= {});
        cuentas[jugada.uci] = (cuentas[jugada.uci] ?? 0) + 1;
      }
      fen = jugada.fen;
    }
  }
  return nodos;
}

export function armarBots({ rating, analisis, lados, mision = null, estado = {} }) {
  const base = rating ?? PERFIL_BASE;
  const ficha = (id) => estado?.[id] ?? { jugadas: 0, ganadas: 0, nivel: 0, indice: 0 };
  const nivel = (id, inicial) => Math.max(100, Math.round(inicial + ficha(id).nivel));
  const bots = [];
  const agregar = (id, inicial, datos) => bots.push({ id, rating: nivel(id, inicial), marca: { jugadas: ficha(id).jugadas, ganadas: ficha(id).ganadas }, inicio: INICIO, previas: [], origen: INICIO, antes: [], estilo: {}, castiga: false, libro: 'nivel', ...datos });

  for (const lado of lados) {
    agregar(`opening-${lado.lado}`, base, {
      tipo: 'apertura', lado: lado.lado, color: lado.color, pieza: lado.color === 'w' ? 'b' : 'p', nombre: `${lado.elegida.apodo} Sparring`,
      lema: 'Answers like real players at your level.', dato: `${lado.titulo}. It corrects you if you leave the plan.`, forzadas: lado.previas.map(({ uci }) => uci),
    });
  }
  const principal = temaPrincipal(analisis, mision);
  if (principal) {
    const { nombre, pieza, lema, estilo, castiga = true, dato } = CASTIGO[principal.tema];
    agregar('weakness', base, { tipo: 'debilidad', color: null, pieza, nombre, lema, estilo, castiga, dato: dato(principal.veces, analisis.length), regla: TEMAS[principal.tema].regla });
  }
  const revancha = alternar(revanchas(analisis), ficha('rematch').indice);
  if (revancha) {
    agregar('rematch', revancha.ratingRival ?? base, {
      tipo: 'revancha', color: revancha.color, pieza: 'q', nombre: `Round Two: ${revancha.rival}`, lema: 'The game you lost, before it went wrong.',
      dato: `You played ${revancha.san} here and lost. Find something better.`, inicio: revancha.fen, previas: revancha.previas, origen: revancha.origen, antes: revancha.antes, fecha: revancha.fecha, partida: revancha.id,
    });
  }
  const escapada = alternar(escapadas(analisis), ficha('escape').indice);
  if (escapada) {
    agregar('escape', base + 150, {
      tipo: 'cierre', color: escapada.color, pieza: 'k', nombre: 'The Escape Artist', lema: 'You are winning. Don\'t let it get away.',
      dato: `You were ${escapada.ventaja}% to win against ${escapada.rival} and ${escapada.resultado ? 'drew' : 'lost'}.`, inicio: escapada.fen, previas: escapada.previas, origen: escapada.origen, antes: escapada.antes, fecha: escapada.fecha, partida: escapada.id,
    });
  }
  const meta = (Math.floor(base / 100) + 1) * 100;
  agregar('gatekeeper', meta + 25, { tipo: 'meta', color: null, pieza: 'r', nombre: `The Gatekeeper of ${meta}`, lema: `Beat it and you play like a ${meta}.`, dato: `Plays and slips like real players around ${meta}.` });
  if (analisis.length >= 10) agregar('twin', base, { tipo: 'gemelo', color: null, pieza: 'p', nombre: 'Your Twin', lema: 'Plays your openings and your mistakes.', dato: 'See your habits from the other side.', libro: 'propio' });
  return bots;
}

export function anotarBot(estado, bot, resultado, guiada = false) {
  const previa = estado?.[bot.id] ?? { jugadas: 0, ganadas: 0, nivel: 0, indice: 0 };
  const paso = guiada ? 0 : resultado === 1 ? ESCALON : resultado === 0 ? -ESCALON : 0;
  return {
    ...estado,
    [bot.id]: {
      jugadas: previa.jugadas + 1,
      ganadas: previa.ganadas + (resultado === 1 ? 1 : 0),
      nivel: Math.max(-TOPE_NIVEL, Math.min(TOPE_NIVEL, previa.nivel + paso)),
      indice: previa.indice + (resultado === 1 ? 1 : 0),
    },
  };
}

export class Bots {
  constructor({ motor, abrir, azar = Math.random }) {
    this.motor = motor;
    this.abrir = abrir;
    this.azar = azar;
    this.revisadas = new Map();
  }

  revisar(fen) {
    if (!this.revisadas.has(fen)) {
      const promesa = this.motor.analizar(fen, REVISION);
      this.revisadas.set(fen, promesa);
      promesa.catch(() => this.revisadas.delete(fen));
      if (this.revisadas.size > RECORDADAS) this.revisadas.delete(this.revisadas.keys().next().value);
    }
    return this.revisadas.get(fen);
  }

  async aconsejar(fen) {
    const [mejor] = await this.revisar(fen);
    return sugerir(fen, mejor.pv[0]);
  }

  async juzgar(fen, uci, numero) {
    const tablero = new Chess(fen);
    const jugada = moverUci(tablero, uci);
    if (tablero.isCheckmate()) return { clase: 'mejor', perdida: 0, aviso: null };
    const [antes, despues] = await Promise.all([this.revisar(fen), tablero.isGameOver() ? TABLAS : this.revisar(jugada.after)]);
    const probAntes = probabilidad(antes[0]);
    const esMejor = antes[0].pv[0] === uci;
    const probDespues = esMejor ? probAntes : 100 - probabilidad(despues[0]);
    const perdida = Math.max(0, probAntes - probDespues);
    const clase = clasificar({ perdida, esMejor, probDespues });
    if (perdida < AVISO) return { clase, perdida, aviso: null };
    const { guion, castigo, ideal, tema } = explicarError({ antes: fen, uci, color: jugada.color, mejor: antes[0], respuesta: despues[0], numero, probAntes, probDespues });
    return { clase, perdida, aviso: { tema, texto: tablero.isGameOver() ? 'That ends the game in a draw. You were ahead.' : guion[1].texto, respuesta: castigo[1] ?? null, mejor: ideal[0] } };
  }

  deLibro(bot, fen, numero, analisis) {
    const forzada = bot.forzadas?.[numero];
    if (forzada && esLegal(fen, forzada)) return forzada;
    if (numero >= HONDO_LIBRO) return null;
    if (bot.libro === 'propio') {
      const opciones = Object.entries(repertorioPropio(analisis)[claveDe(fen)] ?? {}).filter(([uci]) => esLegal(fen, uci));
      const total = opciones.reduce((cuenta, [, veces]) => cuenta + veces, 0);
      if (total >= MINIMO_PROPIO) return sortear(opciones, opciones.map(([, veces]) => veces), this.azar)[0];
    }
    const jugadas = this.abrir().jugadas(fen, bandaDe(bot.nivel ?? bot.rating)).filter(({ uci }) => esLegal(fen, uci));
    const total = jugadas.reduce((cuenta, { partidas }) => cuenta + partidas, 0);
    if (total < MINIMO_LIBRO) return null;
    return sortear(jugadas, jugadas.map(({ partidas }) => partidas), this.azar).uci;
  }

  async mover(bot, { fen, previas, numero, regalo = false, analisis }) {
    const tablero = new Chess(fen);
    const libro = this.deLibro(bot, fen, numero, analisis);
    if (libro) return this.contestar(tablero, libro, true);
    const lineas = await this.motor.analizar(fen, { ...VISTAZO, lineas: tablero.moves().length });
    if (bot.castiga && regalo) return this.contestar(tablero, lineas[0].pv[0], false);
    const elegida = elegirHumana(describir(fen, lineas, previas), { rating: bot.nivel ?? bot.rating, estilo: bot.estilo, azar: this.azar });
    return this.contestar(tablero, elegida.uci, false);
  }

  contestar(tablero, uci, deLibro) {
    const jugada = moverUci(tablero, uci);
    if (!tablero.isGameOver()) this.revisar(jugada.after).catch(() => {});
    return { uci: jugada.lan, san: jugada.san, fen: jugada.after, deLibro };
  }
}

export function finDe(fen, repetida = false) {
  const tablero = new Chess(fen);
  if (tablero.isCheckmate()) return tablero.turn() === 'w' ? 'b' : 'w';
  return repetida || tablero.isStalemate() || tablero.isInsufficientMaterial() || tablero.isDrawByFiftyMoves() ? 'tablas' : null;
}

export function partidaDeBot({ bot, usuario, rating, color, resultado, movimientos, fecha, libro }) {
  const tablero = new Chess(bot.inicio);
  let apertura = null;
  const jugadas = [];
  for (const [n, uci] of movimientos.entries()) {
    const jugada = moverUci(tablero, uci);
    if (!jugada) return null;
    apertura = libro.nombre(jugada.after) ?? apertura;
    jugadas.push({ n, color: jugada.color, san: jugada.san, uci: jugada.lan, antes: jugada.before, despues: jugada.after, captura: jugada.captured ?? null, reloj: null, gastado: null });
  }
  const id = huellaDe([usuario, bot.id, fecha, ...movimientos].join('|'));
  return { id, bot: bot.id, url: null, fecha, color, usuario, rival: bot.nombre, rating, ratingRival: bot.rating, resultado, ritmo: null, base: null, apertura, precisionExterna: null, jugadas };
}
