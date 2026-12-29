"""Hook PreToolUse de Claude Code: corre el candado de calidad antes de cada git commit del agente."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
INICIO = r"(?:^|&&|\|\||;|\n|\(|\bthen\b|\bdo\b)\s*(?:\w+=\S+\s+)*"
COMMIT = re.compile(INICIO + r"git\b((?:\s+(?:-C|-c)\s+(?:\"[^\"]*\"|'[^']*'|\S+)|\s+--[\w-]+(?:=\S+)?)*)\s+commit\b")
CD = re.compile(INICIO + r"cd\s+(\"[^\"]+\"|'[^']+'|[^\s;&|]+)")
DIR_GIT = re.compile(r"-C\s+(\"[^\"]*\"|'[^']*'|\S+)")


HEREDOC = re.compile(r"<<-?\s*([\"']?)(\w+)\1[^\n]*\n.*?\n[ \t]*\2[ \t]*(?=\n|$)", re.S)


def sin_heredocs(comando: str) -> str:
    """El comando sin el cuerpo de sus heredocs: ese texto se escribe en un archivo, no se ejecuta."""
    return HEREDOC.sub("<<heredoc", comando)


def _ruta(texto: str) -> str:
    return os.path.expanduser(texto.strip("\"'"))


def _directorio(comando: str, cwd: str) -> Path | None:
    """El repo donde corre el primer git commit del comando, o None si el comando no hace commit."""
    comando = sin_heredocs(comando)
    commit = COMMIT.search(comando)
    if not commit:
        return None
    actual = Path(cwd or os.getcwd())
    for cd in CD.finditer(comando[:commit.start() + 1]):
        actual = (actual / _ruta(cd.group(1))).resolve()
    opciones = DIR_GIT.search(commit.group(1) or "")
    return (actual / _ruta(opciones.group(1))).resolve() if opciones else actual


def main() -> int:
    try:
        datos = json.load(sys.stdin)
    except (json.JSONDecodeError, ValueError):
        return 0
    comando = (datos.get("tool_input") or {}).get("command") or ""
    directorio = _directorio(comando, datos.get("cwd") or "")
    if directorio is None or not directorio.is_dir():
        return 0
    propio = directorio
    try:
        propio = Path(subprocess.run(["git", "-C", str(directorio), "rev-parse", "--show-toplevel"],
                                     capture_output=True, text=True, check=True).stdout.strip())
    except (subprocess.CalledProcessError, FileNotFoundError):
        return 0
    global_ = Path.home() / ".claude" / "calidad" / "hook.py"
    if global_.is_file() and global_.resolve() != (AQUI / "hook.py").resolve():
        return 0
    r = subprocess.run([sys.executable, str(AQUI / "calidad.py"), str(propio), comando], capture_output=True, text=True, check=False)
    if r.returncode != 0:
        sys.stderr.write(r.stderr or r.stdout or "El candado de calidad falló sin mensaje.")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
