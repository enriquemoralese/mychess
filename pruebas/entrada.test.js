import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { CASTIGO, retadorDe } from '../lib/bots.js';
import { encaminar } from '../lib/mision.js';
import { TEMAS } from '../lib/temas.js';
import { RETO, VEREDICTO, diagnostico, fraseReto, presentar } from '../publico/js/frases.js';

const leer = (archivo) => readFile(new URL(`../publico/js/${archivo}`, import.meta.url), 'utf8');

test('cada tema tiene un veredicto corto', () => {
  assert.deepEqual(Object.keys(VEREDICTO).toSorted(), Object.keys(TEMAS).toSorted());
  for (const frase of Object.values(VEREDICTO)) assert.ok(frase.split(' ').length <= 6, frase);
});

test('a quien ya corrigió su error no se le dice que es lo que más le cuesta', () => {
  const base = { tema: 'colgada', titulo: 'Stop hanging pieces', regla: 'Look twice.', dato: null, derrotas: 4, revisadas: 30, total: 5, racha: 5 };
  const superada = diagnostico({ ...base, etapa: 'lograda', decisivas: 0 });
  assert.deepEqual([superada.titulo, superada.porque], ['Stop hanging pieces', null]);
  assert.match(superada.consejo, /^5 clean games in a row/);
  assert.equal(diagnostico({ ...base, etapa: 'practica', decisivas: 0 }).porque, 'It cost you the most in your last 30 games.');
  assert.equal(diagnostico({ ...base, etapa: 'juego', decisivas: 3 }).titulo, VEREDICTO.colgada);
  assert.equal(diagnostico({ ...base, etapa: 'juego', decisivas: 3 }).consejo, 'Look twice.');
});

test('el peón presenta a cada némesis en 12 palabras o menos', () => {
  assert.equal(presentar(CASTIGO.colgada), 'Meet The Thief. Takes every piece you leave loose.');
  for (const bot of Object.values(CASTIGO)) assert.ok(presentar(bot).split(' ').length <= 12, bot.nombre);
});

test('el diagnóstico solo presenta al bot que castiga ese mismo error', () => {
  const base = { ultima: null, revisadas: new Set(), contraBots: [], desde: null };
  const con = (tema, etapa) => encaminar({ tema, etapa }, { ...base, retador: retadorDe(tema) }).nemesis;
  assert.equal(con('colgada', 'practica'), 'The Thief');
  assert.equal(con('colgada', 'lograda'), 'The Thief');
  assert.equal(con('final', 'practica'), null);
});

test('el reto cuenta las jugadas limpias y recuerda la mejor marca', () => {
  assert.equal(fraseReto({ limpias: 0 }), `0 of ${RETO} moves without a blunder`);
  assert.equal(fraseReto({ limpias: 3, marca: 9 }), `3 of ${RETO} moves without a blunder. Your best: 9`);
  assert.equal(fraseReto({ limpias: 9, marca: 9 }), `9 of ${RETO} moves without a blunder`);
});

test('la portada lleva al diagnóstico y de ahí al reto', async () => {
  assert.match(await leer('inicio.js'), /ir\(`\/start\//);
  assert.match(await leer('app.js'), /start: verEntrada/);
  assert.match(await leer('entrada.js'), /weakness\?challenge=1/);
});

test('un error termina el reto sin guardar una derrota contra el bot', async () => {
  const codigo = await leer('bots.js');
  const caer = codigo.slice(codigo.indexOf('function caer('), codigo.indexOf('function superar('));
  assert.ok(caer.length > 0);
  assert.doesNotMatch(caer, /cerrar\(|resultado\/\$/);
  const turno = codigo.slice(codigo.indexOf('if (reto) {'), codigo.indexOf('const fueraDePlan'));
  assert.match(turno, /resultado\.fin === contrario\) return void caer/);
});
