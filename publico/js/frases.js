const veces = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;

export const destino = (rating) => (Math.floor(rating / 100) + 1) * 100;

export const motivo = ({ decisivas, derrotas, revisadas }) => (decisivas
  ? `It was your biggest mistake in ${decisivas} of ${veces(derrotas, 'loss', 'losses')}.`
  : `It cost you the most in your last ${veces(revisadas, 'game', 'games')}.`);

export const VEREDICTO = {
  colgada: 'You leave pieces loose.',
  tactica_recibida: 'You walk into traps.',
  tactica_perdida: 'You miss winning shots.',
  mate_recibido: 'You leave your king open.',
  mate_perdido: 'You let checkmates get away.',
  peon: 'You give pawns away.',
  final: 'You slip in endgames.',
  apertura: 'You start games behind.',
  plan: 'Your position slips away.',
};

export const presentar = ({ nombre, lema }) => `Meet ${nombre}. ${lema}`;

export const diagnostico = (mision, bot) => (mision.etapa === 'practica' || mision.decisivas
  ? { titulo: VEREDICTO[mision.tema], porque: motivo(mision), consejo: bot ? presentar(bot) : (mision.dato ?? mision.regla) }
  : { titulo: mision.titulo, porque: null, consejo: saludo(mision) });

export const RETO = 15;
export const fraseReto = ({ limpias, marca = 0 }) => `${limpias} of ${RETO} moves without a blunder${marca > limpias ? `. Your best: ${marca}` : ''}`;

export function saludo(mision) {
  const { etapa, paso, derrota, ensayo, dato, regla, racha, total, jugadas, desliz, fallo } = mision;
  if (etapa === 'lograda') return `${total} clean games in a row. Ready for the next one?`;
  if (etapa === 'corregir') return `${desliz} against ${fallo.rival}. Let's fix it.`;
  if (paso === 'derrota') return `${derrota.rival} beat you. Let's see why first.`;
  if (paso === 'ensayo') return `Now try it against ${ensayo.nombre}.`;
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

export function fraseDia({ meta, hechas, listo, enRiesgo }) {
  if (listo) return 'Done for today. Anything else is extra.';
  const faltan = veces(meta - hechas, 'position', 'positions');
  if (enRiesgo) return `${faltan} left to keep your streak.`;
  return hechas ? `${faltan} to go.` : `Solve ${faltan} today.`;
}

export const fraseRacha = ({ racha }) => (racha ? `${veces(racha, 'day', 'days')} in a row` : 'Your streak starts today');

const HITOS = [5, 10, 25, 50, 100, 200, 500, 1000];
export const hito = (resueltos, total) => Math.min(total, HITOS.find((meta) => meta > resueltos) ?? total);

export const cierre = (aciertos, total) => (total === 1 ? (aciertos ? 'First try. Well played.' : 'That one will come back. You will get it.') : aciertos === total ? 'All of them on the first try. Well played.' : `${aciertos} of ${total} on the first try. The rest will come back.`);
