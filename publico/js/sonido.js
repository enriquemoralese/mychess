import { Chess } from '/chess.js';
import { h } from './dom.js';

const GUARDADO = 'mychess-sonido';
const VOLUMEN = 0.5;
let contexto = null;
let salida = null;
let ruido = null;

const conSonido = () => localStorage.getItem(GUARDADO) !== 'no';
const ponerSonido = (activo) => localStorage.setItem(GUARDADO, activo ? 'si' : 'no');

function preparar(destino) {
  const compresor = destino.createDynamicsCompressor();
  salida = destino.createGain();
  salida.gain.value = VOLUMEN;
  salida.connect(compresor).connect(destino.destination);
  ruido = destino.createBuffer(1, destino.sampleRate / 4, destino.sampleRate);
  const muestras = ruido.getChannelData(0);
  for (let i = 0; i < muestras.length; i += 1) muestras[i] = Math.random() * 2 - 1;
}

function despertar() {
  if (!contexto) {
    contexto = new AudioContext();
    preparar(contexto);
  }
  if (contexto.state === 'suspended') contexto.resume();
}

function envolver(destino, inicio, volumen, dura) {
  const nivel = destino.createGain();
  nivel.gain.value = 0;
  nivel.gain.setValueAtTime(0.0001, inicio);
  nivel.gain.exponentialRampToValueAtTime(volumen, inicio + 0.002);
  nivel.gain.exponentialRampToValueAtTime(0.0001, inicio + dura);
  nivel.connect(salida);
  return nivel;
}

function vibrar(destino, inicio, tono, volumen, apagado) {
  const nivel = destino.createGain();
  nivel.gain.setValueAtTime(0, inicio);
  nivel.gain.linearRampToValueAtTime(volumen, inicio + 0.0012);
  nivel.gain.setTargetAtTime(0, inicio + 0.0012, apagado);
  nivel.connect(salida);
  const onda = destino.createOscillator();
  onda.frequency.value = tono;
  onda.connect(nivel);
  onda.start(inicio);
  onda.stop(inicio + apagado * 9);
}

function rozar(destino, inicio, volumen, tope) {
  const filtro = destino.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.frequency.value = tope;
  filtro.Q.value = 0.3;
  const roce = destino.createBufferSource();
  roce.buffer = ruido;
  roce.connect(filtro).connect(envolver(destino, inicio, volumen, 0.022));
  roce.start(inicio, Math.random() * 0.2, 0.03);
}

const MADERA = [[1, 1, 0.026], [2.32, 0.62, 0.016], [4.25, 0.3, 0.009], [6.63, 0.12, 0.005]];

function golpe(destino, inicio, { tono, volumen, tope, largo = 1 }) {
  const natural = tono * (0.97 + Math.random() * 0.06);
  for (const [razon, parte, apagado] of MADERA) vibrar(destino, inicio, natural * razon, volumen * parte, apagado * largo);
  rozar(destino, inicio, volumen * 0.9, tope);
}

function zumbar(destino, inicio) {
  const filtro = destino.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.frequency.value = 620;
  const nivel = destino.createGain();
  nivel.gain.value = 0;
  for (const pulso of [inicio, inicio + 0.12]) {
    nivel.gain.setValueAtTime(0, pulso);
    nivel.gain.linearRampToValueAtTime(0.7, pulso + 0.006);
    nivel.gain.setValueAtTime(0.7, pulso + 0.07);
    nivel.gain.linearRampToValueAtTime(0, pulso + 0.095);
  }
  filtro.connect(nivel).connect(salida);
  const onda = destino.createOscillator();
  onda.type = 'square';
  onda.frequency.value = 138;
  onda.connect(filtro);
  onda.start(inicio);
  onda.stop(inicio + 0.24);
}

const SONIDOS = {
  mueve: (destino, inicio) => golpe(destino, inicio, { tono: 205, volumen: 1.6, tope: 1500 }),
  captura: (destino, inicio) => {
    golpe(destino, inicio, { tono: 390, volumen: 0.5, tope: 2400 });
    golpe(destino, inicio + 0.055, { tono: 165, volumen: 1.1, tope: 1300 });
  },
  jaque: (destino, inicio) => {
    golpe(destino, inicio, { tono: 205, volumen: 1.2, tope: 1500 });
    golpe(destino, inicio + 0.085, { tono: 540, volumen: 0.7, tope: 2600, largo: 1.5 });
  },
  zumbido: zumbar,
};

export const sonidoDe = (fen, captura) => (new Chess(fen).inCheck() ? 'jaque' : captura ? 'captura' : 'mueve');

export function sonar(nombre, espera = 0) {
  if (contexto?.state !== 'running' || !conSonido()) return;
  SONIDOS[nombre](contexto, contexto.currentTime + espera);
}

export function escucharPrimerGesto() {
  for (const gesto of ['pointerdown', 'keydown']) addEventListener(gesto, despertar, { capture: true });
}

const ONDAS = { true: 'M15.5 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11', false: 'M15.500 9.500l5 5M20.500 9.500l-5 5' };

export function botonSonido() {
  const ondas = h('path', {});
  const boton = h('button', { type: 'button', class: 'sonido', onclick: () => {
    ponerSonido(!conSonido());
    pintar();
    sonar('mueve');
  } }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { class: 'bocina', d: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4z' }), ondas));
  const pintar = () => {
    const activo = conSonido();
    ondas.setAttribute('d', ONDAS[activo]);
    boton.title = activo ? 'Turn sounds off' : 'Turn sounds on';
    boton.setAttribute('aria-label', boton.title);
  };
  pintar();
  return boton;
}
