"""Borra los comentarios prohibidos de los archivos indicados, sin tocar el código.

Uso: python3 purgar.py <archivo>... Después de purgar, corre el lint y las pruebas del repo.
"""

from __future__ import annotations

import io
import re
import sys
import tokenize
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comentarios

CIERRES = {"/*": "*/", "<!--": "-->", "{#": "#}"}
SUPRESION_CON_TEXTO = re.compile(r"^(#\s*noqa:\s*[A-Z]+[0-9]+(\s*,\s*[A-Z]+[0-9]+)*)\b.*$")


def _python(texto: str) -> str:
    lineas = texto.splitlines(keepends=True)
    fichas = list(tokenize.generate_tokens(io.StringIO(texto).readline))
    for f in reversed([f for f in fichas if f.type == tokenize.COMMENT]):
        n, col = f.start
        if comentarios._permitido(f.string, n):
            continue
        linea = lineas[n - 1]
        fin = "\n" if linea.endswith("\n") else ""
        supresion = SUPRESION_CON_TEXTO.match(f.string)
        if supresion:
            lineas[n - 1] = linea[:col] + supresion.group(1) + fin
            continue
        if not linea[:col].strip():
            lineas[n - 1] = ""
        else:
            lineas[n - 1] = linea[:col].rstrip() + fin
    return "".join(lineas)


def _marcas(ruta: str, texto: str) -> str:
    lineas = texto.splitlines(keepends=True)
    for n, comentario in reversed(comentarios.comentarios(ruta, texto)):
        if comentarios._permitido(comentario, n):
            continue
        linea = lineas[n - 1]
        fin = "\n" if linea.endswith("\n") else ""
        col = linea.find(comentario.split("\n")[0][:20])
        apertura = next((a for a in CIERRES if comentario.startswith(a)), None)
        cierre = CIERRES.get(apertura) if apertura else None
        if cierre and cierre not in comentario[len(apertura):]:
            ultima = next((i for i in range(n, len(lineas)) if cierre in lineas[i]), None)
            if ultima is None:
                continue
            resto = lineas[ultima].split(cierre, 1)[1]
            for i in range(n, ultima + 1):
                lineas[i] = ""
            antes = linea[:col].rstrip()
            lineas[n - 1] = (antes + (" " + resto.strip() if resto.strip() else "") + fin) if antes or resto.strip() else ""
            continue
        if cierre:
            j = linea.find(cierre, col + len(apertura))
            nueva = (linea[:col] + linea[j + len(cierre):]).rstrip()
        else:
            nueva = linea[:col].rstrip()
        lineas[n - 1] = (nueva + fin) if nueva.strip() else ""
    return "".join(lineas)


def purgar(ruta: str, texto: str) -> str:
    if Path(ruta).suffix.lower() in comentarios.PY:
        return _python(texto)
    return _marcas(ruta, texto)


if __name__ == "__main__":
    for nombre in sys.argv[1:]:
        ruta = Path(nombre)
        original = ruta.read_text(encoding="utf-8")
        nuevo = purgar(nombre, original)
        if nuevo != original:
            ruta.write_text(nuevo, encoding="utf-8")
            print(f"{nombre}: {len(comentarios.revisar(nombre, original)) - len(comentarios.revisar(nombre, nuevo))} comentarios borrados")
