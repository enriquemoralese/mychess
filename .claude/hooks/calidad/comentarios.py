"""Detecta comentarios prohibidos por el estándar de calidad.

Se permiten solo: encabezados de licencia, supresiones de lint sin texto adicional, shebangs y declaraciones
de codificación, y restricciones externas marcadas con el prefijo EXTERNO:. Los docstrings no son comentarios.
"""

from __future__ import annotations

import io
import re
import sys
import tokenize
from dataclasses import dataclass
from pathlib import Path

SUPRESION_PY = re.compile(r"^#\s*(noqa(:\s*[A-Z]+[0-9]+(\s*,\s*[A-Z]+[0-9]+)*)?|type:\s*ignore(\[[\w\-, ]+\])?|pragma:\s*no cover|fmt:\s*(off|on|skip))\s*$")
SUPRESION_JS = re.compile(r"^(//|/\*)\s*(biome-ignore\s+\S+|eslint-disable(-next-line|-line)?\s+[\w/@\-, ]+|@ts-expect-error|prettier-ignore)\b")
LICENCIA = re.compile(r"SPDX-License-Identifier|Copyright \(c\)|Licensed under", re.I)
EXTERNO = re.compile(r"^(#|//|/\*|--|<!--|\{#)\s*EXTERNO:\s*\S")
CODIFICACION = re.compile(r"^#.*coding[:=]")

PY = {".py"}
JS = {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx"}
CSS = {".css", ".scss"}
HTML = {".html", ".htm", ".jinja", ".j2", ".svelte", ".vue", ".astro"}
SQL = {".sql"}
SH = {".sh", ".bash", ".zsh"}
EXTENSIONES = PY | JS | CSS | HTML | SQL | SH


@dataclass(frozen=True)
class Hallazgo:
    ruta: str
    linea: int
    texto: str


def _permitido(comentario: str, linea: int) -> bool:
    c = comentario.strip()
    if linea == 1 and c.startswith("#!"):
        return True
    return bool(LICENCIA.search(c) or EXTERNO.match(c) or SUPRESION_PY.match(c) or SUPRESION_JS.match(c) or (linea <= 2 and CODIFICACION.match(c)))


def _python(texto: str) -> list[tuple[int, str]]:
    try:
        fichas = list(tokenize.generate_tokens(io.StringIO(texto).readline))
    except (tokenize.TokenError, SyntaxError, IndentationError):
        return []
    return [(f.start[0], f.string) for f in fichas if f.type == tokenize.COMMENT]


def _fuera_de_cadena(linea: str, inicio: int) -> bool:
    antes = re.sub(r"\\.", "", linea[:inicio])
    return antes.count('"') % 2 == 0 and antes.count("'") % 2 == 0 and antes.count("`") % 2 == 0


def _por_marcas(texto: str, de_linea: list[str], de_bloque: list[tuple[str, str]]) -> list[tuple[int, str]]:
    hallados: list[tuple[int, str]] = []
    abierto: tuple[str, int] | None = None
    for n, linea in enumerate(texto.splitlines(), 1):
        if abierto:
            fin = linea.find(abierto[0])
            if fin == -1:
                continue
            linea, abierto = linea[fin + len(abierto[0]):], None
        posiciones = []
        for marca in de_linea:
            for m in re.finditer(re.escape(marca), linea):
                if marca == "//" and m.start() > 0 and linea[m.start() - 1] == ":":
                    continue
                if marca == "#" and m.start() > 0 and not linea[m.start() - 1].isspace():
                    continue
                if _fuera_de_cadena(linea, m.start()):
                    posiciones.append((m.start(), marca, None))
                    break
        for apertura, cierre in de_bloque:
            i = linea.find(apertura)
            if i != -1 and _fuera_de_cadena(linea, i):
                posiciones.append((i, apertura, cierre))
        if not posiciones:
            continue
        inicio, _, cierre = min(posiciones)
        hallados.append((n, linea[inicio:].strip()))
        if cierre and cierre not in linea[inicio + 2:]:
            abierto = (cierre, n)
    return hallados


def comentarios(ruta: str, texto: str) -> list[tuple[int, str]]:
    ext = Path(ruta).suffix.lower()
    if ext in PY:
        return _python(texto)
    if ext in JS:
        return _por_marcas(texto, ["//"], [("/*", "*/")])
    if ext in CSS:
        return _por_marcas(texto, [], [("/*", "*/")])
    if ext in HTML:
        return _por_marcas(texto, ["//"], [("<!--", "-->"), ("{#", "#}"), ("/*", "*/")])
    if ext in SQL:
        return _por_marcas(texto, ["--"], [("/*", "*/")])
    if ext in SH:
        return _por_marcas(texto, ["#"], [])
    return []


def revisar(ruta: str, texto: str) -> list[Hallazgo]:
    return [Hallazgo(ruta, n, c[:100]) for n, c in comentarios(ruta, texto) if not _permitido(c, n)]


if __name__ == "__main__":
    total = []
    for nombre in sys.argv[1:]:
        total += revisar(nombre, Path(nombre).read_text(encoding="utf-8", errors="replace"))
    for h in total:
        print(f"{h.ruta}:{h.linea}: {h.texto}")
    sys.exit(1 if total else 0)
