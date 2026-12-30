import assert from 'node:assert/strict';
import { test } from 'node:test';
import { familiaApertura } from '../lib/panel.js';
import { armarTrayectoria, medirApertura, mejoresRatings, reducir } from '../lib/trayectoria.js';
import { marcasDeTiempo } from '../publico/js/trayectoria.js';

const partida = (i, cambios = {}) => ({
  fecha: Date.UTC(2020, 0, 1) + i * 3_600_000, color: 'w', rival: `rival${i}`, rating: 1200, ratingRival: 1200,
  ritmo: 'rápida', oficial: true, resultado: i % 2, apertura: 'Italian Game', jugadas: 30, ...cambios,
});
const muchas = (cantidad, cambios) => Array.from({ length: cantidad }, (_, i) => partida(i, cambios?.(i)));

test('la gráfica reducida conserva extremos, primera y última', () => {
  const ratings = Array.from({ length: 4255 }, (_, i) => 1000 + Math.round(200 * Math.sin(i / 37)));
  ratings[1234] = 1900;
  ratings[3001] = 300;
  const elegidos = reducir(ratings);
  assert.ok(elegidos.length <= 242);
  for (const i of [0, 1234, 3001, 4254]) assert.ok(elegidos.includes(i), `falta ${i}`);
  assert.deepEqual(elegidos, elegidos.toSorted((a, b) => a - b));
  assert.deepEqual(reducir([1, 2, 3]), [0, 1, 2]);
});

test('el mejor momento es la primera vez que se alcanzó el máximo y cada ritmo va aparte', () => {
  const lista = muchas(100, (i) => ({ rating: i === 40 || i === 70 ? 1500 : 1200, ritmo: i % 10 === 9 ? 'blitz' : 'rápida' }));
  lista.push(partida(101, { rating: 2000, oficial: false }));
  const { total, ritmos } = armarTrayectoria(lista);
  assert.equal(total, 101);
  const rapida = ritmos.find(({ ritmo }) => ritmo === 'rápida');
  assert.equal(rapida.partidas, 90);
  assert.equal(rapida.mejor.rating, 1500);
  assert.equal(rapida.mejor.rival, 'rival40');
  assert.equal(rapida.ultimas.length, 30);
  assert.equal(rapida.ultimas.at(-1).i, 89);
  assert.equal(ritmos.find(({ ritmo }) => ritmo === 'blitz').partidas, 10);
});

test('el mejor rating no cuenta las diez primeras partidas, cuando el rating aún se ajusta', () => {
  const lista = muchas(60, (i) => ({ rating: i === 0 ? 703 : i === 33 ? 625 : 400 }));
  const { mejor, puntos } = armarTrayectoria(lista).ritmos[0];
  assert.deepEqual([mejor.rating, mejor.i, mejor.trasElInicio], [625, 33, true]);
  assert.ok(puntos.some(({ i }) => i === 33));
  assert.deepEqual(mejoresRatings(lista), { 'rápida': { rating: 625, fecha: lista[33].fecha, tope: 703 } });
  assert.deepEqual(mejoresRatings(muchas(10)), {});
});

test('el eje de fechas siempre dice dónde empieza y dónde termina', () => {
  const dia = (anio, mes) => Date.UTC(anio, mes, 15, 12);
  const puntos = [[0, dia(2021, 0)], [2, dia(2022, 1)], [50, dia(2024, 5)], [92, dia(2025, 7)], [100, dia(2026, 11)]].map(([i, fecha]) => ({ i, fecha }));
  assert.deepEqual(marcasDeTiempo(puntos, 100).map(({ texto }) => texto), ['Jan 2021', '2024', 'Dec 2026']);
});

test('las líneas de una misma apertura se cuentan juntas', () => {
  assert.equal(familiaApertura('Giuoco Piano Game Main Line'), 'Italian Game');
  assert.equal(familiaApertura('Closed Sicilian Defense'), 'Sicilian Defense');
  assert.equal(familiaApertura('Scandinavian Defense Mieses'), 'Scandinavian Defense');
});

test('una apertura solo destaca con muchas partidas y lejos de lo que predice el rating', () => {
  assert.equal(medirApertura(muchas(19, () => ({ resultado: 1 }))).veredicto, 0);
  assert.equal(medirApertura(muchas(40, () => ({ resultado: 1 }))).veredicto, 1);
  assert.equal(medirApertura(muchas(40, () => ({ resultado: 0 }))).veredicto, -1);
  assert.equal(medirApertura(muchas(40, (i) => ({ resultado: i < 24 ? 1 : 0 }))).veredicto, 0);
  assert.equal(medirApertura(muchas(40, () => ({ resultado: 1, rating: 2000, ratingRival: 800 }))).veredicto, 0);
  assert.equal(medirApertura(muchas(40, (i) => ({ resultado: i < 16 ? 1 : 0, ratingRival: 1600 }))).veredicto, 0);
  assert.equal(medirApertura(muchas(40, (i) => ({ resultado: i < 24 ? 1 : 0, ratingRival: 800 }))).veredicto, 0);
});

test('las aperturas se separan por color, sin partidas diarias ni nombres desconocidos', () => {
  const lista = [
    ...muchas(40, () => ({ resultado: 1 })),
    ...muchas(30, () => ({ color: 'b', apertura: 'Sicilian Defense Closed', resultado: 0 })),
    ...muchas(25, () => ({ apertura: 'Undefined' })),
    ...muchas(5, () => ({ ritmo: 'diaria' })),
  ];
  const { vivo, diaria } = armarTrayectoria(lista).aperturas;
  assert.equal(vivo.partidas, 70);
  assert.deepEqual(vivo.mejor, { color: 'w', nombre: 'Italian Game', partidas: 40, puntaje: 100 });
  assert.deepEqual(vivo.peor, { color: 'b', nombre: 'Sicilian Defense', partidas: 30, puntaje: 0 });
  assert.equal(diaria.partidas, 5);
  assert.equal(diaria.mejor, null);
  assert.equal(diaria.juzgables, 0);
});

test('la apertura destacada aparece en su tabla aunque sea poco jugada', () => {
  const comunes = ['A Game', 'B Game', 'C Game', 'D Game', 'E Game'].flatMap((apertura) => muchas(30, () => ({ apertura })));
  const { vivo } = armarTrayectoria([...comunes, ...muchas(22, () => ({ apertura: 'Rare Gambit', resultado: 1 }))]).aperturas;
  assert.equal(vivo.w.length, 6);
  assert.equal(vivo.w.at(-1).nombre, 'Rare Gambit');
});

test('la respuesta queda chica con miles de partidas y vacía sin ellas', () => {
  const lista = muchas(5000, (i) => ({ rating: 1000 + (i % 300), ritmo: i % 2 ? 'blitz' : 'rápida' }));
  assert.ok(JSON.stringify(armarTrayectoria(lista)).length < 80_000);
  assert.deepEqual(armarTrayectoria([]), { total: 0, ritmos: [], aperturas: { vivo: null, diaria: null } });
});
