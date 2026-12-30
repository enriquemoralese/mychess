import { h, quieto } from './dom.js';
import { pieza } from './piezas.js';

const OJOS = {
  atento: ['M45.500 37h.01', 'M54.500 37h.01'],
  contento: ['M43.500 38q2-3 4 0', 'M52.500 38q2-3 4 0'],
  pensando: ['M47.500 34.500h.01', 'M56 34.500h.01'],
};

const BRINCO = [
  { transform: 'none' },
  { transform: 'scale(1.07, .9)', offset: 0.18 },
  { transform: 'translateY(-20%) scale(.95, 1.06)', offset: 0.48 },
  { transform: 'scale(1.06, .92)', offset: 0.78 },
  { transform: 'none' },
];

export function entrenador(texto = '', animo = 'atento') {
  const dibujo = pieza('w', 'p');
  dibujo.setAttribute('viewBox', '17 20 66 76');
  const ojos = h('g', { class: 'ojos' });
  dibujo.append(h('g', { class: 'mirada' }, ojos));
  const globo = h('p', { class: 'globo', role: 'status', 'aria-live': 'polite' });
  const decir = (frase, gesto = 'atento') => {
    globo.textContent = frase;
    ojos.replaceChildren(...OJOS[gesto].map((d) => h('path', { d })));
    if (gesto === 'contento' && !quieto()) dibujo.animate(BRINCO, { duration: 620, delay: 120, easing: 'ease-out' });
  };
  decir(texto, animo);
  return { nodo: h('div', { class: 'entrenador' }, h('div', { class: 'peon' }, dibujo), globo), decir };
}
