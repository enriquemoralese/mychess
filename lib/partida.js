import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';

export const RITMOS = { bullet: 'bala', blitz: 'blitz', rapid: 'rápida', classical: 'clásica', daily: 'diaria' };
const MINIMO_JUGADAS = 10;

export const huellaDe = (texto) => createHash('sha256').update(texto).digest('hex').slice(0, 16);

export function segundosDe(reloj) {
  return reloj.split(':').reduce((total, parte) => total * 60 + Number(parte), 0);
}

export function leerControl(control) {
  const partes = String(control ?? '').match(/^(\d+)(?:\+(\d+))?$/);
  return partes ? { base: Number(partes[1]), incremento: Number(partes[2] ?? 0) } : null;
}

export function ritmoPorControl(control) {
  if (!control) return 'diaria';
  const estimado = control.base + control.incremento * 40;
  if (estimado < 180) return 'bala';
  return estimado < 600 ? 'blitz' : 'rápida';
}

export function nombreApertura(encabezados, url) {
  const direccion = url ?? encabezados.ECOUrl;
  if (direccion) {
    return direccion
      .split('/openings/')
      .at(-1)
      .replace(/-?\d+\..*$/, '')
      .replaceAll('-', ' ')
      .trim();
  }
  return [encabezados.Opening, encabezados.ECO].find((nombre) => nombre && nombre !== '?') ?? 'Unclassified';
}

function resultadoPara(color, encabezados) {
  if (encabezados.Result === '1/2-1/2') return 0.5;
  return (encabezados.Result === '1-0') === (color === 'w') ? 1 : 0;
}

export function leerPartida(registro, usuario) {
  const tablero = new Chess();
  tablero.loadPgn(registro.pgn);
  const encabezados = tablero.getHeaders();
  const buscado = usuario.toLowerCase();
  const blancas = encabezados.White ?? '';
  const negras = encabezados.Black ?? '';
  if (blancas.toLowerCase() !== buscado && negras.toLowerCase() !== buscado) return null;
  if (!['1-0', '0-1', '1/2-1/2'].includes(encabezados.Result)) return null;
  if (!/^(standard|chess)$/i.test(encabezados.Variant ?? 'Standard')) return null;
  const historia = tablero.history({ verbose: true });
  if (historia.length < MINIMO_JUGADAS) return null;

  const color = blancas.toLowerCase() === buscado ? 'w' : 'b';
  const propio = color === 'w' ? 'White' : 'Black';
  const rival = color === 'w' ? 'Black' : 'White';
  const control = leerControl(registro.time_control ?? encabezados.TimeControl);
  const comentarios = new Map(tablero.getComments().map(({ fen, comment }) => [fen, comment]));
  const relojes = { w: control?.base ?? null, b: control?.base ?? null };

  const jugadas = historia.map((jugada, i) => {
    const marca = control && comentarios.get(jugada.after)?.match(/%clk ([\d:.]+)/)?.[1];
    const despues = marca ? segundosDe(marca) : null;
    const antes = relojes[jugada.color];
    const gastado = despues === null || antes === null ? null : antes + control.incremento - despues;
    relojes[jugada.color] = despues;
    return {
      n: i,
      color: jugada.color,
      san: jugada.san,
      uci: jugada.lan,
      antes: jugada.before,
      despues: jugada.after,
      captura: jugada.captured ?? null,
      reloj: antes,
      gastado: gastado === null ? null : Math.max(0, Math.round(gastado * 10) / 10),
    };
  });

  return {
    id: identidad(encabezados, historia),
    url: registro.url ?? null,
    fecha: registro.end_time ? registro.end_time * 1000 : fechaDe(encabezados),
    color,
    usuario: encabezados[propio],
    rival: encabezados[rival],
    rating: Number(encabezados[`${propio}Elo`]) || null,
    ratingRival: Number(encabezados[`${rival}Elo`]) || null,
    resultado: resultadoPara(color, encabezados),
    ritmo: RITMOS[registro.time_class] ?? ritmoPorControl(control),
    base: control?.base ?? null,
    apertura: nombreApertura(encabezados, registro.eco),
    precisionExterna: registro.accuracies?.[color === 'w' ? 'white' : 'black'] ?? null,
    jugadas,
  };
}

function identidad({ White, Black, UTCDate, Date: dia, Result }, historia) {
  const jugadas = historia.map(({ lan }) => lan).join(' ');
  return huellaDe([White, Black, UTCDate ?? dia, Result, jugadas].join('|').toLowerCase());
}

function fechaDe(encabezados) {
  const texto = (encabezados.UTCDate ?? encabezados.Date ?? '').replaceAll('.', '-');
  const fecha = Date.parse(`${texto}T${encabezados.UTCTime ?? '12:00:00'}Z`);
  return Number.isNaN(fecha) ? 0 : fecha;
}

export const separarPgn = (texto) =>
  texto
    .replaceAll('\r\n', '\n')
    .split(/\n(?=\[Event )/)
    .map((pgn) => pgn.trim())
    .filter((pgn) => pgn.startsWith('['))
    .map((pgn) => ({ pgn }));

