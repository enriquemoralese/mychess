import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Juez } from '../lib/juez.js';
import { GrupoDeMotores } from '../lib/motor.js';

const FEN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const motorFalso = (analizar) => ({ pedidos: [], adelantos: [], analizar(fen) { this.pedidos.push(fen); return analizar(fen); }, adelantar(fens) { this.adelantos.push(fens); } });

test('al preparar una posición, juzgar cualquier jugada legal ya no consulta al motor', async () => {
  const motor = motorFalso(async () => [{ cp: 0, mate: null, pv: ['e2e4'] }]);
  const juez = new Juez(motor);
  assert.equal(await juez.preparar(FEN), 6);
  const usados = motor.pedidos.length;
  await juez.preparar(FEN);
  assert.equal((await juez.juzgar(FEN, 'e2e4')).clase, 'mejor');
  assert.equal((await juez.juzgar(FEN, 'e1d1')).aceptada, true);
  assert.equal(motor.pedidos.length, usados);
});

test('una jugada claramente mala se resuelve con un vistazo y una dudosa se analiza a fondo', async () => {
  const antes = { cp: 0, mate: null, pv: ['e2e4'] };
  const nodos = [];
  const motor = { adelantar() {}, analizar: async (fen, opciones) => (fen === FEN ? [antes] : (nodos.push(opciones.nodos), [{ ...antes, cp: fen.includes('3KP3') ? 900 : 60 }])) };
  const juez = new Juez(motor);
  assert.equal((await juez.juzgar(FEN, 'e1d1')).clase, 'imprecision');
  assert.equal(nodos.length, 2);
  assert.ok(nodos[1] > nodos[0]);
  assert.equal((await juez.juzgar(FEN, 'e1d2')).clase, 'grave');
  assert.equal(nodos.length, 3);
});

test('la jugada del alumno se evalúa aunque los motores estén ocupados', () => {
  const motor = new GrupoDeMotores(0);
  const juez = new Juez(motor);
  juez.preparar(FEN).catch(() => {});
  juez.juzgar(FEN, 'e2e3').catch(() => {});
  const enCola = motor.cola.map(({ fen }) => fen);
  assert.equal(motor.ocupados.size, 2);
  assert.equal(enCola.length, 5);
  for (const fen of [FEN, '4k3/8/8/8/8/4P3/8/4K3 b - - 0 1']) assert.ok(!enCola.includes(fen));
  motor.cerrar();
  assert.equal(motor.cola.length, 0);
});

test('un fallo del motor no queda guardado', async () => {
  let caido = true;
  const juez = new Juez(motorFalso(async () => {
    if (caido) throw new Error('The engine stopped');
    return [{ cp: 0, mate: null, pv: ['e2e4'] }];
  }));
  await assert.rejects(juez.preparar(FEN), /engine stopped/);
  await assert.rejects(juez.juzgar(FEN, 'e2e4'), /engine stopped/);
  caido = false;
  assert.equal((await juez.juzgar(FEN, 'e2e4')).clase, 'mejor');
});

test('una pérdida que el vistazo exagera se confirma a fondo', async () => {
  const linea = (cp) => [{ cp, mate: null, pv: ['e2e4'] }];
  const motor = { adelantar() {}, analizar: async (fen, { nodos }) => linea(fen === FEN ? 0 : nodos < 100_000 ? 640 : 130) };
  assert.equal((await new Juez(motor).juzgar(FEN, 'e1d1')).clase, 'error');
});
