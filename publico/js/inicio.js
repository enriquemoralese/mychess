import { retratoBuscado } from './cuenta.js';
import { api, avisar, enlace, h } from './dom.js';
import { LICHESS, sitioDe } from './sitio.js';
import { animarInicio } from './portada.js';
import { Tablero } from './tablero.js';

export async function verInicio(vista, { ir }) {
  const tablero = new Tablero({ etiqueta: 'Famous games, move by move' });
  const pie = h('p', { class: 'pie-tablero' });
  const error = h('p', { class: 'error', role: 'alert' });
  const entrada = h('input', { id: 'usuario', name: 'usuario', required: true, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'your username', pattern: '[A-Za-z0-9_\\-]{2,30}', title: '2 to 30 letters, numbers, hyphens or underscores' });
  const sitios = h('div', { class: 'sitios', role: 'radiogroup', 'aria-label': 'Where do you play?' }, [['', 'Chess.com'], [LICHESS, 'Lichess']].map(([valor, texto], i) => h('label', {}, h('input', { type: 'radio', name: 'sitio', value: valor, checked: i === 0, onchange: () => entrada.focus() }), texto)));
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
        const usuario = entrada.value.trim().toLowerCase() + sitios.querySelector(':checked').value;
        if (archivo.files[0]?.size > 5_000_000) throw new Error('That file is over 5 MB. Split it and import it in parts.');
        const pgn = archivo.files[0] ? await archivo.files[0].text() : null;
        await api('analizar', { usuario, limite: Number(limite.value), pgn });
        ir(`/start/${usuario}`);
      } catch (fallo) {
        error.textContent = fallo.message;
        boton.disabled = false;
      }
    },
  },
  h('div', { class: 'entrada-titulo' }, h('label', { for: 'usuario' }, 'Your username'), sitios), entrada, boton, error,
  h('details', { class: 'mas' }, h('summary', {}, 'More options'),
    h('div', { class: 'opciones' }, h('label', { for: 'limite', class: 'oculto' }, 'How many games'), limite, h('label', { class: 'archivo' }, archivo, nombre))));
  const recientes = h('div', { class: 'recientes' });
  vista.replaceChildren(h('section', { class: 'inicio' },
    h('div', { class: 'inicio-texto' },
      h('h1', {}, 'MyChess'),
      h('p', { class: 'lema' }, 'Stop losing the same way.'),
      formulario, recientes),
    h('div', { class: 'inicio-tablero' }, tablero.nodo, pie)));
  animarInicio(tablero, pie);
  entrada.focus();
  const usuarios = await api('usuarios').catch((fallo) => (avisar(fallo.message), []));
  if (usuarios.length) recientes.append(h('span', { class: 'tenue' }, 'Back to'), ...usuarios.map((usuario) => enlace(`/panel/${usuario}`, { class: 'reciente' }, retratoBuscado(usuario, 'chico'), h('span', {}, sitioDe(usuario).nombre), usuario.endsWith(LICHESS) && h('span', { class: 'tenue' }, 'Lichess'))));
}
