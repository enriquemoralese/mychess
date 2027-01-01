import { enlace, fecha, h } from './dom.js';

const ANCHO = 720;
const DESENLACES = { 1: 'won', 0: 'lost', 0.5: 'drew' };
const SIGNOS = { 1: 'M8 4v8M4 8h8', 0: 'M4 8h8', 0.5: 'M4 6h8M4 10h8' };

export const signo = (resultado) => h('svg', { viewBox: '0 0 16 16', class: `signo ${DESENLACES[resultado]}`, 'aria-hidden': 'true' },
  h('rect', { width: 16, height: 16, rx: 3.5 }), h('path', { d: SIGNOS[resultado] }));

const leyenda = () => h('p', { class: 'leyenda tenue' }, [[1, 'Won'], [0, 'Lost'], [0.5, 'Draw']].map(([resultado, nombre]) =>
  h('span', {}, resultado === 0.5 ? signo(resultado) : h('i', { class: `muestra ${DESENLACES[resultado]}` }), nombre)));

function trazar(valores, alto, [minimo, maximo]) {
  const x = (i) => (valores.length === 1 ? ANCHO / 2 : (i / (valores.length - 1)) * ANCHO);
  const y = (valor) => alto - ((valor - minimo) / (maximo - minimo)) * alto;
  return { x, y, d: valores.map((valor, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(valor).toFixed(1)}`).join('') };
}

export function lineaRating(serie, ritmo) {
  const puntos = serie.filter(({ rating }) => rating);
  if (puntos.length < 2) return h('p', { class: 'tenue' }, 'Your progress shows up after two games at the same time control.');
  const valores = puntos.map(({ rating }) => rating);
  const margen = Math.max(10, (Math.max(...valores) - Math.min(...valores)) * 0.15);
  const paso = [10, 20, 50, 100, 200, 500].find((candidato) => (Math.max(...valores) - Math.min(...valores) + margen * 2) / candidato <= 4) ?? 1000;
  const escala = [Math.floor((Math.min(...valores) - margen) / paso) * paso, Math.ceil((Math.max(...valores) + margen) / paso) * paso];
  const alto = 200;
  const { x, y, d } = trazar(valores, alto, escala);
  const marcas = [];
  for (let valor = escala[0]; valor <= escala[1]; valor += paso) marcas.push(valor);
  const cruz = h('line', { class: 'cruz', y1: 0, y2: alto, visibility: 'hidden' });
  const punto = h('div');
  const nota = h('div', { class: 'nota', role: 'status' });
  const ultimo = valores.length - 1;
  const lugar = (i) => `left:${(x(i) / ANCHO) * 100}%;top:${y(valores[i])}px`;
  const ubicar = (i) => {
    punto.className = `punto ${DESENLACES[puntos[i].resultado]}`;
    punto.style.cssText = lugar(i);
    punto.replaceChildren(...(puntos[i].resultado === 0.5 ? [signo(0.5)] : []));
  };
  const mostrar = (i) => {
    ubicar(i);
    cruz.setAttribute('x1', x(i));
    cruz.setAttribute('x2', x(i));
    cruz.setAttribute('visibility', 'visible');
    const { rating, rival, fecha: dia, resultado } = puntos[i];
    nota.textContent = `${rating}, ${DESENLACES[resultado]} against ${rival}, ${fecha(dia)}`;
  };
  const reposo = () => {
    ubicar(ultimo);
    cruz.setAttribute('visibility', 'hidden');
    nota.textContent = `${valores[ultimo]} in the latest game, ${valores[ultimo] - valores[0] >= 0 ? '+' : ''}${valores[ultimo] - valores[0]} over ${valores.length} ${ritmo} games`;
  };
  let foco = ultimo;
  const lienzo = h('div', {
    class: 'lienzo', tabindex: 0, role: 'img', 'aria-label': `${ritmo} rating: from ${valores[0]} to ${valores[ultimo]} over ${valores.length} games. Use the arrow keys to explore.`,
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
  puntos.map(({ resultado }, i) => h('div', { class: `punto partida ${DESENLACES[resultado]}`, style: lugar(i) }, resultado === 0.5 && signo(resultado))),
  punto);
  reposo();
  return h('div', { class: 'grafica' }, nota, h('div', { class: 'con-eje' }, h('div', { class: 'eje' }, marcas.map((valor) => h('span', { style: `top:${y(valor)}px` }, String(valor)))), lienzo), leyenda());
}

const SOLO_PROPIAS = 'Your winning chances. Dots mark your mistakes.';

export function lineaVentaja(partida, alElegir, { marcas = partida.errores.map(({ n, falla }) => ({ n, titulo: falla })), pie = SOLO_PROPIAS } = {}) {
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
  marcas.map(({ n, titulo, ajena }) => h('div', { class: `punto ${ajena ? 'ajeno' : ''}`, title: titulo, style: `left:${(x(n) / ANCHO) * 100}%;top:${y(propias[n])}px` })));
  return {
    nodo: h('figure', { class: 'grafica' }, lienzo, h('figcaption', { class: 'tenue' }, pie)),
    mover: (n) => {
      cursor.setAttribute('x1', x(Math.max(0, n)));
      cursor.setAttribute('x2', x(Math.max(0, n)));
    },
  };
}

export const barra = (proporcion, clase = '') =>
  h('div', { class: `barra-dato ${clase}` }, h('div', { style: `width:${Math.max(1, Math.min(100, proporcion * 100))}%` }));

export const enlacePartida = (usuario, { partida, n }, ...hijos) => enlace(`/game/${usuario}/${partida}?n=${n}`, {}, ...hijos);
