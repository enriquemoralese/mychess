import { pausa } from './dom.js';

const PIEZAS = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const CLAVE = 'rook-voz';
const PREFERIDAS = ['Samantha', 'Ava', 'Google US English'];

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
    .replace(/(O-O(?:-O)?)([+#])/g, (_, enroque, signo) => `${enroque} ${signo === '+' ? 'check' : 'mate'}`)
    .replace(/O-O-O/g, 'castles queenside')
    .replace(/O-O/g, 'castles kingside')
    .replace(/(?<![\w])([KQRBN])?([a-h]?[1-8]?)(x?)([a-h])([1-8])(=[QRBN])?([+#])?(?![\w])/g, (_, letra, origen, captura, columna, fila, corona, signo) =>
      [
        letra && PIEZAS[letra], origen && [...origen].join(' '), captura && 'takes', columna, fila,
        corona && `promotes to ${PIEZAS[corona[1]]}`, signo === '+' && 'check', signo === '#' && 'mate',
      ].filter(Boolean).join(' '));
}

function elegirVoz() {
  const voces = speechSynthesis.getVoices().filter(({ lang }) => lang.startsWith('en'));
  for (const nombre of PREFERIDAS) {
    const voz = voces.find(({ name }) => name.startsWith(nombre));
    if (voz) return voz;
  }
  return voces.find(({ lang }) => lang === 'en-US') ?? voces[0] ?? null;
}

export function decir(texto) {
  callar();
  if (!conVoz()) return pausa(Math.min(3500, 600 + texto.length * 25));
  const turno = actual;
  return new Promise((resolver) => {
    const frase = new SpeechSynthesisUtterance(pronunciar(texto));
    frase.lang = 'en-US';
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
