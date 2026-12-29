import { pausa } from './dom.js';

const PIEZAS = { R: 'rey', D: 'dama', T: 'torre', A: 'alfil', C: 'caballo' };
const CLAVE = 'rook-voz';
const PREFERIDAS = ['Paulina', 'Mónica', 'Google español'];

let muda = localStorage.getItem(CLAVE) === 'no';
let actual = 0;

export const conVoz = () => !muda && 'speechSynthesis' in window;

export function alternarVoz() {
  muda = !muda;
  localStorage.setItem(CLAVE, muda ? 'no' : 'si');
  if (muda) callar();
  return !muda;
}

export function callar() {
  actual += 1;
  window.speechSynthesis?.cancel();
}

export function pronunciar(texto) {
  return texto
    .replace(/O-O-O/g, 'enroque largo')
    .replace(/O-O/g, 'enroque corto')
    .replace(/(?<![\wáéíóúñ])([RDTAC])?([a-h]?[1-8]?)(x?)([a-h])([1-8])(=[DTAC])?([+#])?(?![\wáéíóúñ])/g, (_, letra, origen, captura, columna, fila, corona, signo) =>
      [
        letra && PIEZAS[letra], origen && [...origen].join(' '), captura && 'captura en', columna, fila,
        corona && `corona ${PIEZAS[corona[1]]}`, signo === '+' && 'jaque', signo === '#' && 'mate',
      ].filter(Boolean).join(' '));
}

function elegirVoz() {
  const voces = speechSynthesis.getVoices().filter(({ lang }) => lang.startsWith('es'));
  for (const nombre of PREFERIDAS) {
    const voz = voces.find(({ name }) => name.startsWith(nombre));
    if (voz) return voz;
  }
  return voces.find(({ lang }) => lang === 'es-MX') ?? voces[0] ?? null;
}

export function decir(texto) {
  callar();
  if (!conVoz()) return pausa(Math.min(3500, 600 + texto.length * 25));
  const turno = actual;
  return new Promise((resolver) => {
    const frase = new SpeechSynthesisUtterance(pronunciar(texto));
    frase.lang = 'es-MX';
    frase.voice = elegirVoz();
    frase.rate = 1.05;
    const limite = setTimeout(resolver, 2500 + texto.length * 110);
    const terminar = () => {
      clearTimeout(limite);
      resolver();
    };
    frase.onend = terminar;
    frase.onerror = terminar;
    if (turno === actual) speechSynthesis.speak(frase);
    else terminar();
  });
}
