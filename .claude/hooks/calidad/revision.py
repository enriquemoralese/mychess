"""Evidencia de revisión independiente: la prepara el agente, la registra el hook SubagentStop y la exige el candado.

Uso:
  python3 revision.py preparar [repo]   imprime la instrucción exacta para el subagente revisor
  python3 revision.py registrar         hook SubagentStop: guarda la revisión si la instrucción no se alteró
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

VERSION = "v1"
MARCA = re.compile(rf"^REVISION_CALIDAD {VERSION} repo=(?P<repo>.+) huella=(?P<huella>[0-9a-f]{{64}})$", re.M)
VEREDICTO = re.compile(r"^\W*VEREDICTO:\s*\S", re.M | re.I)
TOLERANCIA = 30
PROPORCION = 0.25
VIGENCIA_DIAS = 14
CABECERA = re.compile(r"^(\+\+\+|---) (a/|b/|/dev/null$)")
ARCHIVO_DIFF = re.compile(r"^diff --git a/(.+?) b/(.+)$", re.M)
INSTRUCCIONES = """Eres un revisor de código independiente. Solo lectura: no edites ningún archivo.
Revisa el diff indicado abajo buscando bugs reales: entradas o estados concretos que produzcan un resultado incorrecto, \
una excepción, una falla de seguridad (permisos, inyección, datos de otro usuario) o pérdida de datos. Lee los \
archivos completos del repo cuando el diff no baste. No reportes estilo ni gustos.
Demuestra cada hallazgo corriendo código real en una copia o carpeta temporal, nunca en el repo: una prueba que \
falla, un script de reproducción o un comando cuya salida muestre el resultado incorrecto. Para cada hallazgo da: \
archivo:línea, el escenario, el comando exacto, la salida que obtuviste y la salida correcta. Lo que no pudiste correr \
va aparte, bajo «No comprobado», con la razón; no cuenta en el veredicto. Borra lo que hayas creado al terminar.
Termina con una línea exactamente así: «VEREDICTO: sin hallazgos» o «VEREDICTO: N hallazgos»."""


def _git(raiz: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(raiz), *args], capture_output=True, text=True, check=True).stdout


def huella(diff: str) -> str:
    return hashlib.sha256(diff.encode("utf-8")).hexdigest()


def diff_de(raiz: Path, rutas: list[str], nuevos: set[str]) -> str:
    """El diff de esas rutas respecto a HEAD, con los archivos que git aún no rastrea, en orden estable."""
    rutas = sorted(set(rutas))
    tiene_head = subprocess.run(["git", "-C", str(raiz), "rev-parse", "--verify", "-q", "HEAD"], capture_output=True,
                                check=False).returncode == 0
    if not tiene_head:
        nuevos = set(rutas)
    viejas = [r for r in rutas if r not in nuevos]
    partes = []
    if viejas:
        partes.append(_git(raiz, "diff", "HEAD", "-M", "--no-color", "--no-ext-diff", "--", *viejas))
    for ruta in rutas:
        if ruta in nuevos and (raiz / ruta).is_file():
            r = subprocess.run(["git", "-C", str(raiz), "diff", "--no-color", "--no-index", "--", "/dev/null", ruta],
                               capture_output=True, text=True, check=False)
            partes.append(r.stdout)
    return "".join(partes)


def _carpeta(repo: Path) -> Path:
    comun = Path(_git(repo, "rev-parse", "--git-common-dir").strip())
    return (comun if comun.is_absolute() else repo / comun).resolve() / "calidad-revisiones"


def ruta_pendiente(repo: Path, firma: str) -> Path:
    return _carpeta(repo) / "pendientes" / f"{firma}.diff"


def construir_instruccion(repo: Path, firma: str) -> str:
    return (f"{INSTRUCCIONES}\n\nEl diff está en {ruta_pendiente(repo, firma)}; léelo completo antes de opinar. "
            f"El repo es {repo}.\n\nREVISION_CALIDAD {VERSION} repo={repo} huella={firma}\n")


def preparar(repo: Path, diff: str) -> str:
    firma = huella(diff)
    pendiente = ruta_pendiente(repo, firma)
    pendiente.parent.mkdir(parents=True, exist_ok=True)
    pendiente.write_text(diff, encoding="utf-8")
    return construir_instruccion(repo, firma)


def _archivos(diff: str) -> set[str]:
    return {nombre for par in ARCHIVO_DIFF.findall(diff) for nombre in par if nombre != "dev/null"}


def _lineas(diff: str) -> Counter:
    return Counter(linea for linea in diff.splitlines() if linea[:1] in "+-" and not CABECERA.match(linea))


def revisada(repo: Path, diff: str, nombre: str = "", tolerancia: int = TOLERANCIA) -> tuple[bool, str]:
    """Si hay un registro para este diff o para uno casi igual (correcciones posteriores pequeñas)."""
    carpeta = _carpeta(repo).parent / nombre if nombre else _carpeta(repo)
    if (carpeta / f"{huella(diff)}.json").is_file():
        return True, "revisión registrada para este diff"
    if tolerancia == 0:
        return False, "ningún registro corresponde exactamente a este diff"
    if not carpeta.is_dir():
        return False, "no hay revisiones registradas en este repo"
    actuales, archivos = _lineas(diff), _archivos(diff)
    limite = datetime.now(timezone.utc).timestamp() - VIGENCIA_DIAS * 86400
    mejor = None
    registros = []
    for archivo in carpeta.glob("*.json"):
        try:
            momento = archivo.stat().st_mtime
            if momento < limite:
                archivo.unlink(missing_ok=True)
                continue
            registros.append((momento, json.loads(archivo.read_text(encoding="utf-8")).get("diff", "")))
        except (OSError, ValueError, AttributeError):
            continue
    for _, revisado in sorted(registros, key=lambda r: r[0], reverse=True):
        if not archivos <= _archivos(revisado):
            continue
        revisadas = _lineas(revisado)
        distancia = sum((actuales - revisadas).values()) + sum((revisadas - actuales).values())
        mejor = distancia if mejor is None else min(mejor, distancia)
        if distancia <= min(tolerancia, PROPORCION * sum(revisadas.values())):
            return True, f"revisión registrada; {distancia} líneas cambiaron después"
    if mejor is None:
        return False, "ninguna revisión registrada cubre estos archivos"
    return False, f"el diff cambió {mejor} líneas desde la última revisión de estos archivos"


def _texto(contenido) -> str:
    if isinstance(contenido, str):
        return contenido
    if isinstance(contenido, list):
        return "".join(b.get("text", "") for b in contenido if isinstance(b, dict) and b.get("type") == "text")
    return ""


def leer_transcript(ruta: Path) -> tuple[str, str, str]:
    """La primera instrucción del usuario al subagente, su reporte final y las entradas de sus herramientas."""
    instruccion, reporte, herramientas = "", "", []
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        try:
            evento = json.loads(linea)
        except json.JSONDecodeError:
            continue
        mensaje = evento.get("message") or {}
        if evento.get("type") == "user" and not instruccion:
            texto = _texto(mensaje.get("content"))
            if texto and not texto.lstrip().startswith("<"):
                instruccion = texto
        if evento.get("type") == "assistant":
            for bloque in mensaje.get("content") or []:
                if not isinstance(bloque, dict):
                    continue
                if bloque.get("type") == "tool_use" and bloque.get("name") == "SubagentHandback":
                    reporte = str((bloque.get("input") or {}).get("message") or reporte)
                elif bloque.get("type") == "tool_use":
                    herramientas.append(json.dumps(bloque.get("input") or {}, ensure_ascii=False))
                elif bloque.get("type") == "text" and bloque.get("text", "").strip():
                    reporte = bloque["text"]
    return instruccion, reporte, "\n".join(herramientas)


def registrar(datos: dict) -> str | None:
    """Guarda la revisión si el subagente recibió exactamente la instrucción de `preparar` y dio veredicto."""
    if not datos.get("agent_type") or not datos.get("agent_transcript_path"):
        return None
    instruccion, reporte, herramientas = leer_transcript(Path(datos["agent_transcript_path"]))
    reporte = reporte or datos.get("last_assistant_message") or ""
    marca = MARCA.search(instruccion)
    if not marca:
        return None
    repo, firma = Path(marca["repo"]), marca["huella"]
    if not repo.is_dir():
        return "revisión ignorada: el repo no existe"
    if instruccion.strip() != construir_instruccion(repo, firma).strip():
        return "revisión ignorada: la instrucción no es la que generó `revision.py preparar`"
    pendiente = ruta_pendiente(repo, firma)
    if (_carpeta(repo) / f"{firma}.json").is_file():
        return None
    if not pendiente.is_file():
        return "revisión ignorada: no existe el diff pendiente; corre `revision.py preparar` otra vez"
    diff = pendiente.read_text(encoding="utf-8")
    if huella(diff) != firma:
        return "revisión ignorada: el diff pendiente no corresponde a su huella"
    if str(pendiente) not in herramientas and pendiente.name not in herramientas:
        return "revisión ignorada: el subagente no abrió el diff"
    if not VEREDICTO.search(reporte):
        return "revisión ignorada: el reporte no termina con VEREDICTO"
    carpeta = _carpeta(repo)
    carpeta.mkdir(parents=True, exist_ok=True)
    temporal = carpeta / f".{marca['huella']}.{os.getpid()}.tmp"
    temporal.write_text(json.dumps({
        "huella": marca["huella"], "repo": str(repo), "agente": datos.get("agent_id"), "tipo": datos.get("agent_type"),
        "fecha": datetime.now(timezone.utc).isoformat(), "reporte": reporte, "diff": diff,
    }, ensure_ascii=False), encoding="utf-8")
    os.replace(temporal, carpeta / f"{marca['huella']}.json")
    pendiente.unlink(missing_ok=True)
    return None


def main() -> int:
    accion = sys.argv[1] if len(sys.argv) > 1 else ""
    if accion == "registrar":
        global_ = Path.home() / ".claude" / "calidad" / "revision.py"
        if global_.is_file() and global_.resolve() != Path(__file__).resolve():
            return 0
        try:
            aviso = registrar(json.load(sys.stdin))
        except Exception as error:  # noqa: BLE001
            aviso = f"revisión no registrada: {type(error).__name__}: {error}"
        if aviso:
            print(aviso, file=sys.stderr)
        return 0
    if accion == "preparar":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import calidad

        repo = Path(_git(Path(sys.argv[2] if len(sys.argv) > 2 else "."), "rev-parse", "--show-toplevel").strip())
        rutas, nuevos = calidad.rutas_a_revisar(repo)
        if not rutas:
            print("No hay cambios de código que revisar.", file=sys.stderr)
            return 1
        print(preparar(repo, diff_de(repo, rutas, nuevos)))
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
