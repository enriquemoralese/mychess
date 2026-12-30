import { fecha, h } from './dom.js';
import { barra } from './graficas.js';
import { seguirHistoria } from './historia.js';
import { seccion } from './secciones.js';
import { Tablero } from './tablero.js';

const MOTIVOS = [['resigned', 'Resigned'], ['checkmated', 'Checkmated'], ['timeout', 'Ran out of time'], ['abandoned', 'Left the game']];
const FELICITAR_DESDE = 5;
const cifra = (numero) => numero.toLocaleString('en-US');
const contar = (cuantas, uno, varios) => `${cifra(cuantas)} ${cuantas === 1 ? uno : varios}`;

const fuera = (url, ...hijos) => h('a', { href: url, target: '_blank', rel: 'noreferrer' }, ...hijos);

function escribir(nodo, texto) {
  if (nodo.textContent !== texto) nodo.textContent = texto;
  nodo.hidden = !texto;
}

function muestra({ url, fen, color, rival, fecha: dia, probabilidad }) {
  const tablero = new Tablero({ orientacion: color, etiqueta: `Position where you resigned against ${rival}` });
  tablero.poner(fen);
  return h('article', { class: 'momento' }, tablero.nodo,
    h('h3', {}, `You still had a ${probabilidad}% chance`),
    h('p', { class: 'tenue' }, `Against ${rival}, ${fecha(dia)}`),
    h('p', {}, h('a', { class: 'texto', href: url, target: '_blank', rel: 'noreferrer', 'aria-label': `See your game against ${rival} on Chess.com` }, 'See this game')));
}

function medido({ avance, pendientes, rendiciones: { total, alcance, revisadas } }) {
  if (!total) return '';
  if (pendientes && revisadas < alcance) return `Checking your resigned games: ${cifra(revisadas)} of ${cifra(alcance)} done.`;
  if (revisadas < alcance) return `${contar(alcance - revisadas, 'resigned game', 'resigned games')} could not be checked.`;
  if (!avance.completo) return `Checked ${contar(revisadas, 'resigned game', 'resigned games')} so far.`;
  if (alcance < total) return `Checked your latest ${cifra(alcance)} resigned games, out of ${cifra(total)}.`;
  return total === 1 ? 'Checked your 1 resigned game.' : `Checked all ${cifra(total)} of your resigned games.`;
}

function titularDe({ avance, rendiciones: { alcance, revisadas }, sinPerder: { cuantas } }) {
  if (cuantas && (!avance.completo || revisadas < alcance)) return `So far, ${contar(cuantas, 'game', 'games')} you resigned ${cuantas === 1 ? 'was' : 'were'} not lost.`;
  if (cuantas) return `You resigned ${contar(cuantas, 'game', 'games')} you were not losing.`;
  if (revisadas < alcance || revisadas < FELICITAR_DESDE) return '';
  return 'When you resigned, you really were behind. Good call.';
}

function armar(nodo) {
  const nota = h('p', { class: 'tenue' });
  const estado = h('p', { class: 'tenue' });
  const titular = h('h3', { class: 'finales-titular', 'aria-live': 'polite' });
  const consejo = h('p', {});
  const explicacion = h('p', { class: 'tenue' });
  const alcance = h('p', { class: 'tenue' });
  const ahogados = h('p', { class: 'finales-ahogados' });
  const motivos = h('ul', { class: 'tasas' });
  const muestras = h('div', { class: 'momentos' });
  const hallazgo = h('div', { class: 'finales-hallazgo' }, titular, consejo, explicacion, alcance);
  const cuerpo = h('div', { class: 'finales-cuerpo' }, hallazgo, h('div', {}, motivos, ahogados));
  const marco = seccion('How your losses end', null, estado, cuerpo, muestras);
  marco.classList.add('finales');
  marco.querySelector('header').append(nota);
  nodo.replaceChildren(marco);
  let firma = '';
  let firmaAhogados = '';

  return {
    estado,
    pintar(datos) {
      const { avance, derrotas, hayPartidas, sinPerder, ahogados: empates } = datos;
      const leyendo = avance.activo && !avance.completo ? 'Reading your games from Chess.com…' : '';
      const vacio = hayPartidas ? 'No losses to look at yet.' : 'No games to look at yet.';
      escribir(estado, leyendo || (derrotas ? '' : vacio));
      escribir(nota, derrotas ? `${contar(derrotas, 'loss', 'losses')}${avance.completo ? '' : ' so far'}. Games under 5 moves are left out.` : '');
      cuerpo.hidden = !derrotas && !empates.cuantas;
      motivos.hidden = !derrotas;
      const mayor = Math.max(1, ...Object.values(datos.motivos));
      motivos.replaceChildren(...MOTIVOS.map(([clave, nombre]) => h('li', {}, h('span', {}, nombre), barra(datos.motivos[clave] / mayor), h('strong', {}, cifra(datos.motivos[clave])))));
      escribir(titular, titularDe(datos));
      escribir(consejo, sinPerder.cuantas ? 'Before you resign, take a breath and play one more move.' : '');
      escribir(explicacion, sinPerder.cuantas ? 'You were even or ahead. Here is where you stopped.' : '');
      escribir(alcance, medido(datos));
      hallazgo.hidden = !titular.textContent && !alcance.textContent;
      const nueva = sinPerder.muestras.map(({ url }) => url).join(' ');
      if (nueva !== firma) muestras.replaceChildren(...sinPerder.muestras.map(muestra));
      firma = nueva;
      muestras.hidden = !nueva;
      const nuevaAhogados = `${empates.cuantas} ${empates.url}`;
      if (nuevaAhogados === firmaAhogados) return;
      firmaAhogados = nuevaAhogados;
      ahogados.hidden = !empates.cuantas;
      ahogados.replaceChildren(...(empates.cuantas ? [
        `${contar(empates.cuantas, 'game', 'games')} you were winning ended in stalemate. `,
        fuera(empates.url, empates.cuantas === 1 ? 'See the game' : 'See the latest one'),
      ] : []));
    },
  };
}

export function montarFinales(nodo, usuario) {
  const vista = armar(nodo);
  const cargar = async () => {
    escribir(vista.estado, 'Looking at how your games ended…');
    if (await seguirHistoria(`finales/${usuario}`, nodo, vista.pintar)) return;
    vista.estado.hidden = false;
    vista.estado.replaceChildren('This could not load. Check that MyChess is still running. ',
      h('button', { type: 'button', class: 'texto', onclick: cargar }, 'Try again'));
  };
  cargar();
}
