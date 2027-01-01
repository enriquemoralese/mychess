import { abrirSitio } from './descarga.js';

const FOTO_MAXIMA = 1_000_000;
const FOTOS = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

const { enFila, traer, pedir } = abrirSitio({ sitio: 'Chess.com', base: 'https://api.chess.com/pub', espera: 20_000 });

const jugador = (usuario) => `player/${encodeURIComponent(usuario.toLowerCase())}`;

export async function descargarMeses(usuario, buscar = fetch) {
  const { archives = [] } = await pedir(`${jugador(usuario)}/games/archives`, buscar);
  return archives.map((mes) => mes.split('/').slice(-2).join('/')).filter((mes) => /^\d{4}\/\d{2}$/.test(mes));
}

export async function descargarMes(usuario, mes, buscar = fetch) {
  const { games = [] } = await pedir(`${jugador(usuario)}/games/${mes}`, buscar);
  return games.filter((partida) => partida.rules === 'chess' && partida.pgn);
}

export const abrirMeses = (usuario, _, buscar = fetch) => (mes) => descargarMes(usuario, mes, buscar);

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
    const respuesta = await traer(direccion, buscar, { redirect: 'error' }).catch(() => null);
    const tipo = respuesta?.headers.get('content-type')?.split(';')[0];
    if (!respuesta?.ok || !FOTOS.has(tipo)) return null;
    const datos = Buffer.from(await respuesta.arrayBuffer());
    return datos.length > FOTO_MAXIMA ? null : { tipo, base64: datos.toString('base64') };
  });
}
