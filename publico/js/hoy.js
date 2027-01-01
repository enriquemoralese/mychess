import { api, avisar, enlace, h, pausa } from './dom.js';
import { montarMejorRating } from './cuenta.js';
import { bandaDia } from './dias.js';
import { destino, motivo, saludo } from './frases.js';
import { barra } from './graficas.js';
import { EN_CURSO, trabajando, vigilarPartidas } from './novedades.js';
import { entrenador } from './peon.js';
import { Tablero } from './tablero.js';

const PRIMERAS = 8;
const RECIEN_MS = 10_000;

async function animarEjemplo(tablero, pie, { antes, castigo, ideal, guion, rival }) {
  const jugadas = guion.filter(({ linea }) => linea === 'castigo');
  tablero.despacio(true);
  while (tablero.nodo.isConnected) {
    tablero.limpiar();
    tablero.poner(antes);
    pie.textContent = `Your game against ${rival}.`;
    await pausa(2600);
    for (const { paso, texto } of jugadas) {
      if (!tablero.nodo.isConnected) return;
      tablero.poner(castigo[paso].fen, castigo[paso].uci);
      pie.textContent = texto;
      await pausa(3000);
    }
    tablero.poner(antes);
    tablero.fantasma(ideal[0].uci);
    pie.textContent = guion.at(-1).texto;
    await pausa(6600);
  }
}

function camino(rating) {
  if (!rating) return null;
  const meta = destino(rating);
  return h('div', { class: 'camino', role: 'img', 'aria-label': `You are ${rating}. Next stop: ${meta}.` },
    h('div', {}, h('span', {}, 'You'), h('strong', {}, String(rating))),
    h('div', { class: 'via' }, h('i', { style: `width:${rating - meta + 100}%` })),
    h('div', {}, h('span', {}, 'Next stop'), h('strong', {}, String(meta))));
}

function tareas({ etapa, racha, total, meta }) {
  const practicada = etapa !== 'practica';
  const puntos = h('span', { class: 'racha', role: 'img', 'aria-label': `${racha} of ${total}` }, Array.from({ length: total }, (_, i) => h('i', { class: i < racha ? 'lleno' : '' })));
  return h('ol', { class: 'tareas' },
    h('li', { class: practicada ? 'hecha' : 'activa' }, h('p', {}, 'Practice positions from your own games')),
    h('li', { class: etapa === 'lograda' ? 'hecha' : practicada ? 'activa' : '' }, h('p', {}, `Play ${total} games in a row ${meta}`), practicada && puntos));
}

function acciones(usuario, mision, { revisar, repintar }) {
  const { etapa, tema } = mision;
  if (etapa === 'practica') return [enlace(`/mission/${usuario}/${tema}`, { class: 'principal' }, mision.faltan < mision.practica ? `Continue, ${mision.faltan} left` : 'Start')];
  if (etapa === 'corregir') return [enlace(`/mission/${usuario}`, { class: 'principal' }, 'Fix it')];
  if (etapa === 'juego') {
    return [h('a', { class: 'principal', href: 'https://www.chess.com/play/online', target: '_blank', rel: 'noreferrer' }, 'Play on Chess.com'),
      h('button', { type: 'button', class: 'secundario', onclick: revisar }, 'Check my games')];
  }
  const siguiente = h('button', { type: 'button', class: 'principal', onclick: async () => {
    siguiente.disabled = true;
    try {
      await api(`mision/${usuario}`, { accion: 'siguiente' });
      await repintar();
    } catch (fallo) {
      avisar(fallo.message);
      siguiente.disabled = false;
    }
  } }, 'Next mission');
  return [siguiente];
}

async function pintarHoy(usuario, { rating, ritmo, mision }, controles) {
  const mejor = h('div', { class: 'hueco' });
  montarMejorRating(mejor, usuario, ritmo, rating);
  if (!mision) {
    return h('section', { class: 'final' }, entrenador('Clean games. I found nothing serious to fix.', 'contento').nodo,
      h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'principal', onclick: controles.revisar }, 'Check my games')));
  }
  const contento = mision.etapa === 'lograda' || (mision.etapa === 'juego' && mision.racha > 0);
  const texto = h('div', { class: 'hoy-texto' }, h('div', {}, camino(rating), mejor),
    h('div', { class: 'meta-de-hoy' }, h('h1', {}, mision.titulo), mision.dato && mision.etapa === 'practica' && h('p', { class: 'entradilla' }, motivo(mision))),
    entrenador(saludo(mision), contento ? 'contento' : 'atento').nodo,
    tareas(mision),
    h('div', { class: 'acciones' }, acciones(usuario, mision, controles)));
  if (!mision.ejemplo) return h('section', { class: 'hoy' }, texto);
  const partida = await api(`partida/${usuario}/${mision.ejemplo.split('-')[0]}`);
  const error = partida.errores.find(({ id }) => id === mision.ejemplo);
  const tablero = new Tablero({ orientacion: error.color, etiqueta: 'A position from your own game' });
  const pie = h('p', { class: 'pie-tablero' });
  tablero.poner(error.antes);
  pausa(100).then(() => animarEjemplo(tablero, pie, error));
  return h('section', { class: 'hoy' }, texto, h('div', { class: 'hoy-tablero' }, tablero.nodo, pie));
}

async function montarConsejo(hueco, usuario) {
  const datos = await api(`aperturas/${usuario}`).catch(() => null);
  const lado = datos?.lados.find(({ avance }) => avance.sabidas < avance.total);
  if (!lado) return;
  const { elegida, avance, titulo } = lado;
  hueco.replaceChildren(h('section', { class: 'consejo-apertura' },
    h('div', {}, h('p', { class: 'tenue' }, `Your opening. ${titulo}.`), h('h2', {}, elegida.apodo), h('p', {}, avance.sabidas ? `${avance.sabidas} of ${avance.total} lines learned.` : 'Picked from your games and your level.')),
    enlace(`/openings/${usuario}`, { class: 'secundario' }, 'See why')));
}

const espera = (frase, estado) => h('section', { class: 'final' }, entrenador(frase, 'pensando').nodo,
  h('div', { class: 'avance' }, barra(estado.avance / 100, 'viva'), h('span', { class: 'tenue' }, estado.total ? `${estado.hechas} of ${estado.total} games` : 'Downloading')));

export async function verHoy(vista, { partes: [usuario], ir, alSalir }) {
  let mostrada = false;
  let revisar = null;

  const pintar = async () => {
    const panel = await api(`panel/${usuario}`);
    if (!panel.partidas.length) return false;
    mostrada = true;
    const hoy = await pintarHoy(usuario, panel, { revisar: () => (revisar ? revisar() : avisar(EN_CURSO)), repintar: pintar });
    const repaso = ['practica', 'corregir'].includes(panel.mision?.etapa) ? 0 : panel.repaso.pendientes;
    const apertura = h('div', { class: 'hueco' });
    vista.replaceChildren(h('div', { class: 'con-dia' }, hoy, bandaDia(usuario, panel.dia, { repaso, conRitmo: true }), apertura));
    montarConsejo(apertura, usuario);
    return true;
  };

  while (vista.isConnected) {
    const estado = await api(`estado/${usuario}`);
    if (!trabajando(estado) || estado.soloNuevas) {
      if (await pintar()) {
        if (estado.etapa === 'error' && !estado.soloNuevas && Date.now() - estado.terminado < RECIEN_MS) avisar(estado.error);
        break;
      }
      vista.replaceChildren(vacio(usuario, estado, ir));
      return;
    }
    if (!mostrada && !(estado.hechas >= PRIMERAS && (await pintar()))) vista.replaceChildren(espera(estado.etapa === 'descargando' ? 'Give me a moment. I am getting your games.' : 'I am reading your games, one move at a time.', estado));
    await pausa(1500);
  }
  if (vista.isConnected) revisar = vigilarPartidas(usuario, { alSalir, alLlegar: pintar });
}

const vacio = (usuario, { error }, ir) => h('section', { class: 'final' }, entrenador(error ?? `I have not read any games by ${usuario} yet.`).nodo,
  h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'principal', onclick: () => ir('/') }, 'Choose a username')));
