export const LICHESS = '@lichess';

const SITIOS = {
  chesscom: { sitio: 'Chess.com', jugar: 'https://www.chess.com/play/online' },
  lichess: { sitio: 'Lichess', jugar: 'https://lichess.org/' },
};

export const sitioDe = (usuario) => ({ nombre: usuario.split('@')[0], ...(usuario.endsWith(LICHESS) ? SITIOS.lichess : SITIOS.chesscom) });
