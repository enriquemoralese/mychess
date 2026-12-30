const APERTURAS = [
  ['Italian-Game', 'e4'], ['Scandinavian-Defense', 'e4'], ['Queens-Gambit', 'd4'], ['Sicilian-Defense', 'e4'], ['Caro-Kann-Defense', 'e4'],
];
const RIVALES = ['rival_uno', 'rival_dos', 'rival_tres', 'torre_libre', 'peon_pasado', 'jaque_doble', 'gran_enroque'];
const FINALES_FEN = {
  pareja: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  perdida: '4k3/8/8/8/8/8/3qq3/K7 w - - 0 40',
  ganada: '6k1/5ppp/8/8/8/8/5PPP/3QR1K1 w - - 0 30',
};
const AHOGADO = '[Event "Live Chess"]\n[White "demo"]\n[Black "rival_dos"]\n[Result "1/2-1/2"]\n[SetUp "1"]\n[FEN "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1"]\n\n1. Qf7 1/2-1/2';
const FOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkyLvyHwAFLQJT4b0PYAAAAABJRU5ErkJggg==', 'base64');
const MES_MS = 30 * 86_400_000;

function partida(n, usuario, ahora) {
  const rival = RIVALES[(n * n + n) % RIVALES.length];
  const blancas = n % 2 === 0;
  const [apertura, primera] = APERTURAS[(n * 3) % APERTURAS.length];
  const gana = n % 5 < 2;
  const tablas = n % 23 === 7;
  const rating = 1180 + Math.round(n * 0.9 + 40 * Math.sin(n / 9));
  const propio = { username: usuario, rating, result: gana ? 'win' : tablas ? 'stalemate' : ['resigned', 'checkmated', 'resigned', 'timeout', 'abandoned'][n % 5] };
  const otro = { username: rival, rating: rating + ((n * 17) % 90) - 45, result: gana ? ['resigned', 'checkmated', 'timeout'][n % 3] : tablas ? 'stalemate' : 'win' };
  const fecha = ahora - (160 - n) * 1.9 * 86_400_000 + (n % 6) * 3_600_000;
  const resultado = tablas ? '1/2-1/2' : gana === blancas ? '1-0' : '0-1';
  const cabeza = blancas ? [usuario, rival] : [rival, usuario];
  return {
    url: `https://www.chess.com/game/live/${900_000 + n}`,
    pgn: tablas ? AHOGADO : `[Event "Live Chess"]\n[White "${cabeza[0]}"]\n[Black "${cabeza[1]}"]\n[Result "${resultado}"]\n\n1. ${primera} {[%clk 0:09:58]} 1... ${n % 3 ? 'e5' : 'd5'} {[%clk 0:09:57]} ${resultado}`,
    time_control: '600', end_time: Math.round(fecha / 1000), rated: true, tcn: 'mC'.repeat(30 + (n % 40)),
    fen: n % 4 === 0 ? FINALES_FEN.pareja : n % 4 === 2 && blancas ? FINALES_FEN.ganada : FINALES_FEN.perdida,
    time_class: n % 11 === 0 ? 'rapid' : 'blitz', rules: 'chess', eco: `https://www.chess.com/openings/${apertura}-3.Nf3`,
    white: blancas ? propio : otro, black: blancas ? otro : propio,
  };
}

const mesDe = (ms) => new Date(ms).toISOString().slice(0, 7).replace('-', '/');
const ACERTIJOS = {
  puzzle: { title: 'Quiet Before the Storm', url: 'https://www.chess.com/daily/2026-12-29', publish_time: 1798531200, fen: '1b1q1r2/pp3bp1/2p1p1p1/P1Nn2k1/1P6/3R4/2P1B1PP/5RK1 w - - 0 16', pgn: '[Result "1-0"]\n[FEN "1b1q1r2/pp3bp1/2p1p1p1/P1Nn2k1/1P6/3R4/2P1B1PP/5RK1 w - - 0 16"]\n\n16. Ne4+ Kh6 17. Rh3+ Qh4 18. Rxh4# 1-0' },
  'puzzle/random': { title: 'Overbearing Pressure', url: 'https://www.chess.com/daily/2010-08-10', publish_time: 1281423600, fen: '2r3k1/p1r2pp1/1q2pn1p/4n3/1PBR3B/P7/2Q2PPP/2NR2K1 w - - 0 1', pgn: '[Date "????.??.??"]\r\n[Result "*"]\r\n[FEN "2r3k1/p1r2pp1/1q2pn1p/4n3/1PBR3B/P7/2Q2PPP/2NR2K1 w - - 0 1"]\r\n\r\n1. Rd8+ Ne8 2. Qa4\r\n*' },
};

export function chesscomDePrueba({ ahora = Date.parse('2026-12-29T12:00:00Z'), partidas = 160 } = {}) {
  const pedidas = [];
  const juegos = (usuario) => Array.from({ length: partidas }, (_, n) => partida(n + 160 - partidas, usuario, ahora));
  const buscar = async (direccion) => {
    const { hostname, pathname } = new URL(direccion);
    if (hostname === 'images.chesscomfiles.com') return new Response(FOTO, { headers: { 'content-type': 'image/png' } });
    const ruta = pathname.replace('/pub/', '');
    pedidas.push(ruta);
    if (ACERTIJOS[ruta]) return Response.json(ACERTIJOS[ruta]);
    const [, usuario, ...resto] = ruta.split('/');
    if (usuario === 'fantasma') return Response.json({}, { status: 404 });
    if (!resto.length) return Response.json({ username: usuario, avatar: 'https://images.chesscomfiles.com/uploads/v1/user/1.png', joined: Math.round((ahora - 60 * MES_MS) / 1000), league: 'Champion', status: 'basic' });
    if (resto[0] === 'stats') {
      return Response.json({
        chess_rapid: { last: { rating: 1318, date: ahora / 1000 }, best: { rating: 1402, date: (ahora - 9 * MES_MS) / 1000 }, record: { win: 60, loss: 80, draw: 7 } },
        chess_blitz: { last: { rating: 1240, date: ahora / 1000 }, best: { rating: 1251, date: (ahora - 3 * MES_MS) / 1000 }, record: { win: 6, loss: 8, draw: 1 } },
        tactics: { highest: { rating: 1910, date: ahora / 1000 }, lowest: { rating: 1502, date: ahora / 1000 } },
      });
    }
    const todas = juegos(usuario);
    const meses = [...new Set(todas.map(({ end_time: fin }) => mesDe(fin * 1000)))];
    if (resto[1] === 'archives') return Response.json({ archives: meses.map((mes) => `https://api.chess.com/pub/player/${usuario}/games/${mes}`) });
    return Response.json({ games: todas.filter(({ end_time: fin }) => mesDe(fin * 1000) === resto.slice(1).join('/')) });
  };
  return { buscar, pedidas };
}
