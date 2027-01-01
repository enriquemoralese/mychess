import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Chess } from 'chess.js';
import { construirAnalisis } from '../lib/analisis.js';
import { armarMision, armarPractica, comenzar, superar } from '../lib/mision.js';
import { TEMAS } from '../lib/temas.js';
import { presentes } from '../publico/js/dom.js';
import { FRASES, cierre, destino, saludo } from '../publico/js/frases.js';

const crudos = JSON.parse(await readFile(new URL('datos/demo.json', import.meta.url), 'utf8'));
const demo = crudos.map(({ partida, evaluaciones }) => construirAnalisis(partida, evaluaciones));
const jugadas = (cantidad, fase = 'medio') => Array.from({ length: cantidad }, () => ({ color: 'w', fase }));
const partida = (n, temas = [], extra = {}) => ({
  id: `p${n}`, fecha: n, color: 'w', rival: `rival${n}`, resultado: 0, jugadas: jugadas(20),
  errores: temas.map(([tema, perdida], i) => ({ id: `p${n}-${i}`, partida: `p${n}`, tema, perdida })), ...extra,
});
const enCurso = (tema, desde) => ({ actual: { tema, desde }, logros: [] });

test('la misión es el error que más derrotas explica, aunque otro sume más', () => {
  const analisis = [partida(1, [['colgada', 30], ['peon', 25]]), partida(2, [['colgada', 30], ['peon', 25]]), partida(3, [['peon', 90]]), partida(4, [['peon', 95]], { resultado: 1 })];
  const mision = armarMision(analisis, null, {});
  assert.deepEqual([mision.tema, mision.etapa, mision.decisivas, mision.derrotas], ['colgada', 'practica', 2, 3]);
  assert.equal(armarMision([partida(1)], null, {}), null);
});

test('la racha exige cinco partidas limpias seguidas y un error la reinicia', () => {
  const limpias = (desde, cuantas) => Array.from({ length: cuantas }, (_, i) => partida(desde + i, [['peon', 20]]));
  const ver = (analisis, fichas = {}) => armarMision(analisis, enCurso('colgada', 10), fichas);
  assert.deepEqual([ver(limpias(11, 4)).etapa, ver(limpias(11, 4)).racha], ['juego', 4]);
  assert.equal(ver(limpias(11, 5)).etapa, 'lograda');
  assert.equal(ver(limpias(1, 10)).racha, 0);
  const rota = [...limpias(11, 4), partida(15, [['colgada', 40]])];
  assert.deepEqual([ver(rota).etapa, ver(rota).racha, ver(rota).fallo.rival], ['corregir', 0, 'rival15']);
  assert.deepEqual(armarPractica(rota, enCurso('colgada', 10), {}).ejercicios.map(({ id }) => id), ['p15-0']);
  assert.equal(ver(rota, { 'p15-0': {} }).etapa, 'juego');
});

test('corregir una partida con muchos errores termina tras una práctica', () => {
  const analisis = [partida(11, [10, 50, 20, 40, 30].map((perdida) => ['colgada', perdida]))];
  const estado = enCurso('colgada', 10);
  const { ejercicios } = armarPractica(analisis, estado, {});
  assert.deepEqual(ejercicios.map(({ perdida }) => perdida), [50, 40, 30]);
  assert.equal(armarMision(analisis, estado, Object.fromEntries(ejercicios.map(({ id }) => [id, {}]))).etapa, 'juego');
});

test('una práctica a medias se retoma con lo que falta y sin repetir posiciones', () => {
  const analisis = [1, 2, 3, 4].map((n) => partida(n, [['colgada', 50 - n]]));
  const ver = (hoy, estado = null) => {
    const { ejercicios, hechas } = armarPractica(analisis, estado, {}, 'colgada', hoy);
    return [ejercicios.map(({ id }) => id), hechas, armarMision(analisis, estado, {}, hoy).faltan];
  };
  assert.deepEqual(ver([]), [['p1-0', 'p2-0', 'p3-0'], 0, 3]);
  assert.deepEqual(ver(['p1-0', 'p2-0']), [['p3-0'], 2, 1]);
  assert.deepEqual(ver(['p1-0', 'p2-0', 'p3-0']), [['p4-0'], 2, 1]);
  assert.deepEqual(ver(['otra-0']), [['p1-0', 'p2-0', 'p3-0'], 0, 3]);
  assert.equal(ver(['p1-0'], enCurso('colgada', 10))[1], 0);
  const agotadas = armarPractica(analisis.slice(0, 1), null, {}, 'colgada', ['p1-0']);
  assert.deepEqual([agotadas.ejercicios.length, agotadas.hechas], [1, 0]);
});

test('un botón ausente no deja texto en la pantalla', async () => {
  assert.deepEqual(presentes(['Next', false, null, undefined, ['Back']]), ['Next', 'Back']);
  const codigo = await readFile(new URL('../publico/js/ejercicio.js', import.meta.url), 'utf8');
  assert.match(codigo, /replaceChildren\(\.\.\.presentes\(\[principal, \.\.\.otros\]\)\)/);
});

test('una partida muy corta, o sin final en la misión de finales, no cuenta', () => {
  const cortas = Array.from({ length: 5 }, (_, i) => partida(11 + i, [], { jugadas: jugadas(9) }));
  assert.equal(armarMision(cortas, enCurso('colgada', 10), {}).racha, 0);
  const conFinal = Array.from({ length: 5 }, (_, i) => partida(11 + i, [], { jugadas: jugadas(20, i % 2 ? 'final' : 'medio') }));
  assert.equal(armarMision(conFinal, enCurso('final', 10), {}).racha, 2);
});

test('superar una misión pasa a la siguiente y solo se puede con la racha completa', () => {
  const previas = [partida(1, [['colgada', 50]]), partida(2, [['colgada', 50]]), partida(3, [['peon', 30]])];
  const estado = comenzar(null, 'colgada', 10);
  assert.deepEqual(comenzar(estado, 'peon', 20), estado);
  assert.deepEqual(superar(estado, previas, {}), estado);
  const analisis = [...previas, ...Array.from({ length: 5 }, (_, i) => partida(11 + i))];
  const superado = superar(estado, analisis, {});
  assert.deepEqual(superado, { actual: null, logros: [{ tema: 'colgada', fecha: 15 }] });
  assert.equal(armarMision(analisis, superado, {}).tema, 'peon');
  const recaida = [...analisis, partida(20, [['colgada', 50]]), partida(21, [['colgada', 50]])];
  assert.equal(armarMision(recaida, superado, {}).tema, 'colgada');
});

test('el entrenador habla en frases de 12 palabras o menos', () => {
  const palabras = (texto) => texto.split(/\s+/).length;
  const base = { decisivas: 0, derrotas: 15, revisadas: 30, racha: 0, total: 5, jugadas: 0, fallo: { rival: 'rival' } };
  const estados = [{ etapa: 'practica' }, { etapa: 'practica', decisivas: 12 }, { etapa: 'juego' }, { etapa: 'juego', racha: 3 }, { etapa: 'juego', jugadas: 2 }, { etapa: 'corregir' }, { etapa: 'lograda' }];
  const dichos = [
    ...Object.values(FRASES), cierre(3, 3), cierre(1, 3),
    ...Object.values(TEMAS).flatMap(({ regla, desliz }) => estados.map((estado) => saludo({ ...base, regla, desliz, ...estado }))),
    ...demo.flatMap(({ errores }) => errores.flatMap(({ guion }) => guion.map(({ texto }) => texto))),
  ];
  assert.deepEqual(dichos.filter((texto) => palabras(texto) > 12), []);
});

test('cada paso de la explicación existe en la línea y termina en la mejor jugada', () => {
  for (const error of demo.flatMap(({ errores }) => errores)) {
    for (const { linea, paso } of error.guion) assert.ok(error[linea][paso], error.id);
    assert.deepEqual([error.guion[0].texto, error.guion.at(-1).linea], [`You played ${error.san}.`, 'ideal']);
    if (!error.guion.at(-1).texto.includes('to safety')) continue;
    const [{ uci, fen }] = error.ideal;
    assert.ok(new Chess(fen).moves({ verbose: true }).every(({ to }) => to !== uci.slice(2, 4)), error.id);
  }
});

test('la siguiente parada es la centena que sigue', () => {
  assert.deepEqual([409, 499, 500, 1198].map(destino), [500, 500, 600, 1200]);
});

test('una repetición solo avanza cuando el alumno lo pide', async () => {
  const codigo = await readFile(new URL('../publico/js/ejercicio.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /reproducir\(|setInterval/);
});

test('el camino es uno solo: entender la derrota, probarlo contra el bot y volver a jugar', async () => {
  const { encaminar } = await import('../lib/mision.js');
  const { saludo: saludar } = await import('../publico/js/frases.js');
  const mision = { etapa: 'juego', racha: 0, total: 5, jugadas: 0, regla: 'Look twice.' };
  const ultima = { id: 'a', rival: 'un_rival', resultado: 0 };
  const base = { ultima, revisadas: new Set(), contraBots: [], retador: 'The Thief', desde: 100 };
  const perdida = encaminar(mision, base);
  assert.equal(perdida.paso, 'derrota');
  assert.match(saludar(perdida), /^un_rival beat you/);
  const revisada = encaminar(mision, { ...base, revisadas: new Set(['a']) });
  assert.equal(revisada.paso, 'ensayo');
  assert.equal(saludar(revisada), 'Now try it against The Thief.');
  const con = (...contraBots) => encaminar(mision, { ...base, ultima: { ...ultima, resultado: 1 }, contraBots }).paso;
  assert.equal(con({ bot: 'weakness', fecha: 50 }), 'ensayo');
  assert.equal(con({ bot: 'twin', fecha: 150 }), 'ensayo');
  assert.equal(con({ bot: 'weakness', fecha: 150 }), 'jugar');
  assert.equal(encaminar(mision, { ...base, revisadas: new Set(['a']), retador: null }).paso, 'jugar');
  for (const etapa of ['practica', 'corregir', 'lograda']) assert.equal(encaminar({ ...mision, etapa }, base).paso, etapa);
  assert.equal(encaminar({ ...mision, etapa: 'lograda' }, base).ensayo, null);
  assert.equal(encaminar({ ...mision, etapa: 'lograda' }, { ...base, contraBots: [{ bot: 'weakness', fecha: 150 }] }).ensayo.hecho, true);
  assert.equal(encaminar(null, base), null);
  for (const paso of [perdida, revisada]) assert.ok(saludar(paso).split(/\s+/).length <= 12);
});
