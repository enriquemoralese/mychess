import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem: () => {} }, configurable: true });
const { pronunciar } = await import('../publico/js/voz.js');

test('lee la notación en voz alta', () => {
  assert.equal(pronunciar('Qf5 puts your queen on f5'), 'queen f 5 puts your queen on f 5');
  assert.equal(pronunciar('Rxe6+'), 'rook takes e 6 check');
  assert.equal(pronunciar('a8=Q#'), 'a 8 promotes to queen mate');
  assert.equal(pronunciar('Nbd7'), 'knight b d 7');
  assert.equal(pronunciar('O-O-O and O-O'), 'castles queenside and castles kingside');
  assert.equal(pronunciar('O-O-O+'), 'castles queenside check');
  assert.equal(pronunciar('It costs you 14 points'), 'It costs you 14 points');
});
