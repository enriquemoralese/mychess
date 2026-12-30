const RANGOS = [
  { desde: 300, hasta: 500, partidas: 148, fallidas: { atencion: 135, tactica: 53, apertura: 120 } },
  { desde: 500, hasta: 700, partidas: 169, fallidas: { atencion: 147, tactica: 60, apertura: 123 } },
  { desde: 700, hasta: 900, partidas: 173, fallidas: { atencion: 145, tactica: 54, apertura: 114 } },
  { desde: 900, hasta: 1200, partidas: 183, fallidas: { atencion: 152, tactica: 52, apertura: 111 } },
  { desde: 1200, hasta: 1600, partidas: 218, fallidas: { atencion: 162, tactica: 51, apertura: 91 } },
];
const RITMO_COMPARABLE = 'rápida';
const JUGADAS_MINIMAS = 10;
const PARTIDAS_MINIMAS = 10;
const DIFERENCIA_CLARA = 2;

const porTema = (...temas) => ({ errores }) => errores.some(({ tema }) => temas.includes(tema));
const porFase = (buscada) => ({ errores }) => errores.some(({ fase }) => fase === buscada);
const HABILIDADES = [
  { clave: 'atencion', nombre: 'Awareness', resumen: 'Pieces, pawns or mates you gave away', falla: porTema('colgada', 'tactica_recibida', 'mate_recibido', 'peon') },
  { clave: 'tactica', nombre: 'Tactics', resumen: 'Winning shots you missed', falla: porTema('tactica_perdida', 'mate_perdido') },
  { clave: 'apertura', nombre: 'Opening', resumen: 'Mistakes in the opening', falla: porFase('apertura') },
  { clave: 'final', nombre: 'Endgame', resumen: 'Mistakes in the endgame', falla: porFase('final') },
];

const deChesscom = ({ url }) => ['www.chess.com', 'chess.com'].includes(URL.parse(url ?? '')?.hostname);
const propias = ({ jugadas, color }) => jugadas.filter((jugada) => jugada.color === color);
const porcentaje = (parte, total) => Math.round((100 * parte) / total);

export function comparar(mias, total, suyas, totalSuyas) {
  if (total < PARTIDAS_MINIMAS) return 'pocas';
  const comun = (mias + suyas) / (total + totalSuyas);
  const error = Math.sqrt(comun * (1 - comun) * (1 / total + 1 / totalSuyas));
  const distancia = error ? (mias / total - suyas / totalSuyas) / error : 0;
  if (Math.abs(distancia) < DIFERENCIA_CLARA) return 'normal';
  return distancia < 0 ? 'mejor' : 'peor';
}

export function medirHabilidades(partidas, ritmo, rating) {
  const validas = partidas.filter((partida) => propias(partida).length >= JUGADAS_MINIMAS);
  const lugar = ritmo === RITMO_COMPARABLE && partidas.every(deChesscom) ? RANGOS.findIndex(({ desde, hasta }) => rating >= desde && rating < hasta) : -1;
  const cercanos = lugar < 0 ? [] : RANGOS.slice(lugar, lugar + 2);
  return {
    partidas: validas.length,
    rangos: cercanos.map(({ desde, hasta }) => `${desde}–${hasta - 1}`),
    lista: HABILIDADES.map(({ clave, nombre, resumen, falla }) => {
      const contadas = clave === 'final' ? validas.filter((partida) => propias(partida).some(({ fase }) => fase === 'final')) : validas;
      const mias = contadas.filter(falla).length;
      const comparables = cercanos.filter(({ fallidas }) => clave in fallidas);
      const [propio] = comparables;
      return {
        clave, nombre, resumen, fallidas: mias, partidas: contadas.length,
        porcentaje: contadas.length ? porcentaje(mias, contadas.length) : null,
        otros: comparables.map(({ fallidas, partidas: total }) => porcentaje(fallidas[clave], total)),
        veredicto: propio ? comparar(mias, contadas.length, propio.fallidas[clave], propio.partidas) : null,
      };
    }),
  };
}
