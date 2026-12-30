const BASE = 'https://api.chess.com/pub';
const CLIENTE = 'mychess-entrenador/0.1 (personal use)';
const ESPERA_MS = 20_000;
const FOTO_MAXIMA = 1_000_000;
const FOTOS = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

export class ErrorChesscom extends Error {
  constructor(mensaje, estado = null) {
    super(mensaje);
    this.estado = estado;
  }

  get pasajero() {
    return this.estado === 0 || this.estado === 429;
  }
}

export const usuarioValido = (usuario) => /^[a-z0-9_-]{2,30}$/i.test(usuario ?? '');

let fila = Promise.resolve();

function enFila(accion) {
  const turno = fila.then(accion);
  fila = turno.catch(() => {});
  return turno;
}

const pedir = (ruta, buscar) => enFila(() => consultar(ruta, buscar));

async function consultar(ruta, buscar) {
  let respuesta;
  try {
    respuesta = await buscar(`${BASE}/${ruta}`, {
      headers: { 'User-Agent': CLIENTE, Accept: 'application/json' },
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch {
    throw new ErrorChesscom('Can\'t reach Chess.com. Check your connection and try again.', 0);
  }
  if (respuesta.status === 404) throw new ErrorChesscom('Chess.com couldn\'t find that username.', 404);
  if (respuesta.status === 429) throw new ErrorChesscom('Chess.com asked us to slow down. Wait a minute.', 429);
  if (!respuesta.ok) {
    throw new ErrorChesscom(`Chess.com answered with error ${respuesta.status}. Try again.`, respuesta.status);
  }
  try {
    return await respuesta.json();
  } catch {
    throw new ErrorChesscom('I couldn\'t read what Chess.com sent. Try again.', respuesta.status);
  }
}

const jugador = (usuario) => `player/${encodeURIComponent(usuario.toLowerCase())}`;

export async function descargarMeses(usuario, buscar = fetch) {
  const { archives = [] } = await pedir(`${jugador(usuario)}/games/archives`, buscar);
  return archives.map((mes) => mes.split('/').slice(-2).join('/')).filter((mes) => /^\d{4}\/\d{2}$/.test(mes));
}

export async function descargarMes(usuario, mes, buscar = fetch) {
  const { games = [] } = await pedir(`${jugador(usuario)}/games/${mes}`, buscar);
  return games.filter((partida) => partida.rules === 'chess' && partida.pgn);
}

export async function descargarPartidas(usuario, limite, buscar = fetch) {
  const partidas = [];
  for (const mes of (await descargarMeses(usuario, buscar)).toReversed()) {
    partidas.push(...(await descargarMes(usuario, mes, buscar)).toReversed());
    if (partidas.length >= limite) break;
  }
  return partidas.slice(0, limite);
}

export const descargarPerfil = (usuario, buscar = fetch) => pedir(jugador(usuario), buscar);
export const descargarEstadisticas = (usuario, buscar = fetch) => pedir(`${jugador(usuario)}/stats`, buscar);
export const descargarAcertijo = (azar, buscar = fetch) => pedir(azar ? 'puzzle/random' : 'puzzle', buscar);

export function descargarFoto(direccion, buscar = fetch) {
  const { protocol, hostname } = new URL(direccion);
  if (protocol !== 'https:' || hostname !== 'images.chesscomfiles.com') return null;
  return enFila(async () => {
    const respuesta = await buscar(direccion, { headers: { 'User-Agent': CLIENTE }, redirect: 'error', signal: AbortSignal.timeout(ESPERA_MS) }).catch(() => null);
    const tipo = respuesta?.headers.get('content-type')?.split(';')[0];
    if (!respuesta?.ok || !FOTOS.has(tipo)) return null;
    const datos = Buffer.from(await respuesta.arrayBuffer());
    return datos.length > FOTO_MAXIMA ? null : { tipo, base64: datos.toString('base64') };
  });
}
