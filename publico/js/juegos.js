export const JUEGOS = [
  {
    nombre: 'The Legal Trap, 18th century',
    jugadas: 'e2e4:excelente e7e5:mejor g1f3:mejor d7d6:buena f1c4:buena c8g4:buena b1c3:buena g7g6:grave f3e5:mejor g4d1:grave c4f7:gran e8e7:mejor c3d5:gran',
  },
  {
    nombre: 'Morphy\'s Opera Game, 1858',
    jugadas: 'e2e4:excelente e7e5:mejor g1f3:mejor d7d6:buena d2d4:mejor c8g4:imprecision d4e5:mejor g4f3:imprecision d1f3:mejor d6e5:mejor f1c4:buena g8f6:imprecision f3b3:mejor d8e7:imprecision b1c3:imprecision c7c6:mejor c1g5:mejor b7b5:imprecision c3b5:gran c6b5:imprecision c4b5:mejor b8d7:buena e1c1:gran a8d8:excelente d1d7:mejor d8d7:mejor h1d1:gran e7e6:buena b5d7:mejor f6d7:mejor b3b8:gran d7b8:mejor d1d8:gran',
  },
];

export function leerJuego({ nombre, jugadas }, Chess) {
  const partida = new Chess();
  const inicio = partida.fen();
  const pasos = jugadas.split(' ').map((jugada) => {
    const [uci, clase] = jugada.split(':');
    const { after } = partida.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { uci, clase, fen: after };
  });
  return { nombre, inicio, pasos };
}
