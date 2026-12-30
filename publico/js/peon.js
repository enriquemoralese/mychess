import { h } from './dom.js';
import { pieza } from './piezas.js';

const OJOS = {
  atento: ['M45.500 37h.01', 'M54.500 37h.01'],
  contento: ['M43.500 38q2-3 4 0', 'M52.500 38q2-3 4 0'],
  pensando: ['M47.500 34.500h.01', 'M56 34.500h.01'],
};

export function entrenador(texto = '', animo = 'atento') {
  const dibujo = pieza('w', 'p');
  dibujo.setAttribute('viewBox', '17 20 66 76');
  const ojos = h('g', { class: 'ojos' });
  dibujo.append(ojos);
  const globo = h('p', { class: 'globo', role: 'status', 'aria-live': 'polite' });
  const decir = (frase, gesto = 'atento') => {
    globo.textContent = frase;
    ojos.replaceChildren(...OJOS[gesto].map((d) => h('path', { d })));
  };
  decir(texto, animo);
  return { nodo: h('div', { class: 'entrenador' }, h('div', { class: 'peon' }, dibujo), globo), decir };
}
