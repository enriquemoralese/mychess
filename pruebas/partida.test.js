import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leerControl, leerPartida, nombreApertura, ritmoPorControl, segundosDe, separarPgn } from '../lib/partida.js';

const pgn = (extra = '', jugadas = '1. e4 {[%clk 0:02:58.5]} e5 {[%clk 0:03:01]} 2. Nf3 {[%clk 0:02:50]} Nc6 {[%clk 0:02:59]} 3. Bb5 {[%clk 0:02:49]} a6 {[%clk 0:02:58]} 4. Ba4 {[%clk 0:02:48]} Nf6 {[%clk 0:02:57]} 5. O-O {[%clk 0:02:47]} Be7 {[%clk 0:02:56]}') =>
  `[White "Ana"]\n[Black "Beto"]\n[Result "1-0"]\n[WhiteElo "1500"]\n[BlackElo "1400"]\n[UTCDate "2026.12.01"]\n[UTCTime "10:00:00"]\n${extra}\n\n${jugadas} 1-0`;

test('lee la partida desde el lado de quien la jugó', () => {
  const blancas = leerPartida({ pgn: pgn(), time_control: '180+2' }, 'ana');
  const negras = leerPartida({ pgn: pgn(), time_control: '180+2' }, 'BETO');
  assert.deepEqual([blancas.color, blancas.rival, blancas.rating, blancas.resultado], ['w', 'Beto', 1500, 1]);
  assert.deepEqual([negras.color, negras.rival, negras.rating, negras.resultado], ['b', 'Ana', 1400, 0]);
});

test('calcula el tiempo gastado con incremento', () => {
  const { jugadas } = leerPartida({ pgn: pgn(), time_control: '180+2' }, 'ana');
  assert.equal(jugadas[0].reloj, 180);
  assert.equal(jugadas[0].gastado, 3.5);
  assert.equal(jugadas[2].reloj, 178.5);
  assert.equal(jugadas[2].gastado, 10.5);
});

test('una partida diaria no reporta reloj', () => {
  const partida = leerPartida({ pgn: pgn(), time_control: '1/86400', time_class: 'daily' }, 'ana');
  assert.equal(partida.ritmo, 'diaria');
  assert.ok(partida.jugadas.every(({ reloj, gastado }) => reloj === null && gastado === null));
});

test('descarta partidas ajenas, sin terminar o de pocas jugadas', () => {
  assert.equal(leerPartida({ pgn: pgn() }, 'carla'), null);
  assert.equal(leerPartida({ pgn: pgn().replaceAll('1-0', '*') }, 'ana'), null);
  assert.equal(leerPartida({ pgn: pgn('', '1. e4 e5') }, 'ana'), null);
});

test('interpreta relojes, controles y ritmos', () => {
  assert.equal(segundosDe('1:02:03.5'), 3723.5);
  assert.deepEqual(leerControl('600'), { base: 600, incremento: 0 });
  assert.equal(leerControl('1/259200'), null);
  assert.equal(ritmoPorControl({ base: 60, incremento: 0 }), 'bala');
  assert.equal(ritmoPorControl({ base: 180, incremento: 2 }), 'blitz');
  assert.equal(ritmoPorControl({ base: 600, incremento: 0 }), 'rápida');
});

test('limpia el nombre de la apertura', () => {
  assert.equal(nombreApertura({}, 'https://www.chess.com/openings/Modern-Defense-3.Nc3-Bg7-4.Nf3-Nc6'), 'Modern Defense');
  assert.equal(nombreApertura({}), 'Sin clasificar');
});

test('separa un archivo con varias partidas', () => {
  const texto = `[Event "A"]\n[White "x"]\n\n1. e4 *\r\n\r\n[Event "B"]\n[White "y"]\n\n1. d4 *\n`;
  assert.equal(separarPgn(texto).length, 2);
  assert.equal(separarPgn('esto no es un pgn').length, 0);
});

test('la misma partida descargada o importada conserva su identidad', () => {
  const descargada = leerPartida({ url: 'https://www.chess.com/game/live/123', pgn: pgn('[Link "https://www.chess.com/game/live/uuid"]'), time_control: '180+2' }, 'ana');
  const importada = leerPartida({ pgn: pgn('[Link "https://www.chess.com/game/live/123"]').replace(/ \{[^}]*\}/g, '') }, 'ana');
  const otra = leerPartida({ pgn: pgn().replace('2026.12.01', '2026.12.02') }, 'ana');
  assert.equal(descargada.id, importada.id);
  assert.notEqual(descargada.id, otra.id);
});

test('omite variantes al importar', () => {
  assert.equal(leerPartida({ pgn: pgn('[Variant "King of the Hill"]') }, 'ana'), null);
  assert.ok(leerPartida({ pgn: pgn('[Variant "Standard"]') }, 'ana'));
});
