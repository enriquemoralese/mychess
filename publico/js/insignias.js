import { h } from './dom.js';

export const CLASES = {
  gran: { nombre: 'a great move', signo: '!' },
  mejor: { nombre: 'the best move', trazo: 'M12 4.800l2.200 4.700 5.100.6-3.800 3.500 1 5.100-4.500-2.500-4.500 2.500 1-5.100-3.800-3.500 5.100-.6z' },
  excelente: { nombre: 'excellent', trazo: 'M5.500 11h2.600v7.200H5.500zM9.300 10.900l2.500-5.600c1.500 0 2.200 1.100 1.900 2.500l-.5 2.200h4c1.100 0 1.700.9 1.400 1.900l-1.500 5c-.3.900-.9 1.300-1.800 1.300H9.300z' },
  buena: { nombre: 'a good move', linea: 'M6.800 12.400l3.600 3.600 7-7.600' },
  imprecision: { nombre: 'an inaccuracy', signo: '?!' },
  omision: { nombre: 'a miss', linea: 'M8 8l8 8M16 8l-8 8' },
  error: { nombre: 'a mistake', signo: '?' },
  grave: { nombre: 'a blunder', signo: '??' },
};
export const FALLAS = new Set(['imprecision', 'omision', 'error', 'grave']);

export function insignia(clase) {
  const { signo, trazo, linea } = CLASES[clase];
  return h('svg', { viewBox: '0 0 24 24', class: `insignia clase-${clase}`, 'aria-hidden': 'true' },
    h('circle', { cx: 12, cy: 12, r: 12 }),
    signo && h('text', { x: 12, y: 17.2, 'text-anchor': 'middle' }, signo),
    trazo && h('path', { d: trazo, class: 'lleno' }),
    linea && h('path', { d: linea, class: 'linea' }));
}
