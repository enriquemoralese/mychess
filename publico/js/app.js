import { enlace, h } from './dom.js';
import { verLeccion, verMision, verRepaso } from './ejercicio.js';
import { verAcertijos } from './acertijos.js';
import { verHoy } from './hoy.js';
import { verInicio } from './inicio.js';
import { verPanel } from './panel.js';
import { verPartida } from './partida.js';
import { pieza } from './piezas.js';
import { verRivales } from './rivales.js';

const PANTALLAS = { '': verInicio, panel: verHoy, chess: verPanel, mission: verMision, lesson: verLeccion, review: verRepaso, game: verPartida, puzzles: verAcertijos, rivals: verRivales };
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
  const liga = (nombre, texto) => enlace(`/${nombre}/${usuario}`, { 'aria-current': pantalla === nombre && 'page' }, texto);
  barra.replaceChildren(...(usuario
    ? [enlace('/', { class: 'marca', 'aria-label': 'MyChess, home' }, pieza('w', 'r'), 'MyChess'), h('nav', {}, liga('panel', 'Training'), liga('puzzles', 'Puzzles'), liga('rivals', 'Rivals'), liga('chess', 'My stats'))]
    : []));
}

async function mostrar() {
  visita += 1;
  const esta = visita;
  for (const limpiar of limpiezas.splice(0)) limpiar();
  const [pantalla = '', ...partes] = location.pathname.slice(1).split('/').map(decodeURIComponent);
  const ver = PANTALLAS[pantalla] ?? verInicio;
  pintarBarra(pantalla, partes[0]);
  const marco = h('div', { class: 'marco' });
  vista.replaceChildren(marco);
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
mostrar();
