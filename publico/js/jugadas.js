import { h } from './dom.js';
import { CLASES, FALLAS, insignia } from './insignias.js';
import { pieza } from './piezas.js';

const EN_LISTA = new Set([...FALLAS, 'gran', 'mejor']);

function notacion({ san, color }) {
  const letra = /^[KQRBN]/.exec(san)?.[0];
  return [letra ? pieza(color, letra.toLowerCase()) : h('span'), h('span', { 'aria-hidden': 'true' }, letra ? san.slice(1) : san)];
}

export function listaJugadas(jugadas, alElegir, desde = 1) {
  const botones = new Map();
  const pares = [];
  for (const jugada of jugadas) {
    const boton = h('button', { type: 'button', class: `jugada ${EN_LISTA.has(jugada.clase) ? `clase-${jugada.clase}` : ''}`, 'aria-label': `${jugada.san}, ${CLASES[jugada.clase].nombre}`, onclick: () => alElegir(jugada.n) },
      EN_LISTA.has(jugada.clase) ? insignia(jugada.clase) : h('span'), notacion(jugada));
    botones.set(jugada.n, boton);
    if (!pares.length && jugada.color === 'b') pares.push([h('span')]);
    else if (jugada.color === 'w') pares.push([]);
    pares.at(-1).push(boton);
  }
  const nodo = h('ol', { class: 'jugadas', style: `--desde:${desde - 1}` }, pares.map((par) => h('li', {}, par)));
  return {
    nodo,
    mover: (actual) => {
      for (const [n, boton] of botones) boton.toggleAttribute('aria-current', n === actual);
      const boton = botones.get(actual);
      if (boton) nodo.scrollTop = boton.offsetTop - nodo.offsetTop - nodo.clientHeight / 2;
    },
  };
}
