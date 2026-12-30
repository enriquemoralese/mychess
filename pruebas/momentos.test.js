import assert from 'node:assert/strict';
import { test } from 'node:test';
import { armarMomentos } from '../lib/momentos.js';

const HORA = 3_600_000;
const INICIO = Date.parse('2026-01-01T00:00:00Z');
const zona = 'UTC';
const armar = (partidas, opciones = { zona }) => armarMomentos(partidas, 'ana', opciones);

const partida = (dia, hora, resultado, extra = {}) => ({ fecha: INICIO + (dia * 24 + hora) * HORA, resultado, rating: 1200, ratingRival: 1200, ritmo: 'blitz', ...extra });
const serie = (hora, cuantas, ganadas, desde = 0) => Array.from({ length: cuantas }, (_, i) => partida(desde + i, hora, Math.floor((i + 1) * ganadas) > Math.floor(i * ganadas) ? 1 : 0));
const franja = (reporte, clave) => reporte.franjas.find((una) => una.clave === clave);

test('con menos de 40 partidas pide seguir jugando y no muestra nada más', () => {
  const reporte = armar(serie(9, 39, 0.5));
  assert.equal(reporte.veredicto.titular, 'Play 1 more game to find your best time.');
  assert.deepEqual([reporte.franjas, reporte.rachas], [[], []]);
  assert.equal(armar([]).total, 0);
});

test('las diarias y las partidas sin rating no cuentan', () => {
  const reporte = armar([...serie(9, 10, 0.5), partida(50, 9, 1, { ritmo: 'diaria' }), partida(51, 9, 1, { ratingRival: undefined })]);
  assert.equal(reporte.total, 10);
});

test('la franja sale de la hora en la zona indicada', () => {
  const juegos = serie(2, 45, 0.5);
  assert.equal(franja(armar(juegos), 'madrugada').partidas, 45);
  assert.equal(franja(armar(juegos, { zona: 'America/Mexico_City' }), 'noche').partidas, 45);
});

test('los límites de cada franja son 6, 12, 18 y 0 horas', () => {
  const reporte = armar([0, 5, 6, 11, 12, 17, 18, 23].flatMap((hora) => serie(hora, 5, 0.5)));
  assert.deepEqual(reporte.franjas.map(({ partidas }) => partidas), [10, 10, 10, 10]);
});

test('una diferencia chica no se presenta como patrón', () => {
  const reporte = armar([...serie(9, 100, 0.55), ...serie(14, 100, 0.45, 100), ...serie(20, 100, 0.5, 200)]);
  assert.equal(reporte.veredicto.titular, 'No time of day is clearly better or worse for you.');
  assert.deepEqual(reporte.franjas.map(({ estado }) => estado), ['normal', 'normal', 'normal', 'pocas']);
});

test('una caída clara de madrugada se dice y los números cuadran', () => {
  const reporte = armar([...serie(14, 150, 0.6), ...serie(2, 100, 0.2, 150)]);
  assert.equal(reporte.veredicto.titular, 'You score less late at night.');
  const peor = franja(reporte, 'madrugada');
  assert.deepEqual([peor.estado, peor.puntaje, peor.usual], ['peor', 20, 60]);
  assert.ok(Math.abs(peor.diferencia) > peor.margen);
});

test('con solo una franja buena de datos gana la mejor', () => {
  const reporte = armar([...serie(9, 100, 0.8), ...serie(14, 30, 0.3, 100), ...serie(20, 30, 0.3, 130)]);
  assert.equal(reporte.veredicto.titular, 'You score more in the morning.');
});

test('ganarle a rivales más débiles no cuenta como jugar mejor', () => {
  const debiles = serie(9, 100, 0.76).map((una) => ({ ...una, ratingRival: 1000 }));
  const reporte = armar([...debiles, ...serie(20, 100, 0.5, 100)]);
  assert.equal(franja(reporte, 'manana').estado, 'normal');
});

test('quien siempre juega a la misma hora aún no puede comparar', () => {
  const reporte = armar(serie(20, 200, 0.5));
  assert.equal(reporte.veredicto.titular, 'Too early to compare times of day.');
});

function sesiones(cuantas, resultados) {
  return Array.from({ length: cuantas }, (_, dia) => resultados.map((resultado, i) => partida(dia, 9 + i / 4, resultado))).flat();
}

const juntar = (...bloques) => bloques.flatMap(([resultados, turno]) => sesiones(60, resultados).map((una) => ({ ...una, fecha: una.fecha + turno * HORA })));

test('tras dos derrotas seguidas solo se avisa si la diferencia es clara', () => {
  assert.equal(armar(juntar([[0, 0, 0], 0], [[1, 1, 1], 8])).rachas[0].texto, 'Stop after two losses in a row.');
  assert.equal(armar(juntar([[0, 0, 1], 0], [[0, 1, 0], 8])).rachas[0].texto, 'You bounce back well after two losses in a row.');
});

test('sin evidencia en las rachas lo dice con calma', () => {
  let semilla = 7;
  const moneda = () => {
    semilla = (semilla * 48271) % 2147483647;
    return semilla > 1073741823 ? 1 : 0;
  };
  const reporte = armar(sesiones(100, Array.from({ length: 10 }, () => 0)).map((una) => ({ ...una, resultado: moneda() })));
  assert.deepEqual(reporte.rachas.map(({ texto }) => texto), ['Losing streaks and long sittings don\'t clearly hurt you.']);
});

test('una pausa de una hora corta la racha y la sesión', () => {
  const separadas = Array.from({ length: 60 }, (_, dia) => [partida(dia, 9, 0), partida(dia, 9.5, 0), partida(dia, 10.5, 0), partida(dia, 12, 1)]).flat();
  assert.equal(armar(separadas).rachas[0].texto, 'Too few losing streaks or long sittings to judge yet.');
});


test('el puntaje usual nunca sale de 0 a 100', () => {
  const debiles = serie(9, 60, 1).map((una) => ({ ...una, ratingRival: 600 }));
  const reporte = armar([...debiles, ...serie(20, 60, 0.9, 100)]);
  assert.equal(franja(reporte, 'manana').usual, 100);
});

test('el detalle de una racha no llama resultado real al puntaje esperado', () => {
  const [racha] = armar(juntar([[0, 0, 0], 0], [[1, 1, 1], 8])).rachas;
  assert.match(racha.detalle, /You usually score \d+% against players like these\.$/);
});
