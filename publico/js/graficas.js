import { enlace, fecha, h } from './dom.js';

const ANCHO = 720;

function trazar(valores, alto, [minimo, maximo]) {
  const x = (i) => (valores.length === 1 ? ANCHO / 2 : (i / (valores.length - 1)) * ANCHO);
  const y = (valor) => alto - ((valor - minimo) / (maximo - minimo)) * alto;
  return { x, y, d: valores.map((valor, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(valor).toFixed(1)}`).join('') };
}

export function lineaRating(serie, ritmo) {
  const puntos = serie.filter(({ rating }) => rating);
  if (puntos.length < 2) return h('p', { class: 'tenue' }, 'Tu avance aparece a partir de dos partidas del mismo ritmo.');
  const valores = puntos.map(({ rating }) => rating);
  const margen = Math.max(10, (Math.max(...valores) - Math.min(...valores)) * 0.15);
  const paso = [10, 20, 50, 100, 200, 500].find((candidato) => (Math.max(...valores) - Math.min(...valores) + margen * 2) / candidato <= 4) ?? 1000;
  const escala = [Math.floor((Math.min(...valores) - margen) / paso) * paso, Math.ceil((Math.max(...valores) + margen) / paso) * paso];
  const alto = 200;
  const { x, y, d } = trazar(valores, alto, escala);
  const marcas = [];
  for (let valor = escala[0]; valor <= escala[1]; valor += paso) marcas.push(valor);
  const cruz = h('line', { class: 'cruz', y1: 0, y2: alto, visibility: 'hidden' });
  const punto = h('div', { class: 'punto' });
  const nota = h('div', { class: 'nota', role: 'status' });
  const ultimo = valores.length - 1;
  const ubicar = (i) => {
    punto.style.left = `${(x(i) / ANCHO) * 100}%`;
    punto.style.top = `${y(valores[i])}px`;
  };
  const mostrar = (i) => {
    ubicar(i);
    cruz.setAttribute('x1', x(i));
    cruz.setAttribute('x2', x(i));
    cruz.setAttribute('visibility', 'visible');
    const { rating, rival, fecha: dia, resultado } = puntos[i];
    nota.textContent = `${rating}, ${{ 1: 'ganaste', 0: 'perdiste', 0.5: 'tablas' }[resultado]} contra ${rival}, ${fecha(dia)}`;
  };
  const reposo = () => {
    ubicar(ultimo);
    cruz.setAttribute('visibility', 'hidden');
    nota.textContent = `${valores[ultimo]} en la más reciente, ${valores[ultimo] - valores[0] >= 0 ? '+' : ''}${valores[ultimo] - valores[0]} en ${valores.length} partidas de ${ritmo}`;
  };
  let foco = ultimo;
  const lienzo = h('div', {
    class: 'lienzo', tabindex: 0, role: 'img', 'aria-label': `Rating de ${ritmo}: de ${valores[0]} a ${valores[ultimo]} en ${valores.length} partidas. Usa las flechas para recorrerlo.`,
    onpointermove: (evento) => {
      const marco = lienzo.getBoundingClientRect();
      foco = Math.min(ultimo, Math.max(0, Math.round(((evento.clientX - marco.left) / marco.width) * ultimo)));
      mostrar(foco);
    },
    onpointerleave: reposo,
    onblur: reposo,
    onkeydown: (evento) => {
      if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
      evento.preventDefault();
      foco = Math.min(ultimo, Math.max(0, foco + (evento.key === 'ArrowLeft' ? -1 : 1)));
      mostrar(foco);
    },
  },
  h('svg', { viewBox: `0 0 ${ANCHO} ${alto}`, preserveAspectRatio: 'none' },
    marcas.map((valor) => h('line', { class: 'guia', x1: 0, x2: ANCHO, y1: y(valor), y2: y(valor) })),
    h('path', { class: 'area', d: `${d}L${ANCHO} ${alto}L0 ${alto}Z` }),
    h('path', { class: 'trazo', d }), cruz),
  punto);
  reposo();
  return h('div', { class: 'grafica' }, nota, h('div', { class: 'con-eje' }, h('div', { class: 'eje' }, marcas.map((valor) => h('span', { style: `top:${y(valor)}px` }, String(valor)))), lienzo));
}

export function lineaVentaja(partida, alElegir) {
  const alto = 110;
  const propias = partida.jugadas.map(({ blancas }) => (partida.color === 'w' ? blancas : 100 - blancas));
  const { x, y, d } = trazar(propias, alto, [0, 100]);
  const cursor = h('line', { class: 'cursor', y1: 0, y2: alto });
  const lienzo = h('div', { class: 'lienzo ventaja', 'aria-hidden': 'true', onclick: (evento) => {
    const marco = lienzo.getBoundingClientRect();
    alElegir(Math.round(((evento.clientX - marco.left) / marco.width) * (propias.length - 1)));
  } },
  h('svg', { viewBox: `0 0 ${ANCHO} ${alto}`, preserveAspectRatio: 'none' },
    h('line', { class: 'guia', x1: 0, x2: ANCHO, y1: alto / 2, y2: alto / 2 }),
    h('path', { class: 'area clara', d: `${d}L${ANCHO} ${alto}L0 ${alto}Z` }),
    h('path', { class: 'trazo claro', d }), cursor),
  partida.errores.map(({ n, falla }) => h('div', { class: 'punto', title: falla, style: `left:${(x(n) / ANCHO) * 100}%;top:${y(propias[n])}px` })));
  return {
    nodo: h('figure', { class: 'grafica' }, lienzo, h('figcaption', { class: 'tenue' }, 'Tu probabilidad de ganar. Los puntos marcan tus errores.')),
    mover: (n) => {
      cursor.setAttribute('x1', x(Math.max(0, n)));
      cursor.setAttribute('x2', x(Math.max(0, n)));
    },
  };
}

export const barra = (proporcion, clase = '') =>
  h('div', { class: `barra-dato ${clase}` }, h('div', { style: `width:${Math.max(1, Math.min(100, proporcion * 100))}%` }));

export const enlacePartida = (usuario, { partida, n }, ...hijos) => enlace(`/partida/${usuario}/${partida}?n=${n}`, {}, ...hijos);
