import { h } from './dom.js';

const PUNTO = 'M-1.75 4.8h3.5v3.4h-3.5z';
const PREGUNTA = [{ linea: 'M-3.9-3.7C-3-5.5-1.7-6.2.1-6.2 2.3-6.2 3.7-5 3.7-3.1 3.7-.1 0-.2 0 3.5' }, { lleno: PUNTO }];
const ADMIRACION = [{ lleno: 'M-2-8.1h4l-.55 11.6h-2.9z' }, { lleno: PUNTO }];
const centrada = (figura) => [{ figura, x: 0, escala: 1 }];
const pareja = (izquierda, derecha, x) => [{ figura: izquierda, x: -x, escala: 0.8 }, { figura: derecha, x, escala: 0.8 }];

export const CLASES = {
  gran: { nombre: 'a great move', signos: centrada(ADMIRACION) },
  mejor: { nombre: 'the best move', signos: centrada([{ lleno: 'M0-7.8l2.3 4.9 5.4.7-3.95 3.75 1 5.35L0 4.3l-4.75 2.6 1-5.35L-7.7-2.2l5.4-.7z' }]) },
  excelente: { nombre: 'excellent', signos: centrada([{ lleno: 'M-6.7-.9h3v7.5h-3zM-2.7-1l2.5-6c1.7 0 2.5 1.2 2.2 2.8L1.5-1.7h4.2c1.2 0 1.9 1 1.5 2.1L5.7 5.2c-.3 1-1 1.4-2 1.4h-6.4z' }]) },
  buena: { nombre: 'a good move', signos: centrada([{ linea: 'M-5.8.3l4 4L6-4.2' }]) },
  imprecision: { nombre: 'an inaccuracy', signos: pareja(PREGUNTA, ADMIRACION, 3.7) },
  omision: { nombre: 'a miss', signos: centrada([{ linea: 'M-4.8-4.8l9.6 9.6M4.8-4.8l-9.6 9.6' }]) },
  error: { nombre: 'a mistake', signos: centrada(PREGUNTA) },
  grave: { nombre: 'a blunder', signos: pareja(PREGUNTA, PREGUNTA, 4.5) },
};
export const FALLAS = new Set(['imprecision', 'omision', 'error', 'grave']);

const trazar = (signos) => signos.map(({ figura, x, escala }) => h('g', { transform: `translate(${12 + x} 12) scale(${escala})` },
  figura.map(({ lleno, linea }) => h('path', { d: lleno ?? linea, class: lleno ? 'lleno' : 'linea' }))));

export function insignia(clase) {
  const { signos } = CLASES[clase];
  return h('svg', { viewBox: '0 0 24 24', class: `insignia clase-${clase}`, 'aria-hidden': 'true' },
    h('circle', { cx: 12, cy: 12.7, r: 12, class: 'base' }),
    h('circle', { cx: 12, cy: 12, r: 12, class: 'disco' }),
    h('g', { class: 'relieve-signo', transform: 'translate(0 .75)' }, trazar(signos)),
    h('g', {}, trazar(signos)));
}
