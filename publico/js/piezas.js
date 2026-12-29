import { h } from './dom.js';

const BASE = {
  d: 'M29 78h42c6 0 8.500 3.500 8.500 9v6h-59v-6c0-5.500 2.500-9 8.500-9z',
  sombra: 'M75 76c1.500 5 1 10-1 18h8V76z',
};

const FORMAS = {
  p: [{
    d: 'M50 24a13 13 0 0 1 8.500 22.800L66 51.500 64.500 57H58c.5 9 5 14.500 11 18.500 5.500 3.500 7.500 9 7.500 17.500h-53c0-8.500 2-14 7.500-17.500C37 71.500 41.500 66 42 57h-6.500L34 51.500l7.500-4.700A13 13 0 0 1 50 24z',
    sombra: 'M56 22c4 11 1 20-8 26l8 9h12V22zM43 57h16c1 9 5 14 11 18l4 6c-13-2-24-10-31-24z',
  }],
  r: [{
    d: 'M33 42h34l5 36H28z',
    sombra: 'M56 42c5 12 7 24 6 36h12l-5-36z',
  }, {
    d: 'M26 20.500 36.500 19l1.500 9h6.500v-9.500h11V28H62l1.500-9L74 20.500l-2 17c-.5 3.500-2.500 5-6 5H34c-3.500 0-5.500-1.500-6-5z',
    sombra: 'M67 18c0 11-3 19-9 25h18V18z',
  }, BASE],
  n: [{
    d: 'M34 78c2-13 17-19 18-31-4 6-9 7.500-15 9-4 1-5 6-9.500 5.500-6-.5-10.500-4.500-9.500-9 1.500-6 7-9.500 9.500-16C30 30 33 25 38.500 21.500L42 12l9 7c19 1 29 17 29 35 0 9-2 17-4.500 24z',
    sombra: 'M63 20c12 16 11 40-1 58h20V20z',
    marca: 'M36.500 34.500c1-2.800 4-3.800 6.500-2.500-.3 2.800-3.700 4.200-6.500 2.500z',
  }, BASE],
  b: [{
    d: 'M45.500 21.500C34 31 27 42 27 55c0 9 4 17 10 23h26c6-6 10-14 10-23 0-8-3-16-9-23-5 7-7.500 14-7.500 22v3h-9v-4c0-11 3-20 9-28.500l-2-3A7 7 0 1 0 45.500 21.500z',
    sombra: 'M66 32c4 18-1 34-14 46h24V32z',
  }, BASE],
  q: [{
    d: 'M31 78 17 40l3.500-2L36 53l2-28h4l8 20 8-20h4l2 28 15.500-15 3.500 2-14 38z',
    sombra: 'M82 38C76 58 66 70 50 78h26z',
  }, ...[[15, 34], [39, 19], [61, 19], [85, 34]].map(([x, y]) => ({
    d: `M${x} ${y - 7}a7 7 0 1 1 0 14 7 7 0 0 1 0-14z`,
    sombra: `M${x + 3} ${y - 8}c2 6 0 11-5 15h10v-15z`,
  })), BASE],
  k: [{
    d: 'M46 8h8v7.500h7.500v7.500H54v12h-8V23h-7.500v-7.500H46z',
    sombra: 'M51 6h12v30H51z',
  }, {
    d: 'M50 36c6-4 14-6 21-5 11 1.500 17 9 16 19-1.500 12-11 17-18 28H31c-7-11-16.500-16-18-28-1-10 5-17.500 16-19 7-1 15 1 21 5zM44.500 46.500c-5-3.500-11-4.500-15-3-5 2-5 7-1.500 11 4 4.500 9 7 13 12h3.500zM55.500 46.500c5-3.500 11-4.500 15-3 5 2 5 7 1.500 11-4 4.500-9 7-13 12h-3.500z',
    sombra: 'M82 30c3 18-8 34-26 48h32V30z',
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
    FORMAS[tipo].map(({ d, sombra, marca }, i) => [
      h('path', { d, class: 'cuerpo' }),
      h('g', { class: 'relieve', 'clip-path': `url(#${idDe(tipo, i)})` }, h('path', { d: sombra, class: 'sombra' })),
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
