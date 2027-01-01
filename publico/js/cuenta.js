import { api, enlace, h, plural } from './dom.js';
import { hito } from './frases.js';
import { seguirHistoria } from './historia.js';
import { sitioDe } from './sitio.js';

const RITMOS = { bala: 'bullet', blitz: 'blitz', 'rápida': 'rapid', 'clásica': 'classical', diaria: 'daily' };
const mesYAnio = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const guardadas = new Map();

export function lineaCuenta({ titulo, liga, desde }, sitio = 'Chess.com') {
  const partes = [titulo, liga && `${liga} league`].filter(Boolean);
  if (desde) partes.push(`on ${sitio} since ${mesYAnio.format(desde)}`);
  else if (partes.length) partes.push(`on ${sitio}`);
  return partes.join(', ');
}

export function fraseMejor(mejor, ritmo, rating) {
  if (!mejor || !rating) return null;
  if (rating >= mejor.tope) return { logro: true, texto: `${rating} is your best ${RITMOS[ritmo]} rating yet. Great work.` };
  if (rating >= mejor.rating) return null;
  return { logro: false, texto: `Your best ${RITMOS[ritmo]} rating is ${mejor.rating}. You can get back there.` };
}

function conCuenta(usuario, pintar) {
  const clave = usuario.toLowerCase();
  const previa = guardadas.get(clave);
  if (previa) pintar(previa);
  return api(`cuenta/${encodeURIComponent(clave)}`).catch(() => null).then((cuenta) => {
    if (cuenta) guardadas.set(clave, cuenta);
    if (cuenta || !previa) pintar(cuenta);
  });
}

function ponerFoto(marco, usuario, alFallar) {
  marco.querySelector('img')?.remove();
  marco.append(h('img', {
    src: `/foto/${encodeURIComponent(usuario.toLowerCase())}`,
    alt: '',
    onload: () => marco.classList.add('con-foto'),
    onerror: (evento) => {
      evento.target.remove();
      alFallar?.();
    },
  }));
}

export function retrato(usuario, clase = '', alFallar) {
  const marco = h('span', { class: `retrato ${clase}`, 'aria-hidden': 'true' }, usuario.slice(0, 1).toUpperCase());
  ponerFoto(marco, usuario, alFallar);
  return marco;
}

export function retratoBuscado(usuario, clase) {
  const marco = retrato(usuario, clase, () => conCuenta(usuario, (cuenta) => cuenta?.foto && ponerFoto(marco, usuario)));
  return marco;
}

const cifra = (valor, nombre, ayuda) => h('div', { title: ayuda }, h('dd', {}, String(valor)), h('dt', {}, nombre));

export function cabecera(usuario, panel) {
  const foto = retrato(usuario, 'grande');
  const linea = h('p', { class: 'de-cuenta tenue' });
  conCuenta(usuario, (cuenta) => {
    if (!cuenta) return;
    linea.textContent = lineaCuenta(cuenta, sitioDe(usuario).sitio);
    if (cuenta.foto && !foto.classList.contains('con-foto')) ponerFoto(foto, usuario);
  });
  return h('section', { class: 'cabecera' },
    h('div', { class: 'identidad' }, foto, h('div', {}, h('h1', {}, panel.usuario), linea)),
    h('dl', { class: 'cifras' },
      cifra(panel.rating ?? 'No data', `${RITMOS[panel.ritmo]} rating`),
      cifra(`${panel.marca.ganadas}–${panel.marca.tablas}–${panel.marca.perdidas}`, `won, drawn, lost in ${plural(panel.partidas.length, 'game', 'games')}`),
      cifra(panel.precision, 'accuracy', 'Our own 0 to 100 scale. It usually runs higher than Chess.com.'),
      cifra(panel.repaso.resueltos, `mistakes solved, next goal ${hito(panel.repaso.resueltos, panel.repaso.total)}`, `Solved on the first try, out of ${panel.repaso.total}. You have mastered ${panel.repaso.dominados}.`)),
    panel.repaso.pendientes > 0 && enlace(`/review/${usuario}`, { class: 'secundario' }, `Review ${plural(panel.repaso.pendientes, 'mistake', 'mistakes')}`));
}

export function montarMejorRating(nodo, usuario, ritmo, rating) {
  seguirHistoria(`mejores/${usuario}`, nodo, ({ avance, mejores }) => {
    const frase = avance.completo && fraseMejor(mejores[ritmo], ritmo, rating);
    nodo.replaceChildren(...(frase ? [h('p', { class: `mejor-rating${frase.logro ? ' logro' : ''}` }, frase.texto)] : []));
  });
}
