import { h } from './dom.js';
import { seguirHistoria } from './historia.js';
import { seccion } from './secciones.js';

const TITULO = 'When you play best';
const ESTADOS = { mejor: 'Better than at other times', peor: 'Worse than at other times', normal: 'No clear difference', pocas: 'Too few games to compare' };
const ESCALA_MINIMA = 0.2;
const contar = (partidas) => `${partidas.toLocaleString('en-US')} ${partidas === 1 ? 'game' : 'games'}`;

function pista({ estado, diferencia, margen }, escala) {
  if (estado === 'pocas') return h('p', { class: 'momentos-pocas tenue', 'aria-hidden': 'true' }, 'Too few games to compare');
  const lugar = (valor) => 50 + (valor / escala) * 50;
  return h('div', { class: 'momentos-pista', 'aria-hidden': 'true' },
    h('span', { class: 'momentos-azar', style: `left:${lugar(-margen)}%;width:${(margen / escala) * 100}%` }),
    h('i', { class: 'momentos-punto', style: `left:${lugar(diferencia)}%` }));
}

function horario(franjas) {
  const escala = Math.max(ESCALA_MINIMA, ...franjas.filter(({ estado }) => estado !== 'pocas').map(({ diferencia, margen }) => Math.max(Math.abs(diferencia), margen) * 1.1));
  const comparables = franjas.some(({ estado }) => estado !== 'pocas');
  return h('div', { class: 'momentos-horario' },
    comparables && h('p', { class: 'momentos-eje tenue', 'aria-hidden': 'true' }, h('span', {}, 'Worse'), h('span', {}, 'Same'), h('span', {}, 'Better')),
    h('ul', {}, franjas.map((franja) => h('li', { class: `momentos-${franja.estado}` },
      h('div', { class: 'momentos-franja' }, h('h3', {}, franja.nombre), h('p', { class: 'tenue' }, franja.horas), h('p', { class: 'tenue' }, contar(franja.partidas))),
      pista(franja, escala),
      h('p', { class: 'momentos-puntaje' }, franja.puntaje === null ? null : [h('strong', {}, `${franja.puntaje}%`), h('span', { class: 'tenue' }, `vs ${franja.usual}%`)]),
      h('span', { class: 'oculto' }, ESTADOS[franja.estado])))),
    comparables && h('p', { class: 'momentos-clave tenue' }, 'Big number: your score then. Small number: what you usually score against players like those. A draw is half a win. A dot in the gray zone could easily be luck.'));
}

const leyendo = ({ activo, completo, hechos, total: meses }) => activo && !completo
  && h('p', { class: 'momentos-aviso tenue', role: 'status' }, meses ? `Still reading your history: ${hechos} of ${meses} months.` : 'Still reading your history.');

function contenido({ avance, veredicto, franjas, rachas }) {
  const espera = leyendo(avance);
  if (!franjas.length && espera) return [espera];
  const destaca = franjas.some(({ estado }) => estado === 'mejor' || estado === 'peor');
  const comparables = franjas.some(({ estado }) => estado !== 'pocas');
  return [
    h('div', { class: `momentos-cuerpo${destaca ? '' : ' momentos-solo'}` },
      h('div', { class: 'momentos-veredicto' },
        h('p', { class: 'momentos-titular' }, veredicto.titular),
        h('p', {}, veredicto.consejo),
        rachas.length > 0 && h('ul', { class: 'momentos-rachas' }, rachas.map(({ texto, detalle }) => h('li', {}, h('p', {}, texto), detalle && h('p', { class: 'tenue' }, detalle))))),
      destaca && horario(franjas),
      !destaca && comparables && h('details', { class: 'mas' }, h('summary', {}, 'See the numbers'), horario(franjas))),
    espera,
  ];
}

export function montarMomentos(nodo, usuario) {
  const poner = (nota, ...hijos) => nodo.replaceChildren(seccion(TITULO, nota, ...hijos));
  let abierto = false;
  const cargar = async () => {
    poner(null, h('p', { class: 'tenue', role: 'status' }, 'Looking at your games.'));
    const termino = await seguirHistoria(`momentos/${usuario}`, nodo, (datos) => {
      abierto = nodo.querySelector('details')?.open ?? abierto;
      poner(datos.total ? `${contar(datos.total)}, daily games left out.` : null, ...contenido(datos).filter(Boolean));
      nodo.querySelector('details')?.toggleAttribute('open', abierto);
    });
    if (!termino) poner(null, h('p', { class: 'momentos-aviso', role: 'status' }, 'This could not load. Check that MyChess is still running. ',
      h('button', { type: 'button', class: 'texto', onclick: cargar }, 'Try again')));
  };
  cargar();
}
