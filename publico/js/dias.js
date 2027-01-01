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

function elegirRitmo(usuario, dia, alCambiar) {
  const elegir = async (meta) => {
    try {
      alCambiar(await api(`dia/${usuario}`, { meta }));
    } catch (fallo) {
      avisar(fallo.message);
    }
  };
  return h('details', { class: 'mas ritmo' }, h('summary', {}, 'Change my daily goal'),
    h('div', { class: 'ritmos', role: 'group', 'aria-label': 'Positions a day' }, RITMOS.map(([meta, nombre]) => h('button', { type: 'button', 'aria-pressed': String(meta === dia.ritmo), onclick: () => elegir(meta) }, h('strong', {}, String(meta)), ` ${nombre}`))),
    h('p', { class: 'tenue' }, 'Positions a day. One missed day a week keeps your streak.'));
}

export function bandaDia(usuario, dia, { repaso = 0, conRitmo = false, festejar = false } = {}) {
  const pintar = (actual) => {
    const nueva = bandaDia(usuario, actual, { repaso, conRitmo });
    banda.replaceWith(nueva);
    nueva.querySelector('summary')?.focus();
  };
  const banda = h('section', { class: presentes(['dia', dia.listo && 'listo', festejar && dia.listo && 'festejo']).join(' '), 'aria-label': 'Your training today' },
    h('div', { class: 'dia-meta' }, h('h2', {}, 'Today'), puntos(dia), h('p', {}, fraseDia(dia)),
      !dia.listo && repaso > 0 && enlace(`/review/${usuario}`, { class: 'texto' }, 'Review old mistakes'),
      conRitmo && elegirRitmo(usuario, dia, pintar)),
    h('div', { class: 'dia-racha' }, h('p', {}, fraseRacha(dia)), semana(dia)));
  return banda;
}

export async function montarDia(hueco, usuario, opciones) {
  const dia = await api(`dia/${usuario}`).catch(() => null);
  if (dia) hueco.replaceChildren(bandaDia(usuario, dia, opciones));
}
