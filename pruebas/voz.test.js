import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem: () => {} }, configurable: true });
const { pronunciar } = await import('../publico/js/voz.js');

test('lee la notación en voz alta', () => {
  assert.equal(pronunciar('Df5 pone la dama en f5'), 'dama f 5 pone la dama en f 5');
  assert.equal(pronunciar('Txe6+'), 'torre captura en e 6 jaque');
  assert.equal(pronunciar('a8=D#'), 'a 8 corona dama mate');
  assert.equal(pronunciar('Cbd7'), 'caballo b d 7');
  assert.equal(pronunciar('O-O-O y O-O'), 'enroque largo y enroque corto');
  assert.equal(pronunciar('Te cuesta 14 puntos'), 'Te cuesta 14 puntos');
});
