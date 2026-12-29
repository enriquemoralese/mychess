import { h } from './dom.js';

const BASE = {
  d: 'M28 78h44c5.500 0 8 3.500 8 9v7H20v-7c0-5.500 2.500-9 8-9z',
  sombra: 'M18 88.500h64V96H18z',
  brillo: 'M27 81.500h46',
};

const FORMAS = {
  p: [{
    d: 'M50 19a14 14 0 0 1 9 24.700c2.500 2 5 4 7.500 6V55H59c1 11 6 17 12 21 5 3.500 6 9 6 18H23c0-9 1-14.500 6-18 6-4 11-10 12-21h-7.500v-5.300c2.500-2 5-4 7.500-6A14 14 0 0 1 50 19z',
    sombra: 'M57 16c5 13 0 23-13 29.500 7 2 14 3 24 2.500V16zM40 55h22c2 10 6 15 13 21l4 18c-6-14-24-20-39-39z',
    brillo: 'M40 32c0-4 2-7 5.500-8.500M28 88c.5-5 2-7.500 5-9.500',
  }],
  r: [{
    d: 'M24 19.500 36 17l1.500 10.500H44V16h12v11.500h6.500L64 17l12 2.500-2.500 19.500c-.5 3-2 4.500-5 5L71 78H29l2.500-34c-3-.5-4.500-2-5-5z',
    sombra: 'M66 14c1 14-1 23-8 30 5 11 6 22 4 34h20V14z',
    brillo: 'M29.500 24.500 31 37M36 50l-1.500 20',
    detalle: 'M31.500 44h37',
  }, BASE],
  n: [{
    d: 'M33 78c1-15 17-18 19-33-5 6-11 8-17 10-5 2-6 6.500-11 5.500-6-1-9.500-5.500-8-10C17.500 46 22 43 25 37c3-6 4-10 10-15l5.500-12.500L51 18c21 1 30 19 30 36 0 9-2 17-5 24z',
    sombra: 'M60 17c15 13 14 42-2 61h28V17zM52 45c1 5-1 10-4 13 7-3 10-9 8-17z',
    brillo: 'M29 37c2-5 4-8 8-11M22 49l4-4',
    marca: 'M35 35.500c1.500-3.500 5-4.500 8-3-.5 3.500-4.500 5-8 3z',
  }, BASE],
  b: [{
    d: 'M46 19.500C34 29 27 41 27 55c0 9 4 17 10 23h26c6-6 10-14 10-23 0-9-3-17-9-24-5 7-8 13-8 21v6h-8v-7c0-12 4-20 10-28-1-1.500-2.500-2.800-4-3.500A7 7 0 1 0 46 19.500z',
    sombra: 'M64 28c5 20-2 38-20 50h34V28zM54 4c2 8-4 14-7 22l12-3V4z',
    brillo: 'M33 53c0-9 3-16 8-22',
  }, BASE],
  q: [{
    d: 'M31 78 16 38l5-3 16 16 1-28h5l7 22 7-22h5l1 28 16-16 5 3-15 40z',
    sombra: 'M80 30c-5 22-17 36-36 48h36z',
    brillo: 'M36 71 28 51',
  }, ...[[15, 32], [39, 18], [61, 18], [85, 32]].map(([x, y]) => ({
    d: `M${x} ${y - 7}a7 7 0 1 1 0 14 7 7 0 0 1 0-14z`,
    sombra: `M${x + 2} ${y - 8}c3 6 1 11-6 14h12v-14z`,
  })), BASE],
  k: [{
    d: 'M45 6h10v8h8v9h-8v14H45V23h-8v-9h8z',
    sombra: 'M51 4h14v36H51z',
  }, {
    d: 'M50 37c6-6 14-9 22-8 11 1 18 9 17 20-1 12-11 18-17 29H28c-6-11-16-17-17-29-1-11 6-19 17-20 8-1 16 2 22 8zM43 47c-4-5-11-7-16-5-5 2.500-4 8 0 12 4 5 8 7 11 12h5zM57 47c4-5 11-7 16-5 5 2.500 4 8 0 12-4 5-8 7-11 12h-5z',
    sombra: 'M82 28c2 18-8 32-32 50h44V28z',
    brillo: 'M17 48c0-6 3-11 9-13',
  }, BASE],
};

const idDe = (tipo, i) => `forma-${tipo}-${i}`;

function prepararRecortes() {
  if (document.getElementById(idDe('p', 0))) return;
  document.body.append(h('svg', { width: 0, height: 0, class: 'recortes', 'aria-hidden': 'true' },
    Object.entries(FORMAS).flatMap(([tipo, partes]) => partes.map(({ d }, i) => h('clipPath', { id: idDe(tipo, i) }, h('path', { d, 'clip-rule': 'evenodd' }))))));
}

export function pieza(color, tipo) {
  prepararRecortes();
  return h('svg', { viewBox: '0 0 100 100', class: `dibujo ${color === 'w' ? 'blanca' : 'negra'}`, 'aria-hidden': 'true' },
    FORMAS[tipo].map(({ d, sombra, brillo, detalle, marca }, i) => [
      h('path', { d, class: 'cuerpo' }),
      h('g', { class: 'relieve', 'clip-path': `url(#${idDe(tipo, i)})` }, h('path', { d: sombra, class: 'sombra' }), brillo && h('path', { d: brillo, class: 'brillo' })),
      detalle && h('path', { d: detalle, class: 'detalle' }),
      marca && h('path', { d: marca, class: 'marca-pieza' }),
    ]));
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
