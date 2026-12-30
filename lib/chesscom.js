const BASE = 'https://api.chess.com/pub/player';
const CLIENTE = 'mychess-entrenador/0.1 (personal use)';
const ESPERA_MS = 20_000;

export class ErrorChesscom extends Error {}

export const usuarioValido = (usuario) => /^[a-z0-9_-]{2,30}$/i.test(usuario ?? '');

async function pedir(ruta, buscar) {
  let respuesta;
  try {
    respuesta = await buscar(`${BASE}/${ruta}`, {
      headers: { 'User-Agent': CLIENTE, Accept: 'application/json' },
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch {
    throw new ErrorChesscom('Can\'t reach Chess.com. Check your connection and try again.');
  }
  if (respuesta.status === 404) throw new ErrorChesscom('Chess.com couldn\'t find that username.');
  if (respuesta.status === 429) throw new ErrorChesscom('Chess.com asked us to slow down. Wait a minute.');
  if (!respuesta.ok) {
    throw new ErrorChesscom(`Chess.com answered with error ${respuesta.status}. You can also import a PGN file.`);
  }
  return respuesta.json();
}

export async function descargarPartidas(usuario, limite, buscar = fetch) {
  const jugador = encodeURIComponent(usuario.toLowerCase());
  const { archives: meses = [] } = await pedir(`${jugador}/games/archives`, buscar);
  const partidas = [];
  for (const mes of meses.toReversed()) {
    const [anio, numero] = mes.split('/').slice(-2);
    if (!/^\d{4}$/.test(anio) || !/^\d{2}$/.test(numero)) continue;
    const { games = [] } = await pedir(`${jugador}/games/${anio}/${numero}`, buscar);
    partidas.push(...games.filter((partida) => partida.rules === 'chess' && partida.pgn).toReversed());
    if (partidas.length >= limite) break;
  }
  return partidas.slice(0, limite);
}
