import { api, avisar, h, pausa, plural } from './dom.js';
import { sitioDe } from './sitio.js';

const TRABAJANDO = new Set(['descargando', 'analizando']);
const DESCANSO_MS = 120_000;
const CONSULTA_MS = 700;
const REPOSO = 'Check for new games';
export const EN_CURSO = 'I am already checking your games.';

export const trabajando = ({ etapa }) => TRABAJANDO.has(etapa);
export const tocaRevisar = (estado, ahora = Date.now()) => !trabajando(estado) && ahora - (estado.terminado ?? 0) > DESCANSO_MS;

export function progreso({ etapa, nuevas = 0, total = 0, hechas = 0 }, sitio = 'Chess.com') {
  if (etapa !== 'analizando' || !nuevas) return `Checking ${sitio}`;
  return `Reading new game ${Math.min(nuevas, hechas - (total - nuevas) + 1)} of ${nuevas}`;
}

export function vigilarPartidas(usuario, { alSalir, alLlegar }) {
  const texto = h('span', {}, REPOSO);
  const boton = h('button', { type: 'button', class: 'novedades', title: REPOSO, onclick: () => revisar(true) },
    h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5' })), texto);
  let ocupado = false;
  let activo = true;

  async function seguir() {
    for (;;) {
      const estado = await api(`estado/${usuario}`);
      if (!activo || !trabajando(estado)) return estado;
      texto.textContent = progreso(estado, sitioDe(usuario).sitio);
      await pausa(CONSULTA_MS);
    }
  }

  async function revisar(pedido) {
    if (ocupado) {
      if (pedido) avisar(EN_CURSO);
      return;
    }
    ocupado = true;
    boton.setAttribute('aria-busy', 'true');
    try {
      const previo = await api(`estado/${usuario}`);
      if (!pedido && !trabajando(previo) && !tocaRevisar(previo)) return;
      if (!trabajando(previo)) await api('analizar', { usuario });
      const { etapa, error, nuevas } = await seguir();
      if (!activo) return;
      if (etapa === 'error') throw new Error(error);
      if (nuevas) await alLlegar();
      if (nuevas) avisar(`${plural(nuevas, 'new game', 'new games')} added.`);
      else if (pedido) avisar('You are up to date.');
    } catch (fallo) {
      if (pedido && activo) avisar(fallo.message);
    } finally {
      ocupado = false;
      boton.removeAttribute('aria-busy');
      texto.textContent = REPOSO;
    }
  }

  const alVolver = () => document.visibilityState === 'visible' && revisar(false);
  document.addEventListener('visibilitychange', alVolver);
  alSalir(() => {
    activo = false;
    document.removeEventListener('visibilitychange', alVolver);
  });
  document.getElementById('barra').append(boton);
  revisar(false);
  return () => revisar(true);
}
