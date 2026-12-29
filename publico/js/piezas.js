import { h } from './dom.js';

const BASE = 'M22 80h56a4 4 0 0 1 4 4v7H18v-7a4 4 0 0 1 4-4z';

const FORMAS = {
  p: ['M50 20a14 14 0 0 1 9 24.700h5v7h-7c1 11 5 20 12 28.300H31c7-8.300 11-17.300 12-28.300h-7v-7h5A14 14 0 0 1 50 20z', BASE],
  r: ['M25 15h12v9h7v-9h12v9h7v-9h12v23l-9 8 4 34H30l4-34-9-8z', BASE],
  n: ['M31 80c-1-17 13-22 16-34-6 5-12 8-18 10-6 2-12-4-9-10l17-22c0-5 2-10 6-14l7 9c20 1 28 25 26 61z', BASE],
  b: ['M50 9a6 6 0 0 1 3.500 10.900C64 27 69 36 67 45c-1 5-4 8-8 11h5v7h-6c1 7 4 12 9 17H33c5-5 8-10 9-17h-6v-7h5c-4-3-7-6-8-11-2-9 3-18 13.500-25.100A6 6 0 0 1 50 9z', BASE],
  q: ['M14 24a5.500 5.500 0 1 1 7.500 5.100L32 47l1.500-23.600a5.500 5.500 0 1 1 6.500.2L50 44l10-20.400a5.500 5.500 0 1 1 6.500-.2L68 47l10.500-17.900A5.500 5.500 0 1 1 84 30l-13 32 3 18H26l3-18-13-32a5.500 5.500 0 0 1-2-6z', BASE],
  k: ['M46 7h8v7h7v8h-7v9c5-7 24-8 28 5 3 11-7 18-12 27l3 17H27l3-17c-5-9-15-16-12-27 4-13 23-12 28-5v-9h-7v-8h7z', BASE],
};
const DETALLES = {
  p: '', r: 'M34 46h32M32 70h36', n: 'M45 32.500l3 2M56 37c8 9 10 20 9 34', b: 'M50 28v13M43.500 34.500h13M42 63h16', q: 'M29 62h42M27 71h46', k: 'M30 63h40M28 71h44M50 38v17',
};

export function pieza(color, tipo) {
  return h('svg', { viewBox: '0 0 100 100', class: `dibujo ${color === 'w' ? 'blanca' : 'negra'}`, 'aria-hidden': 'true' },
    FORMAS[tipo].map((d) => h('path', { d, class: 'cuerpo' })),
    h('path', { d: DETALLES[tipo], class: 'detalle' }));
}

export const leerFen = (fen) => {
  const casillas = new Map();
  for (const [fila, renglon] of fen.split(' ')[0].split('/').entries()) {
    let columna = 0;
    for (const letra of renglon) {
      if (/\d/.test(letra)) columna += Number(letra);
      else {
        casillas.set(`${'abcdefgh'[columna]}${8 - fila}`, { tipo: letra.toLowerCase(), color: letra === letra.toLowerCase() ? 'b' : 'w' });
        columna += 1;
      }
    }
  }
  return casillas;
};
