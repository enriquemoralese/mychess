const SVG = 'http://www.w3.org/2000/svg';
const DE_SVG = new Set(['svg', 'path', 'circle', 'line', 'g', 'rect', 'text', 'polyline', 'title', 'clipPath']);

export function h(etiqueta, atributos = {}, ...hijos) {
  const nodo = DE_SVG.has(etiqueta) ? document.createElementNS(SVG, etiqueta) : document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos ?? {})) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (clave === 'style') nodo.style.cssText = valor;
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  }
  nodo.append(...hijos.flat(3).filter((hijo) => hijo !== null && hijo !== undefined && hijo !== false));
  return nodo;
}

export const enlace = (ruta, atributos, ...hijos) => h('a', { href: ruta, 'data-ruta': true, ...atributos }, ...hijos);

const formatoFecha = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
export const fecha = (milisegundos) => (milisegundos ? formatoFecha.format(milisegundos) : 'No date');
export const plural = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;
export const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));
export const tiempoDeLectura = (texto) => pausa(Math.min(5000, 800 + texto.length * 35));

export function alFlechear(mover) {
  const teclas = (evento) => {
    const sentido = { ArrowLeft: -1, ArrowRight: 1 }[evento.key];
    if (!sentido || evento.metaKey || evento.ctrlKey || evento.altKey || evento.target.closest?.('input, select, textarea, .lienzo')) return;
    evento.preventDefault();
    mover(sentido);
  };
  document.addEventListener('keydown', teclas);
  return () => document.removeEventListener('keydown', teclas);
}

let ocultar;
export function avisar(mensaje) {
  const aviso = document.getElementById('aviso');
  aviso.textContent = mensaje;
  aviso.classList.add('visible');
  clearTimeout(ocultar);
  ocultar = setTimeout(() => aviso.classList.remove('visible'), 5000);
}

export async function api(ruta, cuerpo) {
  let respuesta;
  try {
    respuesta = await fetch(`/api/${ruta}`, cuerpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new Error('Rook isn\'t responding. Check that it is still running in the terminal.');
  }
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error);
  return datos;
}
