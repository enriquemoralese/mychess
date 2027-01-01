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
  nivel.gain.setValueAtTime(0.0001, inicio);
  nivel.gain.exponentialRampToValueAtTime(volumen, inicio + 0.002);
  nivel.gain.exponentialRampToValueAtTime(0.0001, inicio + dura);
  nivel.connect(salida);
  return nivel;
}

function golpe(destino, inicio, { tono, brillo, volumen, dura }) {
  const madera = destino.createOscillator();
  madera.frequency.setValueAtTime(tono * 1.7, inicio);
  madera.frequency.exponentialRampToValueAtTime(tono, inicio + dura * 0.4);
  madera.connect(envolver(destino, inicio, volumen, dura));
  madera.start(inicio);
  madera.stop(inicio + dura);
  const roce = destino.createBufferSource();
  roce.buffer = ruido;
  const filtro = destino.createBiquadFilter();
  filtro.type = 'bandpass';
  filtro.frequency.value = brillo;
  filtro.Q.value = 1.1;
  roce.connect(filtro).connect(envolver(destino, inicio, volumen * 0.9, dura * 0.45));
  roce.start(inicio);
  roce.stop(inicio + dura);
}

function zumbar(destino, inicio) {
  const filtro = destino.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.frequency.value = 1100;
  for (const pulso of [0, 0.13]) filtro.connect(envolver(destino, inicio + pulso, 0.2, 0.16));
  for (const tono of [118, 125]) {
    const sierra = destino.createOscillator();
    sierra.type = 'sawtooth';
    sierra.frequency.value = tono;
    sierra.connect(filtro);
    sierra.start(inicio);
    sierra.stop(inicio + 0.3);
  }
}

const SONIDOS = {
  mueve: (destino, inicio) => golpe(destino, inicio, { tono: 210, brillo: 1500, volumen: 2.7, dura: 0.19 }),
  captura: (destino, inicio) => {
    golpe(destino, inicio, { tono: 330, brillo: 3200, volumen: 1.3, dura: 0.1 });
    golpe(destino, inicio + 0.035, { tono: 150, brillo: 1100, volumen: 2, dura: 0.24 });
  },
  zumbido: zumbar,
};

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
