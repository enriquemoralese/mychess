import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Chess } from 'chess.js';

test('los golpes suenan a madera: resonancias de tono fijo que se apagan pronto', async () => {
  const codigo = await readFile(new URL('../publico/js/sonido.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /frequency\.\w*(?:Ramp|setTarget)\w*/, 'un tono que se desliza suena a láser');
  const madera = JSON.parse(codigo.match(/const MADERA = (\[\[.*\]\]);/)[1]);
  assert.ok(madera.length >= 3);
  for (const [, , apagado] of madera) assert.ok(apagado <= 0.03);
});

test('mover, comer y dar jaque tienen cada uno su sonido', async () => {
  const codigo = await readFile(new URL('../publico/js/sonido.js', import.meta.url), 'utf8');
  for (const nombre of ['mueve', 'captura', 'jaque', 'zumbido']) assert.match(codigo, new RegExp(`^ {2}${nombre}:`, 'm'));
  const fuente = codigo.match(/export const sonidoDe = (.*);/)[1];
  const sonidoDe = new Function('Chess', `return ${fuente}`)(Chess);
  const jaque = '4k3/8/8/8/8/8/8/4RK2 b - - 0 1';
  assert.equal(sonidoDe(jaque, false), 'jaque');
  assert.equal(sonidoDe(jaque, true), 'jaque');
  assert.equal(sonidoDe(new Chess().fen(), true), 'captura');
  assert.equal(sonidoDe(new Chess().fen(), false), 'mueve');
});

test('todo volumen programado arranca en silencio: un nodo nuevo vale 1 hasta su primer evento', async () => {
  const codigo = await readFile(new URL('../publico/js/sonido.js', import.meta.url), 'utf8');
  for (const nombre of ['envolver', 'zumbar']) {
    const cuerpo = codigo.slice(codigo.indexOf(`function ${nombre}(`)).split('\n}')[0];
    assert.match(cuerpo, /nivel\.gain\.value = 0;/, nombre);
  }
});
