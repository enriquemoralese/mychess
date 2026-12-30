const veces = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;

export const destino = (rating) => (Math.floor(rating / 100) + 1) * 100;

export const motivo = ({ decisivas, derrotas, revisadas }) => (decisivas
  ? `It was your biggest mistake in ${decisivas} of ${veces(derrotas, 'loss', 'losses')}.`
  : `It cost you the most in your last ${veces(revisadas, 'game', 'games')}.`);

export function saludo(mision) {
  const { etapa, dato, regla, racha, total, jugadas, desliz, fallo } = mision;
  if (etapa === 'lograda') return `${total} clean games in a row. Ready for the next one?`;
  if (etapa === 'corregir') return `${desliz} against ${fallo.rival}. Let's fix it.`;
  if (etapa === 'juego') {
    if (racha) return `${racha} in a row. ${total - racha} to go.`;
    return jugadas ? 'Fixed. Your streak starts again with the next game.' : regla;
  }
  return dato ?? motivo(mision);
}

export const FRASES = {
  primera: 'You went wrong here. Find a better move.',
  otra: 'Here is another one. Find a better move.',
  pista: 'Look at the marked piece. Where should it go?',
  revisando: 'Let me check that move.',
  repetida: 'That is the one you played. Try another.',
  casi: 'Not quite. You have one more try.',
  agotada: 'Good try. Let me show you.',
  exacta: 'Yes! That is the best move.',
  buena: 'Good move! That works too.',
};

export const cierre = (aciertos, total) => (aciertos === total ? 'All of them on the first try. Well played.' : `${aciertos} of ${total} on the first try. The rest will come back.`);
