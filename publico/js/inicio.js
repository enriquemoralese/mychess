import { api, avisar, enlace, h, pausa } from './dom.js';
import { Tablero } from './tablero.js';

const DEMO = {
  fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
  uci: 'f3f7',
};

export async function verInicio(vista, { ir }) {
  const tablero = new Tablero({ etiqueta: 'Scholar\'s mate' });
  const error = h('p', { class: 'error', role: 'alert' });
  const entrada = h('input', { id: 'usuario', name: 'usuario', required: true, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'your username', pattern: '[A-Za-z0-9_\\-]{2,30}', title: '2 to 30 letters, numbers, hyphens or underscores' });
  const limite = h('select', { id: 'limite', name: 'limite' }, [15, 30, 60, 100].map((n) => h('option', { value: n, selected: n === 30 }, `${n} games`)));
  const archivo = h('input', { type: 'file', id: 'pgn', accept: '.pgn,text/plain', onchange: () => { nombre.textContent = archivo.files[0]?.name ?? 'Import a PGN file'; } });
  const nombre = h('span', {}, 'Import a PGN file');
  const boton = h('button', { class: 'principal' }, 'Analyze my games');
  const formulario = h('form', {
    class: 'entrada',
    onsubmit: async (evento) => {
      evento.preventDefault();
      error.textContent = '';
      boton.disabled = true;
      try {
        const usuario = entrada.value.trim();
        if (archivo.files[0]?.size > 5_000_000) throw new Error('That file is over 5 MB. Split it and import it in parts.');
        const pgn = archivo.files[0] ? await archivo.files[0].text() : null;
        await api('analizar', { usuario, limite: Number(limite.value), pgn });
        ir(`/panel/${usuario.toLowerCase()}`);
      } catch (fallo) {
        error.textContent = fallo.message;
        boton.disabled = false;
      }
    },
  },
  h('label', { for: 'usuario' }, 'Chess.com username'), entrada,
  h('div', { class: 'opciones' }, h('label', { for: 'limite', class: 'oculto' }, 'How many games'), limite, h('label', { class: 'archivo' }, archivo, nombre)),
  boton, error);
  const recientes = h('div', { class: 'recientes' });
  vista.replaceChildren(h('section', { class: 'inicio' },
    h('div', { class: 'inicio-texto' },
      h('h1', {}, 'Rook'),
      h('p', { class: 'lema' }, 'Stop losing the same way.'),
      formulario, recientes),
    h('div', { class: 'inicio-tablero' }, tablero.nodo)));
  tablero.poner(DEMO.fen);
  pausa(500).then(() => tablero.nodo.isConnected && tablero.fantasma(DEMO.uci));
  entrada.focus();
  const usuarios = await api('usuarios').catch((fallo) => (avisar(fallo.message), []));
  if (usuarios.length) recientes.append(h('span', { class: 'tenue' }, 'Back to'), ...usuarios.map((usuario) => enlace(`/panel/${usuario}`, {}, usuario)));
}
