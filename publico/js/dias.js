import { api, avisar, enlace, h, presentes } from './dom.js';
import { fraseDia, fraseRacha } from './frases.js';

const RITMOS = [[1, 'Light'], [3, 'Steady'], [5, 'Serious']];
const ESTADOS = { cumplido: 'trained', descanso: 'rest day', libre: 'no training' };
const letra = new Intl.DateTimeFormat('en-US', { weekday: 'narrow', timeZone: 'UTC' });
const largo = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });

const puntos = ({ meta, hechas }) => h('span', { class: 'racha', role: 'img', 'aria-label': `${Math.min(hechas, meta)} of ${meta} today` },
  Array.from({ length: meta }, (_, i) => h('i', { class: i < hechas ? 'lleno' : '' })));

const semana = ({ semana: dias }) => h('ol', { class: 'semana', 'aria-label': 'Your last 7 days' }, dias.map(({ clave, estado }, i) => {
  const dia = Date.parse(`${clave}T00:00:00Z`);
  const esHoy = i === dias.length - 1;
  const texto = `${largo.format(dia)}: ${esHoy && estado === 'libre' ? 'not yet' : ESTADOS[estado]}`;
  return h('li', { class: presentes([estado, esHoy && 'hoy-mismo']).join(' '), title: texto },
    h('span', { 'aria-hidden': 'true' }, letra.format(dia)), h('i', {}), h('span', { class: 'oculto' }, texto));
}));

export function elegirMeta(usuario, dia) {
  const elegir = async (meta) => {
    try {
      const nueva = elegirMeta(usuario, await api(`dia/${usuario}`, { meta }));
      nodo.replaceWith(nueva);
      nueva.querySelector('[aria-pressed="true"]').focus();
    } catch (fallo) {
      avisar(fallo.message);
    }
  };
  const nodo = h('div', { class: 'ritmos', role: 'group', 'aria-label': 'Positions a day' }, RITMOS.map(([meta, nombre]) => h('button', { type: 'button', 'aria-pressed': String(meta === dia.ritmo), onclick: () => elegir(meta) }, h('strong', {}, String(meta)), ` ${nombre}`)));
  return nodo;
}

export function bandaDia(usuario, dia, { repaso = 0, festejar = false } = {}) {
  return h('section', { class: presentes(['dia', dia.listo && 'listo', festejar && dia.listo && 'festejo']).join(' '), 'aria-label': 'Your training today' },
    h('div', { class: 'dia-meta' }, h('h2', {}, 'Daily goal'), puntos(dia), h('p', {}, fraseDia(dia)),
      !dia.listo && repaso > 0 && enlace(`/review/${usuario}`, { class: 'texto' }, 'Review old mistakes')),
    h('div', { class: 'dia-racha' }, h('p', {}, fraseRacha(dia)), semana(dia)));
}

export async function montarDia(hueco, usuario, opciones) {
  const dia = await api(`dia/${usuario}`).catch(() => null);
  if (dia) hueco.replaceChildren(bandaDia(usuario, dia, opciones));
}
