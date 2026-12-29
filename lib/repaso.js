const DIA = 86_400_000;
const SESION = 10;
export const INTERVALOS = [1, 3, 7, 16, 35];

export function programar(ficha, acierto, ahora) {
  if (acierto && ficha?.proxima > ahora) return { ...ficha, aciertos: ficha.aciertos + 1 };
  const caja = acierto ? Math.min((ficha?.caja ?? 0) + 1, INTERVALOS.length) : 0;
  return {
    caja,
    proxima: acierto ? ahora + INTERVALOS[caja - 1] * DIA : ahora,
    aciertos: (ficha?.aciertos ?? 0) + (acierto ? 1 : 0),
    fallos: (ficha?.fallos ?? 0) + (acierto ? 0 : 1),
  };
}

export const dominado = (ficha) => (ficha?.caja ?? 0) >= 4;

export function pendientes(errores, fichas, ahora, nuevas = 5) {
  const vencidas = errores.filter(({ id }) => fichas[id] && fichas[id].proxima <= ahora);
  const sinVer = errores.filter(({ id }) => !fichas[id]).toSorted((a, b) => b.perdida - a.perdida);
  return [...vencidas.toSorted((a, b) => fichas[a.id].proxima - fichas[b.id].proxima), ...sinVer.slice(0, nuevas)].slice(0, SESION);
}
