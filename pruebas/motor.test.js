import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Juez } from '../lib/juez.js';
import { GrupoDeMotores, leerInfo } from '../lib/motor.js';

const motor = new GrupoDeMotores(1);
after(() => motor.cerrar());
const MATE = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';

test('lee las líneas del motor y descarta cotas', () => {
  assert.deepEqual(leerInfo('info depth 9 multipv 2 score cp -31 nodes 5 pv e2e4 e7e5'), { orden: 2, linea: { cp: -31, mate: null, pv: ['e2e4', 'e7e5'] } });
  assert.equal(leerInfo('info depth 9 score cp 21 upperbound nodes 5 pv e2e4'), null);
  assert.equal(leerInfo('info string hola'), null);
});

test('encuentra mate en uno y reconoce posiciones terminadas', async () => {
  const [[mejor], [terminada]] = await Promise.all([motor.analizar(MATE, { nodos: 5000 }), motor.analizar('R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1', { nodos: 5000 })]);
  assert.equal(mejor.mate, 1);
  assert.equal(mejor.pv[0], 'a1a8');
  assert.equal(terminada.mate, 0);
});

test('juzga la jugada del alumno', async () => {
  const juez = new Juez(motor);
  const { aceptada, clase } = await juez.juzgar(MATE, 'a1a8');
  assert.deepEqual([aceptada, clase], [true, 'mejor']);
  assert.equal((await juez.juzgar('4k3/8/8/3q4/8/8/3Q4/4K3 w - - 0 1', 'e1f1')).aceptada, false);
});

test('se recupera si el proceso muere a medio análisis', async () => {
  const pendiente = motor.analizar(MATE.replace('R5K1', 'R4QK1'), { nodos: 50_000_000 });
  const caida = assert.rejects(pendiente, /engine stopped/);
  [...motor.ocupados][0].proceso.kill('SIGKILL');
  await caida;
  assert.equal((await motor.analizar(MATE, { nodos: 5000 }))[0].mate, 1);
});
