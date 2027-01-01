import { abrirSitio } from './descarga.js';

const ESPERA_MS = 120_000;
const PAGINA = 500;
const CLASES = { bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'daily' };
const DERROTAS = { mate: 'checkmated', resign: 'resigned', outoftime: 'timeout', timeout: 'abandoned', noStart: 'abandoned' };
const TABLAS = new Set(['draw', 'stalemate', 'outoftime', 'timeout', 'insufficientMaterialClaim']);
const PARTIDAS = new URLSearchParams({ perfType: Object.keys(CLASES).join(','), pgnInJson: 'true', clocks: 'true', opening: 'true', lastFen: 'true' });

const leerRenglones = async (respuesta) => (await respuesta.text()).split('\n').filter((renglon) => renglon.trim()).map((renglon) => JSON.parse(renglon));
const perfiles = abrirSitio({ sitio: 'Lichess', base: 'https://lichess.org/api', espera: ESPERA_MS });
const juegos = abrirSitio({ sitio: 'Lichess', base: 'https://lichess.org/api', espera: ESPERA_MS, formato: 'application/x-ndjson', leer: leerRenglones });
const nombreEn = (usuario) => encodeURIComponent(usuario.toLowerCase());

const pedirPerfil = (usuario, buscar) => juegos.enFila(() => perfiles.pedir(`user/${nombreEn(usuario)}`, buscar));
const pedirJuegos = (usuario, filtros, buscar) => juegos.pedir(`games/user/${nombreEn(usuario)}?${PARTIDAS}&${new URLSearchParams(filtros)}`, buscar);

export function comoRegistro({ id, rated, variant, speed, lastMoveAt, status, winner, players, moves = '', lastFen, opening, pgn }) {
  if (variant !== 'standard' || !CLASES[speed] || !pgn || players.white.aiLevel || players.black.aiLevel) return null;
  if (!winner && !TABLAS.has(status)) return null;
  const lado = (color) => ({
    username: players[color].user?.name ?? 'Anonymous',
    rating: players[color].rating ?? null,
    result: winner === color ? 'win' : winner ? (DERROTAS[status] ?? status) : status === 'stalemate' ? status : 'draw',
  });
  return {
    url: `https://lichess.org/${id}`, end_time: lastMoveAt / 1000, time_class: CLASES[speed], rated, pgn,
    apertura: opening?.name, medias: moves.split(' ').filter(Boolean).length, fen: lastFen ?? null, white: lado('white'), black: lado('black'),
  };
}

const registros = (lista) => lista.map(comoRegistro).filter(Boolean);

export async function descargarPartidas(usuario, limite, buscar = fetch) {
  const partidas = [];
  let hasta = {};
  while (partidas.length < limite) {
    const pagina = await pedirJuegos(usuario, { max: limite, ...hasta }, buscar);
    partidas.push(...registros(pagina));
    if (pagina.length < limite) break;
    hasta = { until: pagina.at(-1).createdAt - 1 };
  }
  return partidas.slice(0, limite);
}

export async function descargarMeses(usuario, buscar = fetch, ahora = Date.now()) {
  const { createdAt } = await pedirPerfil(usuario, buscar);
  const alta = new Date(createdAt);
  const hoy = new Date(ahora);
  const meses = (hoy.getUTCFullYear() - alta.getUTCFullYear()) * 12 + hoy.getUTCMonth() - alta.getUTCMonth() + 1;
  return Array.from({ length: Math.max(0, meses) }, (_, i) => new Date(Date.UTC(alta.getUTCFullYear(), alta.getUTCMonth() + i)).toISOString().slice(0, 7).replace('-', '/'));
}

const inicioDe = (mes) => {
  const [anio, numero] = mes.split('/').map(Number);
  return Date.UTC(anio, numero - 1);
};
const finDe = (mes) => {
  const [anio, numero] = mes.split('/').map(Number);
  return Date.UTC(anio, numero) - 1;
};

export function abrirMeses(usuario, pendientes, buscar = fetch) {
  let bajadas = [];
  let cursor = Number.POSITIVE_INFINITY;
  let agotado = 0;
  let fallo = null;

  const seguidos = (mes) => {
    let ultimo = pendientes.indexOf(mes);
    while (pendientes[ultimo + 1] && finDe(pendientes[ultimo + 1]) + 1 === inicioDe(pendientes[ultimo])) ultimo += 1;
    return inicioDe(pendientes[ultimo]);
  };

  const pagina = async (mes) => {
    const since = seguidos(mes);
    const until = Math.min(cursor, finDe(mes));
    const lista = await pedirJuegos(usuario, { since, until, max: PAGINA }, buscar);
    bajadas.push(...lista);
    if (lista.length < PAGINA) agotado = since;
    cursor = (lista.at(-1)?.createdAt ?? since) - 1;
  };

  return async (mes) => {
    if (fallo) throw fallo;
    const desde = inicioDe(mes);
    try {
      while (cursor >= desde && !(agotado && agotado <= desde)) await pagina(mes);
    } catch (error) {
      fallo = error;
      throw error;
    }
    const delMes = bajadas.filter(({ createdAt }) => createdAt >= desde);
    bajadas = bajadas.filter(({ createdAt }) => createdAt < desde);
    return registros(delMes);
  };
}

export async function descargarPerfil(usuario, buscar = fetch) {
  const { username, title, createdAt } = await pedirPerfil(usuario, buscar);
  return { username, title, joined: createdAt / 1000 };
}

export const descargarEstadisticas = async () => ({});
