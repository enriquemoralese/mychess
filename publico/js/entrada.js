import { api, enlace, h, pausa } from './dom.js';
import { diagnostico } from './frases.js';
import { PRIMERAS, avisarFallo, espera, montarEjemplo, vacio } from './hoy.js';
import { trabajando } from './novedades.js';
import { entrenador } from './peon.js';

const entrenar = (usuario, clase) => enlace(`/panel/${usuario}`, { class: clase }, 'Go to my training');

async function pintarVeredicto(usuario, { mision }, avance) {
  if (!mision) {
    return h('section', { class: 'final' }, entrenador('Clean games. I found nothing serious to fix.', 'contento').nodo, avance,
      h('div', { class: 'acciones' }, entrenar(usuario, 'principal')));
  }
  const bot = mision.nemesis && await api(`bot/${usuario}/weakness`);
  const ejemplo = mision.ejemplo && await montarEjemplo(usuario, mision.ejemplo);
  const { titulo, porque, consejo } = diagnostico(mision, bot);
  return h('section', { class: 'hoy diagnostico' },
    h('div', { class: 'hoy-texto' },
      h('div', { class: 'meta-de-hoy' }, avance, h('h1', {}, titulo), porque && h('p', { class: 'entradilla' }, porque)),
      entrenador(consejo).nodo,
      h('div', { class: 'acciones' }, bot && enlace(`/play/${usuario}/weakness?challenge=1`, { class: 'principal' }, 'Survive 15 moves'), entrenar(usuario, bot ? 'texto' : 'principal'))),
    ejemplo);
}

export async function verEntrada(vista, { partes: [usuario], ir }) {
  const avance = h('p', { class: 'tenue primera-vista' });
  let mostrada = false;

  const pintar = async () => {
    const panel = await api(`panel/${usuario}`);
    if (!panel.partidas.length) return false;
    vista.replaceChildren(await pintarVeredicto(usuario, panel, avance));
    mostrada = true;
    return true;
  };

  while (vista.isConnected) {
    const estado = await api(`estado/${usuario}`);
    if (!trabajando(estado)) {
      avance.textContent = '';
      if (await pintar()) avisarFallo(estado);
      else vista.replaceChildren(vacio(usuario, estado, ir));
      return;
    }
    avance.textContent = `First look, ${estado.hechas} of ${estado.total} games`;
    if (!mostrada && !(estado.hechas >= PRIMERAS && (await pintar()))) vista.replaceChildren(espera(estado));
    await pausa(1500);
  }
}
