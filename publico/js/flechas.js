const SALIDA = 0.36;
const PUNTA = 0.38;
const MEDIO_ANCHO = 0.27;

export function trazarFlecha([x1, y1], [x2, y2]) {
  const [ancho, alto] = [Math.abs(x2 - x1), Math.abs(y2 - y1)];
  const enL = Math.min(ancho, alto) === 1 && Math.max(ancho, alto) === 2;
  const codo = ancho > alto ? [x2, y1] : [x1, y2];
  const puntos = enL ? [[x1, y1], codo, [x2, y2]] : [[x1, y1], [x2, y2]];
  const rumbo = ([ax, ay], [bx, by]) => {
    const largo = Math.hypot(bx - ax, by - ay);
    return [(bx - ax) / largo, (by - ay) / largo];
  };
  const [sx, sy] = rumbo(puntos[0], puntos[1]);
  const [dx, dy] = rumbo(puntos.at(-2), puntos.at(-1));
  const base = [x2 - dx * PUNTA, y2 - dy * PUNTA];
  const linea = [[x1 + sx * SALIDA, y1 + sy * SALIDA], ...(enL ? [codo] : []), base];
  const punta = [[x2, y2], [base[0] - dy * MEDIO_ANCHO, base[1] + dx * MEDIO_ANCHO], [base[0] + dy * MEDIO_ANCHO, base[1] - dx * MEDIO_ANCHO]];
  const redondear = (par) => par.map((valor) => Number(valor.toFixed(3))).join(' ');
  return { linea: `M${linea.map(redondear).join('L')}`, punta: `M${punta.map(redondear).join('L')}Z` };
}
