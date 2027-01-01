import { Chess } from 'chess.js';
import { descargarAcertijo } from './chesscom.js';
import { ErrorSitio } from './descarga.js';

const INTENTOS = 3;
const RECORDADOS = 5;
const REVISAR_MS = 3_600_000;

function jugadasDe(pgn) {
  let texto = pgn.replace(/^\s*\[[^\n]*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let previo;
  do {
    previo = texto;
    texto = texto.replace(/\([^()]*\)/g, ' ');
  } while (texto !== previo);
  return texto
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/1-0|0-1|1\/2-1\/2|\*|\$\d+|\d+\s*\.+|\.{2,}|…|[!?]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function resolver(fen, pgn) {
  try {
    const partida = new Chess(fen);
    const color = partida.turn();
    const pasos = jugadasDe(pgn).map((jugada) => {
      const { lan, san, after, from, to } = partida.move(jugada);
      if (from === to) throw new Error('null move');
      return { uci: lan, san, fen: after };
    });
    if (pasos.length % 2 === 0) pasos.pop();
    return pasos.length ? { color, pasos } : null;
  } catch {
    return null;
  }
}

const CASAS = new Set(['chess.com', 'www.chess.com']);

function direccion(url) {
  const { protocol, hostname } = URL.parse(url ?? '') ?? {};
  return protocol === 'https:' && CASAS.has(hostname) ? url : null;
}

export function convertir(crudo) {
  const { title, url, publish_time: publicado, fen, pgn } = crudo ?? {};
  if (typeof fen !== 'string' || typeof pgn !== 'string') return null;
  const solucion = resolver(fen, pgn);
  if (!solucion) return null;
  return {
    titulo: (typeof title === 'string' && title.trim()) || 'Chess puzzle',
    url: direccion(url),
    fecha: Number.isFinite(publicado) ? publicado * 1000 : null,
    fen,
    ...solucion,
  };
}

async function descargar(azar, buscar) {
  try {
    return convertir(await descargarAcertijo(azar, buscar));
  } catch (fallo) {
    if (fallo instanceof ErrorSitio && fallo.pasajero) throw fallo;
    throw new ErrorSitio('Chess.com couldn\'t send a puzzle. Try again later.');
  }
}

const diaUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export class Acertijos {
  constructor({ buscar = fetch, reloj = Date.now }) {
    this.buscar = buscar;
    this.reloj = reloj;
    this.diario = null;
    this.servidos = [];
  }

  async traer(azar) {
    return azar ? this.alAzar() : this.delDia();
  }

  vigente() {
    if (!this.diario) return false;
    const { acertijo, pedido } = this.diario;
    const ahora = this.reloj();
    if (diaUtc(pedido) !== diaUtc(ahora)) return false;
    const deHoy = acertijo.fecha !== null && diaUtc(acertijo.fecha) === diaUtc(ahora);
    return deHoy || ahora - pedido < REVISAR_MS;
  }

  async delDia() {
    if (this.vigente()) return this.diario.acertijo;
    try {
      const acertijo = await descargar(false, this.buscar);
      if (!acertijo) throw new ErrorSitio('Today\'s puzzle from Chess.com can\'t be played here. Try another one.');
      this.diario = { acertijo, pedido: this.reloj() };
    } catch (fallo) {
      if (!this.diario || diaUtc(this.diario.pedido) !== diaUtc(this.reloj())) throw fallo;
    }
    return this.diario.acertijo;
  }

  async alAzar() {
    for (let intento = 0; intento < INTENTOS; intento += 1) {
      const acertijo = await descargar(true, this.buscar);
      if (acertijo && !this.servidos.includes(acertijo.fen) && acertijo.fen !== this.diario?.acertijo.fen) {
        this.servidos = [...this.servidos, acertijo.fen].slice(-RECORDADOS);
        return acertijo;
      }
    }
    throw new ErrorSitio('No new puzzle from Chess.com yet. Try again later.');
  }
}
