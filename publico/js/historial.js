import { api, enlace, fecha, h } from './dom.js';
import { signo } from './graficas.js';
import { vigilarPartidas } from './novedades.js';
import { entrenador } from './peon.js';
import { tabla } from './secciones.js';

const TANDA = 15;
const RESULTADOS = { 1: 'Won', 0.5: 'Draw', 0: 'Lost' };
const titulos = () => ['Opponent', 'Result', 'Opening', 'Accuracy', 'Mistakes', 'Date', h('span', { class: 'oculto' }, 'Analysis')];

const renglon = (usuario, partida, destacada) => h('tr', {},
  h('td', { class: 'de-rival' }, h('strong', {}, partida.rival), h('span', { class: 'tenue' }, ` ${partida.ratingRival ?? ''}${partida.bot ? ', bot' : ''}`)),
  h('td', { class: 'de-resultado' }, signo(partida.resultado), RESULTADOS[partida.resultado]),
  h('td', { class: 'de-apertura' }, partida.apertura ?? 'From a position'),
  h('td', { class: 'de-precision' }, partida.precision === null ? h('span', { class: 'tenue' }, 'Not yet') : partida.precision.toFixed(1), partida.precision !== null && h('span', { class: 'en-celular' }, ' accuracy')),
  h('td', { class: 'de-errores' }, partida.errores === null ? '' : String(partida.errores), partida.errores !== null && h('span', { class: 'en-celular' }, partida.errores === 1 ? ' mistake' : ' mistakes')),
  h('td', { class: 'de-fecha' }, fecha(partida.fecha)),
  h('td', { class: 'de-accion' }, enlace(`/game/${usuario}/${partida.id}?analyze=1`, { class: destacada ? 'principal' : 'secundario', 'aria-label': `${partida.revisada ? 'Open the report' : 'Analyze the game'} against ${partida.rival}` }, partida.revisada ? 'Open report' : 'Analyze')));

export async function verHistorial(vista, { partes: [usuario], alSalir }) {
  let cuantas = TANDA;
  const pintar = async () => {
    const { partidas } = await api(`recientes/${usuario}`);
    if (!partidas.length) {
      vista.replaceChildren(h('section', { class: 'final' }, entrenador('No games yet. Play one and come back.').nodo));
      return;
    }
    const siguiente = partidas.find(({ revisada }) => !revisada);
    vista.replaceChildren(...[
      h('section', { class: 'cabecera' }, h('h1', {}, 'Your games'), h('p', { class: 'lema' }, 'Pick one. I check every move, yours and theirs.')),
      tabla(titulos(), partidas.slice(0, cuantas).map((partida) => renglon(usuario, partida, partida === siguiente)), 'partidas historial'),
      partidas.length > cuantas && h('button', { type: 'button', class: 'secundario mas-partidas', onclick: () => {
        cuantas += TANDA;
        pintar();
      } }, 'Show more'),
    ].filter(Boolean));
  };
  await pintar();
  if (vista.isConnected) vigilarPartidas(usuario, { alSalir, alLlegar: pintar });
}
