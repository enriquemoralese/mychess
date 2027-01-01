import { enlace, h } from './dom.js';
import { verLeccion, verMision, verRepaso } from './ejercicio.js';
import { verAcertijos } from './acertijos.js';
import { verAperturas, verAprender } from './aperturas.js';
import { verBots, verPartidaBot } from './bots.js';
import { verEntrada } from './entrada.js';
import { verHistorial } from './historial.js';
import { verHoy } from './hoy.js';
import { verInicio } from './inicio.js';
import { verPanel } from './panel.js';
import { verPartida } from './partida.js';
import { pieza } from './piezas.js';
import { botonSonido, escucharPrimerGesto } from './sonido.js';

const PANTALLAS = { '': verInicio, start: verEntrada, panel: verHoy, profile: verPanel, chess: verPanel, mission: verMision, lesson: verLeccion, review: verRepaso, game: verPartida, puzzles: verAcertijos, openings: verAperturas, learn: verAprender, bots: verBots, play: verPartidaBot, history: verHistorial };
const MADRES = { learn: 'openings', game: 'history', chess: 'profile', bots: 'panel', puzzles: 'panel', play: 'panel', mission: 'panel', lesson: 'panel', review: 'panel' };
const RAMAS = [['panel', 'Today'], ['bots', 'Bots'], ['puzzles', 'Puzzles']];
const vista = document.getElementById('vista');
const barra = document.getElementById('barra');
let limpiezas = [];
let visita = 0;

function ir(ruta) {
  history.pushState(null, '', ruta);
  scrollTo(0, 0);
  return mostrar();
}

function pintarBarra(pantalla, usuario) {
  const liga = (nombre, texto) => enlace(`/${nombre}/${usuario}`, { 'aria-current': (pantalla === nombre || MADRES[pantalla] === nombre) && 'page' }, texto);
  barra.replaceChildren(...(usuario
    ? [enlace('/', { class: 'marca', 'aria-label': 'MyChess, home' }, pieza('w', 'r'), 'MyChess'), pantalla !== 'start' && h('nav', {}, liga('panel', 'Training'), liga('openings', 'Openings'), liga('history', 'History'), liga('profile', 'Profile')), pantalla !== 'start' && botonSonido()].filter(Boolean)
    : []));
}

function ramasDe(pantalla, usuario) {
  if (!usuario || !RAMAS.some(([nombre]) => nombre === pantalla)) return [];
  return [h('nav', { class: 'ramas', 'aria-label': 'Ways to train' }, h('div', {}, RAMAS.map(([nombre, texto]) => enlace(`/${nombre}/${usuario}`, { 'aria-current': pantalla === nombre && 'page' }, texto))))];
}

async function mostrar() {
  visita += 1;
  const esta = visita;
  for (const limpiar of limpiezas.splice(0)) limpiar();
  const [pantalla = '', ...partes] = location.pathname.slice(1).split('/').map(decodeURIComponent);
  const ver = PANTALLAS[pantalla] ?? verInicio;
  pintarBarra(pantalla, partes[0]);
  const marco = h('div', { class: 'marco' });
  vista.replaceChildren(...ramasDe(pantalla, partes[0]), marco);
  try {
    await ver(marco, { partes, consulta: new URLSearchParams(location.search), ir, alSalir: (limpiar) => (esta === visita ? limpiezas.push(limpiar) : limpiar()) });
  } catch (error) {
    if (esta !== visita) return;
    marco.replaceChildren(h('section', { class: 'espera' }, h('h1', {}, 'Couldn\'t open this'), h('p', { class: 'lema' }, error.message),
      h('div', { class: 'acciones' }, enlace(partes[0] ? `/panel/${partes[0]}` : '/', { class: 'principal' }, 'Go back'))));
  }
}

document.addEventListener('click', (evento) => {
  const destino = evento.target.closest('a[data-ruta]');
  if (!destino || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.button) return;
  evento.preventDefault();
  ir(destino.getAttribute('href'));
});
addEventListener('popstate', mostrar);
escucharPrimerGesto();
mostrar();
