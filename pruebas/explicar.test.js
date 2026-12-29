import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gananciaEnLinea, precisionDe, probabilidad } from '../lib/evaluacion.js';
import { explicarAcierto, explicarError, ideaDe } from '../lib/explicar.js';
import { recorrerLinea } from '../lib/notacion.js';

const linea = (cp, pv, mate = null) => ({ cp, mate, pv: pv.split(' ') });
const base = { numero: 30, probAntes: 60, probDespues: 20 };

test('detecta una pieza movida a una casilla atacada', () => {
  const error = explicarError({ ...base, color: 'w', antes: 'rn1qk1nr/p4pp1/p2bb2p/3NQ3/3pP3/1P6/P1P2PPP/R1B2RK1 w kq - 1 12', uci: 'e5f5', mejor: linea(0, 'e5g7 d8h4'), respuesta: linea(600, 'e6f5 e4f5') });
  assert.equal(error.tema, 'colgada');
  assert.equal(error.falla, 'Df5 pone la dama en f5, donde las negras responden Axf5. Pierdes 6 puntos de material.');
  assert.match(error.correccion, /^La mejor era Dxg7, que captura el peón de g7\./);
});

test('distingue una pieza olvidada sin defensa', () => {
  const error = explicarError({ ...base, color: 'b', antes: 'r5k1/1p3pp1/8/2Pp2qp/pP3P2/P5P1/4p1KP/4R3 b - - 1 32', uci: 'd5d4', mejor: linea(900, 'g5e7'), respuesta: linea(-300, 'f4g5') });
  assert.equal(error.tema, 'colgada');
  assert.match(error.falla, /deja la dama de g5 sin defensa/);
});

test('reconoce mates a favor y en contra', () => {
  const perdido = explicarError({ ...base, color: 'w', antes: '5Q2/8/8/8/5p1k/1P3K1P/8/8 w - - 1 50', uci: 'f8f5', mejor: linea(null, 'f8h6', 1), respuesta: { cp: 0, mate: null, pv: [] } });
  assert.equal(perdido.tema, 'mate_perdido');
  assert.equal(perdido.falla, 'Tenías mate en 1 y Df5 lo dejó ir.');
  const recibido = explicarError({ ...base, color: 'w', antes: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', uci: 'g2g4', mejor: linea(-50, 'e2e4'), respuesta: linea(null, 'd8h4', 1) });
  assert.equal(recibido.tema, 'mate_recibido');
  assert.equal(recibido.falla, 'g4 permite mate en 1, que empieza con Dh4#.');
});

test('nombra las dos piezas de una horquilla', () => {
  const error = explicarError({ ...base, color: 'w', antes: '4k3/8/8/8/2n5/8/P7/2Q3K1 w - - 0 1', uci: 'g1f1', mejor: linea(500, 'c1c4'), respuesta: linea(300, 'c4d2 f1e1 d2f3') });
  assert.equal(error.tema, 'tactica_perdida');
  const horquilla = explicarError({ ...base, color: 'w', antes: '4k3/8/8/8/3n4/8/P7/1Q4K1 w - - 0 1', uci: 'b1b7', mejor: linea(500, 'b1e4'), respuesta: linea(300, 'd4f3 g1f1 f3h2') });
  assert.ok(horquilla.castigo.length === 4);
});

test('una jugada tranquila no afirma que el rival quede mejor si conservas ventaja', () => {
  const momento = { ...base, color: 'w', antes: '4k3/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQ - 0 1', uci: 'h2h3', mejor: linea(700, 'e1g1'), respuesta: linea(-300, 'a7a6'), numero: 30, probAntes: 90 };
  assert.match(explicarError({ ...momento, probDespues: 75 }).falla, /conservas ventaja/);
  assert.match(explicarError({ ...momento, probDespues: 50 }).falla, /queda pareja/);
  assert.match(explicarError({ ...momento, probDespues: 30 }).falla, /tu rival queda mejor/);
});

test('la idea solo describe hechos del tablero', () => {
  assert.equal(ideaDe('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1'), 'enroca y conecta las torres');
  assert.equal(ideaDe('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q'), 'corona con jaque');
  assert.equal(ideaDe('4k3/8/8/P7/8/8/8/4K3 w - - 0 1', 'a5a6'), 'avanza un peón pasado');
  assert.equal(ideaDe('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1e2'), null);
});

test('explica por qué un acierto fue difícil', () => {
  const acierto = explicarAcierto({ color: 'w', antes: '5Q2/8/8/8/5p1k/1P3K1P/8/8 w - - 1 50', mejor: linea(null, 'f8h6', 1), segunda: linea(500, 'f8e7'), ventaja: 14 });
  assert.equal(acierto.texto, 'Dh6# da mate.');
  assert.match(acierto.contraste, /al menos 14 puntos.*De7\+/);
});

test('la probabilidad es simétrica y la precisión está acotada', () => {
  assert.equal(probabilidad(linea(0, 'a')), 50);
  for (const cp of [35, 180, 900]) assert.ok(Math.abs(probabilidad(linea(cp, 'a')) + probabilidad(linea(-cp, 'a')) - 100) < 1e-9);
  assert.equal(probabilidad(linea(null, 'a', 3)), 100);
  assert.equal(probabilidad(linea(null, 'a', 0)), 0);
  assert.ok(precisionDe(0) > 99.9 && precisionDe(100) === 0);
});

test('una pieza que solo se cambia no cuenta como colgada', () => {
  const error = explicarError({ ...base, color: 'w', antes: '4k3/8/8/3n4/1b3R2/2N5/PP1P4/4K3 w - - 0 1', uci: 'a2a3', mejor: linea(300, 'f4b4'), respuesta: linea(300, 'b4c3 b2c3 d5f4') });
  assert.equal(error.tema, 'tactica_recibida');
  assert.match(error.falla, /te cuesta 5 puntos/);
});

test('dice exactamente cuánto material dejaste de ganar', () => {
  const error = explicarError({ ...base, color: 'w', antes: '4k3/7p/8/3p3p/4P3/8/8/4K2R w - - 0 1', uci: 'e4d5', mejor: linea(500, 'h1h5 e8d7 h5h7'), respuesta: linea(-300, 'e8d7') });
  assert.equal(error.falla, 'Con exd5 dejaste de ganar 1 punto de material.');
});

test('una línea cortada a media captura no cuenta material que se recupera', () => {
  const fen = '3qk3/8/8/8/8/8/8/3QK3 b - - 0 1';
  assert.equal(gananciaEnLinea(fen, recorrerLinea(fen, ['d8d1']), 'w'), 0);
  assert.equal(gananciaEnLinea(fen, recorrerLinea(fen, ['d8d1', 'e1d1']), 'w'), 0);
  const suelta = '3qk3/8/8/8/8/8/8/3Q3K b - - 0 1';
  assert.equal(gananciaEnLinea(suelta, recorrerLinea(suelta, ['d8d1']), 'w'), -9);
});

test('cuenta como colgada si la recaptura existe pero el rival gana la pieza', () => {
  const error = explicarError({ ...base, color: 'w', antes: '3rk3/8/8/6b1/8/2N2N2/P2B4/7K w - - 0 1', uci: 'a2a3', mejor: linea(300, 'd2g5'), respuesta: linea(300, 'g5d2 a3a4 d2c3') });
  assert.equal(error.tema, 'colgada');
  assert.match(error.falla, /responden Axd2\+? y pierdes 3 puntos/);
});
