import { Chess } from 'chess.js';
import { ErrorChesscom, descargarEstadisticas, descargarMes, descargarMeses, descargarPerfil } from './chesscom.js';
import { resumirPartida } from './historial.js';
import { familiaApertura } from './panel.js';
import { RITMOS } from './partida.js';

const MAXIMO_PARTIDAS = 100;
const MESES_CON_PARTIDAS = 3;
const MESES_PEDIDOS = 6;
const MUESTRA_SUFICIENTE = 30;
const VIGENCIA_MS = 600_000;
const TOPE_CACHE = 50;
const LISTA = 6;
const MINIMO_MUESTRA = 8;
const MINIMO_COSTUMBRE = 0.7;
const MINIMO_DERROTAS = 10;
const MINIMO_RESPUESTAS = 3;
const FORMAS = ['checkmated', 'resigned', 'timeout', 'abandoned'];

export const jugadaEnPalabras = (san) => `${san.startsWith('N') ? 'Knight' : 'Pawn'} to ${san.match(/[a-h][1-8]/)?.[0] ?? san}`;

function marcador(partidas) {
  const contar = (valor) => partidas.filter(({ resultado }) => resultado === valor).length;
  return { partidas: partidas.length, ganadas: contar(1), tablas: contar(0.5), perdidas: contar(0) };
}

const porVeces = (lista, clave) => [...Map.groupBy(lista, clave)]
  .filter(([valor]) => valor)
  .toSorted((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])));

const contarJugadas = (lista, clave) => porVeces(lista, clave).slice(0, 3).map(([jugada, grupo]) => ({ jugada, nombre: jugadaEnPalabras(jugada), veces: grupo.length }));

const aperturas = (lista) => porVeces(lista.filter(({ apertura }) => apertura !== 'Unclassified'), ({ apertura }) => familiaApertura(apertura))
  .slice(0, 3)
  .map(([nombre, grupo]) => ({ nombre, ...marcador(grupo) }));

function repertorio(partidas) {
  const normales = partidas.filter(({ armada }) => !armada);
  const blancas = normales.filter(({ color, primera }) => color === 'w' && primera);
  const negras = normales.filter(({ color, primera }) => color === 'b' && primera);
  return {
    blancas: { partidas: blancas.length, primeras: contarJugadas(blancas, ({ primera }) => primera), aperturas: aperturas(blancas) },
    negras: {
      partidas: negras.length,
      contra: porVeces(negras, ({ primera }) => primera).filter(([, grupo]) => grupo.length >= MINIMO_RESPUESTAS).slice(0, 2).map(([jugada, grupo]) => {
        const contestadas = grupo.filter(({ respuesta }) => respuesta);
        return { jugada, nombre: jugadaEnPalabras(jugada), partidas: contestadas.length, respuestas: contarJugadas(contestadas, ({ respuesta }) => respuesta) };
      }),
      aperturas: aperturas(negras),
    },
  };
}

function derrotas(partidas) {
  const perdidas = partidas.filter(({ resultado }) => resultado === 0);
  return {
    total: perdidas.length,
    formas: FORMAS.map((final) => ({ final, veces: perdidas.filter((partida) => partida.final === final).length }))
      .filter(({ veces }) => veces > 0)
      .toSorted((a, b) => b.veces - a.veces),
  };
}

function tableroCon(jugadas, orientacion, texto) {
  const tablero = new Chess();
  try {
    const hechas = jugadas.map((san) => tablero.move(san));
    return { fen: tablero.fen(), uci: hechas.at(-1).lan, orientacion, texto };
  } catch {
    return null;
  }
}

function costumbres({ blancas, negras }) {
  const [primera] = blancas.primeras;
  const conBlancas = primera && {
    veces: primera.veces,
    total: blancas.partidas,
    consejo: `Expect ${primera.jugada} when they're White: ${primera.veces} of ${blancas.partidas} games.`,
    tablero: tableroCon([primera.jugada], 'b', `When they're White: ${primera.nombre.toLowerCase()}.`),
  };
  const conNegras = negras.contra.filter(({ respuestas }) => respuestas.length).map(({ jugada, nombre, partidas, respuestas: [respuesta] }) => ({
    veces: respuesta.veces,
    total: partidas,
    consejo: `If you start ${jugada}, expect ${respuesta.jugada}: ${respuesta.veces} of ${partidas} games.`,
    tablero: tableroCon([jugada, respuesta.jugada], 'w', `You play ${nombre.toLowerCase()}. They answer ${respuesta.nombre.toLowerCase()}.`),
  }));
  return [conBlancas, ...conNegras].filter(Boolean);
}

export function aconsejar(total, juego, perdidas) {
  const posibles = costumbres(juego);
  const habito = posibles
    .filter(({ veces, total: de }) => de >= MINIMO_MUESTRA && veces / de >= MINIMO_COSTUMBRE)
    .toSorted((a, b) => b.veces / b.total - a.veces / a.total || b.total - a.total)[0];
  const mayor = posibles.toSorted((a, b) => b.total - a.total)[0];
  const respaldo = mayor?.tablero ? { ...mayor.tablero, texto: `${mayor.tablero.texto} ${mayor.veces} of ${mayor.total} games.` } : null;
  if (habito) return { consejo: habito.consejo, tablero: habito.tablero };
  if (!total) return { consejo: 'No recent games to study. Just play your own.', tablero: null };
  if (total < MINIMO_MUESTRA) return { consejo: `Only ${total} recent ${total === 1 ? 'game' : 'games'}. Too few to guess.`, tablero: respaldo };
  const veces = (buscado) => perdidas.formas.find(({ final }) => final === buscado)?.veces ?? 0;
  if (perdidas.total >= MINIMO_DERROTAS && veces('timeout') / perdidas.total >= 0.4) {
    return { consejo: `Watch the clock: ${veces('timeout')} of their ${perdidas.total} losses were on time.`, tablero: respaldo };
  }
  if (perdidas.total >= MINIMO_DERROTAS && veces('checkmated') / perdidas.total >= 0.5) {
    return { consejo: `Look for mate: ${veces('checkmated')} of their ${perdidas.total} losses ended that way.`, tablero: respaldo };
  }
  if (mayor && mayor.total < MINIMO_MUESTRA) {
    return { consejo: 'Too few games to call anything a habit.', tablero: respaldo };
  }
  return { consejo: 'No clear habit here. Just play your own game.', tablero: respaldo };
}

function enfrentamientos(partidas, rival) {
  const juntas = partidas.filter((partida) => partida.rival.toLowerCase() === rival).toSorted((a, b) => b.fecha - a.fecha);
  return {
    ...marcador(juntas),
    ultimas: juntas.slice(0, 3).map(({ url, fecha, color, resultado, apertura }) => ({ url, fecha, color, resultado, apertura })),
  };
}

function ficha(rival, perfil, estadisticas) {
  const apodo = perfil.url?.split('/').at(-1);
  return {
    usuario: apodo?.toLowerCase() === rival ? apodo : rival,
    titulo: perfil.title ?? null,
    nombre: perfil.name ?? null,
    ritmos: Object.entries(RITMOS)
      .map(([clase, ritmo]) => ({ ritmo, rating: estadisticas[`chess_${clase}`]?.last?.rating }))
      .filter(({ rating }) => rating),
  };
}

const resumirDelRival = (registro, rival) => {
  const partida = resumirPartida(registro, rival);
  if (!partida) return null;
  return {
    ...partida,
    armada: registro.pgn.includes('[SetUp "1"]'),
    respuesta: /\n1\. \S+(?: \{[^}]*\})? 1\.\.\. ([^\s{]+)/.exec(registro.pgn)?.[1] ?? null,
  };
};

export class Rivales {
  constructor({ buscar = fetch, reloj = Date.now }) {
    this.buscar = buscar;
    this.reloj = reloj;
    this.cache = new Map();
  }

  frecuentes(partidas) {
    const lista = [...Map.groupBy(partidas, ({ rival }) => rival.toLowerCase()).values()].map((juntas) => {
      const ultima = juntas.reduce((a, b) => (b.fecha > a.fecha ? b : a));
      return { rival: ultima.rival, fecha: ultima.fecha, ...marcador(juntas) };
    });
    return {
      total: partidas.length,
      repetidos: lista.filter(({ partidas: veces }) => veces > 1).toSorted((a, b) => b.partidas - a.partidas || b.fecha - a.fecha).slice(0, LISTA),
      recientes: lista.toSorted((a, b) => b.fecha - a.fecha).slice(0, LISTA),
    };
  }

  async reporte(rival, partidas, usuario) {
    const clave = rival.toLowerCase();
    if (clave === usuario?.toLowerCase()) throw new ErrorChesscom('That\'s you! Type your opponent\'s username.');
    const { perfil, recientes } = await this.estudiar(clave);
    const juego = repertorio(recientes);
    const perdidas = derrotas(recientes);
    return {
      rival: perfil,
      muestra: { partidas: recientes.length, ritmos: porVeces(recientes, ({ ritmo }) => ritmo).map(([ritmo, { length }]) => ({ ritmo, partidas: length })), desde: recientes.at(-1)?.fecha ?? null, hasta: recientes[0]?.fecha ?? null },
      contigo: enfrentamientos(partidas, clave),
      ...juego,
      derrotas: perdidas,
      ...aconsejar(recientes.length, juego, perdidas),
    };
  }

  estudiar(rival) {
    const ahora = this.reloj();
    for (const [clave, { vence }] of this.cache) if (vence <= ahora) this.cache.delete(clave);
    const guardado = this.cache.get(rival);
    if (guardado) return guardado.promesa;
    const entrada = { vence: ahora + VIGENCIA_MS };
    this.cache.set(rival, entrada);
    if (this.cache.size > TOPE_CACHE) this.cache.delete(this.cache.keys().next().value);
    entrada.promesa = this.descargar(rival).catch((error) => {
      if (this.cache.get(rival) === entrada) this.cache.delete(rival);
      if (error instanceof ErrorChesscom) throw error;
      console.error(error);
      throw new ErrorChesscom('I couldn\'t read what Chess.com sent. Try again.');
    });
    return entrada.promesa;
  }

  async descargar(rival) {
    const perfil = await descargarPerfil(rival, this.buscar);
    const estadisticas = await descargarEstadisticas(rival, this.buscar);
    const recientes = [];
    let conPartidas = 0;
    for (const mes of (await descargarMeses(rival, this.buscar)).toReversed().slice(0, MESES_PEDIDOS)) {
      const delMes = (await descargarMes(rival, mes, this.buscar)).map((registro) => resumirDelRival(registro, rival)).filter(Boolean);
      if (!delMes.length) continue;
      recientes.push(...delMes.toSorted((a, b) => b.fecha - a.fecha));
      conPartidas += 1;
      if (recientes.length >= MAXIMO_PARTIDAS || (conPartidas >= MESES_CON_PARTIDAS && recientes.length >= MUESTRA_SUFICIENTE)) break;
    }
    return { perfil: ficha(rival, perfil, estadisticas), recientes: recientes.slice(0, MAXIMO_PARTIDAS) };
  }
}
