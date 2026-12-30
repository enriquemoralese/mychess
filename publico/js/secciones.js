import { h } from './dom.js';

export const seccion = (titulo, nota, ...hijos) => h('section', { class: 'seccion' }, h('header', {}, h('h2', {}, titulo), nota && h('p', { class: 'tenue' }, nota)), hijos);

export const tabla = (encabezados, filas, clase = '') => h('div', { class: `tabla ${clase}` }, h('table', {}, h('thead', {}, h('tr', {}, encabezados.map((titulo) => h('th', { scope: 'col' }, titulo)))), h('tbody', {}, filas)));
