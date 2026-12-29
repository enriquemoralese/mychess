"""Candado de calidad antes de cada commit: lint, comentarios y esquema, proporcional a lo que cambió.

Uso: python3 calidad.py [raíz del repo] [texto del comando de commit, para leer «Sin prueba:» y «Revisado:»]. Sale con 0 si todo pasa y con 2 si algo falla o falta configuración.
"""

from __future__ import annotations

import fnmatch
import os
import re
import subprocess
import sys
import tomllib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comentarios

KIT = Path(__file__).resolve().parent
LENGUAJES = {"python": comentarios.PY, "js": comentarios.JS, "css": comentarios.CSS, "html": comentarios.HTML, "sql": comentarios.SQL}
PRUEBA = re.compile(r"(^|/)(tests?|__tests__|spec|e2e|cypress)/|(^|/)(test_[^/]*|[^/]*_test|tests|conftest)\.py$"
                    r"|\.(test|spec|e2e)\.[cm]?[jt]sx?$")
CODIGO = comentarios.PY | comentarios.JS | comentarios.SQL
UMBRAL_REVISION = 50
SIN_PRUEBA = "Sin prueba:"
MARCA = r"(?:^|\n|-m\s*[\"'$]+)\s*{}\s*\S"
TABLA = re.compile(r"create\s+table\s+(if\s+not\s+exists\s+)?([\w.\"]+)\s*\((.*?)\n\);", re.I | re.S)

ADOPTAR = """Este repo todavía no adopta el estándar de calidad (falta calidad.toml en la raíz).
Antes de hacer commit, adóptalo siguiendo {kit}/ESTANDAR.md, sección «Adoptar en un repo»:
copia las plantillas, corrige el lint a cero, agrega la prueba de calidad y el hook del repo, y vuelve a intentar."""


def _git(raiz: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(raiz), *args], capture_output=True, text=True, check=True).stdout


def cambiados(raiz: Path) -> tuple[list[str], set[str], list[str]]:
    """Archivos con cambios respecto a HEAD (en el índice, en el árbol o nuevos), cuáles no están en git y cuáles se borraron."""
    salida = _git(raiz, "status", "--porcelain", "-z", "--untracked-files=all")
    rutas, nuevos, borrados = [], set(), []
    partes = salida.split("\0")
    i = 0
    while i < len(partes):
        entrada = partes[i]
        i += 1
        if len(entrada) < 4:
            continue
        estado, ruta = entrada[:2], entrada[3:]
        if "R" in estado:
            i += 1
        if not (raiz / ruta).is_file():
            if "D" in estado:
                borrados.append(ruta)
            continue
        rutas.append(ruta)
        if estado == "??":
            nuevos.add(ruta)
    return rutas, nuevos, borrados


def mensaje_del_commit(raiz: Path, comando: str) -> str:
    """El texto donde buscar «Sin prueba:» y «Revisado:»: el comando, el archivo de -F y, al enmendar, el mensaje vigente."""
    partes = [comando]
    archivo = re.search(r"(?:-F|--file)[ =]?\s*([\"']?)([^\s\"']+)\1", comando)
    if archivo and archivo.group(2) != "-":
        ruta = (raiz / os.path.expanduser(archivo.group(2)))
        if ruta.is_file():
            partes.append("\n" + ruta.read_text(encoding="utf-8", errors="replace"))
    if "--amend" in comando:
        partes.append("\n" + subprocess.run(["git", "-C", str(raiz), "log", "-1", "--format=%B"], capture_output=True,
                                             text=True, check=False).stdout)
    return "".join(partes)


def tiene_marca(mensaje: str, marca: str) -> bool:
    return re.search(MARCA.format(re.escape(marca)), mensaje, re.I) is not None


def _coincide(ruta: str, patrones: list[str]) -> bool:
    return any(fnmatch.fnmatch(ruta, p) for p in patrones)


def _correr(nombre: str, comando: str, raiz: Path) -> str | None:
    r = subprocess.run(comando, shell=True, cwd=raiz, capture_output=True, text=True, check=False)  # noqa: S602
    if r.returncode == 0:
        return None
    return f"[{nombre}] falló `{comando}`:\n{(r.stdout + r.stderr).strip()[-4000:]}"


def revisar_migracion(ruta: str, texto: str, exigir_rls: bool) -> list[str]:
    problemas = []
    for m in TABLA.finditer(texto):
        tabla, cuerpo = m.group(2), m.group(3)
        if "primary key" not in cuerpo.lower():
            problemas.append(f"{ruta}: la tabla {tabla} no tiene primary key.")
        nombre = tabla.split(".")[-1].strip('"')
        if exigir_rls and not re.search(rf"alter\s+table\s+[\w.\"]*{re.escape(nombre)}\"?\s+enable\s+row\s+level\s+security", texto, re.I):
            problemas.append(f"{ruta}: la tabla {tabla} no activa row level security en la misma migración.")
    return problemas


def lineas_cambiadas(raiz: Path, rutas: list[str], nuevos: set[str]) -> int:
    """Líneas agregadas y quitadas en esas rutas respecto a HEAD; un renombrado cuenta solo lo que cambió."""
    objetivo = set(rutas)
    total = 0
    tiene_head = subprocess.run(["git", "-C", str(raiz), "rev-parse", "--verify", "-q", "HEAD"], capture_output=True,
                                check=False).returncode == 0
    if tiene_head:
        partes = _git(raiz, "diff", "HEAD", "-M", "--numstat", "-z").split("\0")
        i = 0
        while i < len(partes):
            campos = partes[i].split("\t")
            i += 1
            if len(campos) < 3:
                continue
            ruta = campos[2]
            if not ruta:
                ruta = partes[i + 1] if i + 1 < len(partes) else ""
                i += 2
            if ruta in objetivo:
                total += sum(int(c) for c in campos[:2] if c.isdigit())
    for ruta in rutas:
        if ruta in nuevos or not tiene_head:
            archivo = raiz / ruta
            if archivo.is_file():
                total += len(archivo.read_text(encoding="utf-8", errors="replace").splitlines())
    return total


def es_prueba(ruta: str) -> bool:
    return bool(PRUEBA.search(ruta)) and Path(ruta).suffix.lower() in CODIGO


def _clasificar(config: dict, rutas: list[str], borrados: list[str]) -> tuple[list[str], list[str], list[str]]:
    """Código cambiado, código borrado y archivos sensibles (migraciones incluidas), según calidad.toml."""
    reglas = config.get("verificacion", {})
    exentos = reglas.get("excluir", []) + config.get("comentarios", {}).get("excluir", [])
    migraciones = config.get("esquema", {}).get("migraciones", [])

    def es_codigo(r: str) -> bool:
        return Path(r).suffix.lower() in CODIGO and not PRUEBA.search(r) and not _coincide(r, exentos)

    sensibles = [r for r in rutas + borrados if not es_prueba(r) and _coincide(r, migraciones + reglas.get("sensibles", []))]
    return [r for r in rutas if es_codigo(r)], [r for r in borrados if es_codigo(r)], sensibles


def rutas_a_revisar(raiz: Path) -> tuple[list[str], set[str]]:
    """Las rutas cuyo diff revisa el subagente: el mismo conjunto que mide el candado."""
    config = tomllib.loads((raiz / "calidad.toml").read_text(encoding="utf-8")) if (raiz / "calidad.toml").is_file() else {}
    rutas, nuevos, borrados = cambiados(raiz)
    codigo, codigo_borrado, sensibles = _clasificar(config, rutas, borrados)
    return sorted(set(codigo + codigo_borrado + sensibles)), nuevos


def revisar_verificacion(raiz: Path, config: dict, rutas: list[str], nuevos: set[str], mensaje: str,
                         borrados: list[str] | None = None) -> list[str]:
    borrados = borrados or []
    codigo, codigo_borrado, sensibles = _clasificar(config, rutas, borrados)
    fallas = []
    if codigo and not any(es_prueba(r) for r in rutas) and not tiene_marca(mensaje, SIN_PRUEBA):
        fallas.append("[pruebas] Cambiaste código sin tocar ninguna prueba. Agrega o ajusta la prueba que demuestra el "
                      "cambio (si es un bug, la de regresión que fallaba antes). Si de verdad no aplica, explícalo en el "
                      f"mensaje del commit con una línea «{SIN_PRUEBA} <razón>».\n  Código: " + ", ".join(codigo[:10]))
    lineas = lineas_cambiadas(raiz, codigo + codigo_borrado, nuevos) if codigo or codigo_borrado else 0
    umbral = config.get("verificacion", {}).get("umbral_revision", UMBRAL_REVISION)
    if lineas > umbral or sensibles:
        import revision

        a_revisar = sorted(set(codigo + codigo_borrado + sensibles))
        ok, estado = revision.revisada(raiz, revision.diff_de(raiz, a_revisar, nuevos))
        if not ok:
            motivo = f"{lineas} líneas de código" if lineas > umbral else "toca " + ", ".join(sensibles[:5])
            fallas.append(f"[revisión] Cambio grande ({motivo}) sin revisión independiente válida ({estado}).\n"
                          f"  1. Corre: python3 {KIT}/revision.py preparar {raiz}\n"
                          "  2. Lanza un subagente revisor (Agent, tipo general-purpose) y pásale esa salida completa y sin "
                          "cambios como instrucción; el hook SubagentStop registra su revisión.\n"
                          f"  3. Corrige lo que encuentre. Si las correcciones pasan de {revision.TOLERANCIA} líneas, repite "
                          "la revisión. Después vuelve a intentar el commit.")
    return fallas


SIN_VISUAL = "Sin cambio visual:"


def revisar_visual(raiz: Path, config: dict, rutas: list[str], mensaje: str) -> list[str]:
    """Un cambio de UI necesita la aprobación de Enrique en `visual.py revisar`, salvo donde no hay navegador (nube)."""
    reglas = config.get("visual", {})
    patrones = reglas.get("archivos", [])
    if not patrones or not reglas.get("servidor") or not any(_coincide(r, patrones) for r in rutas) \
            or tiene_marca(mensaje, SIN_VISUAL):
        return []
    import visual

    if not visual.chrome():
        return []
    ok, estado = visual.aprobada(raiz, reglas)
    if ok:
        return []
    return [f"[visual] Cambio de UI sin aprobación ({estado}). Corre en segundo plano "
            f"`python3 {KIT}/visual.py revisar {raiz}` (agrega --ruta <pantalla> si el cambio está en otra), espera a "
            "que Enrique apruebe en la página que se abre y vuelve a intentar. Si pide cambios, corrígelos y repite. "
            f"Si el cambio no se ve en pantalla, explícalo en el commit con «{SIN_VISUAL} <razón>»."]


def revisar_rama(raiz: Path, config: dict) -> list[str]:
    protegidas = config.get("git", {}).get("protegidas", ["main", "master"])
    rama = _git(raiz, "branch", "--show-current").strip()
    if rama not in protegidas or subprocess.run(["git", "-C", str(raiz), "rev-parse", "-q", "--verify", "HEAD"],
                                                 capture_output=True, check=False).returncode != 0:
        return []
    return [f"[rama] Estás en {rama}, que solo recibe merges. Pasa el trabajo a la rama de desarrollo "
            f"(git switch -c <rama> o git switch <rama>), haz ahí el commit y fusiona cuando las pruebas pasen. "
            f"Se configura en [git] protegidas de calidad.toml."]


def revisar(raiz: Path, mensaje: str = "") -> list[str]:
    config_ruta = raiz / "calidad.toml"
    if not config_ruta.is_file():
        return [ADOPTAR.format(kit=KIT)]
    config = tomllib.loads(config_ruta.read_text(encoding="utf-8"))
    rutas, nuevos, borrados = cambiados(raiz)
    excluir = config.get("comentarios", {}).get("excluir", [])
    esquema = config.get("esquema", {})
    migraciones = esquema.get("migraciones", [])
    fallas: list[str] = revisar_rama(raiz, config)

    for lenguaje, comando in config.get("lint", {}).items():
        extensiones = LENGUAJES.get(lenguaje, {f".{lenguaje}"})
        if any(Path(r).suffix.lower() in extensiones for r in rutas):
            falla = _correr(f"lint {lenguaje}", comando, raiz)
            if falla:
                fallas.append(falla)

    hallazgos = []
    for ruta in rutas:
        if Path(ruta).suffix.lower() not in comentarios.EXTENSIONES or _coincide(ruta, excluir):
            continue
        if _coincide(ruta, migraciones) and ruta not in nuevos:
            continue
        texto = (raiz / ruta).read_text(encoding="utf-8", errors="replace")
        hallazgos += comentarios.revisar(ruta, texto)
    if hallazgos:
        lista = "\n".join(f"  {h.ruta}:{h.linea}: {h.texto}" for h in hallazgos[:200])
        extra = f"\n  … y {len(hallazgos) - 200} más" if len(hallazgos) > 200 else ""
        fallas.append(f"[comentarios] {len(hallazgos)} comentarios prohibidos en archivos que tocaste "
                      f"(se borran todos los del archivo al tocarlo; ver ESTANDAR.md):\n{lista}{extra}")

    fallas += revisar_verificacion(raiz, config, rutas, nuevos, mensaje_del_commit(raiz, mensaje), borrados)
    fallas += revisar_visual(raiz, config, rutas + borrados, mensaje_del_commit(raiz, mensaje))

    nuevas = [r for r in rutas if _coincide(r, migraciones)]
    if nuevas:
        for ruta in nuevas:
            if ruta.endswith(".sql"):
                fallas += revisar_migracion(ruta, (raiz / ruta).read_text(encoding="utf-8"), esquema.get("rls", False))
        if esquema.get("auditor"):
            falla = _correr("esquema", esquema["auditor"], raiz)
            if falla:
                fallas.append(falla)
    return fallas


def excluido(raiz: Path) -> bool:
    lista = KIT / "excluidos"
    if not lista.is_file():
        return False
    for linea in lista.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if linea and not linea.startswith("#") and Path(os.path.expanduser(linea)).resolve() == raiz.resolve():
            return True
    return False


def main() -> int:
    inicio = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    try:
        raiz = Path(_git(inicio, "rev-parse", "--show-toplevel").strip())
    except (subprocess.CalledProcessError, FileNotFoundError):
        return 0
    if excluido(raiz):
        return 0
    try:
        fallas = revisar(raiz, sys.argv[2] if len(sys.argv) > 2 else "")
    except Exception as error:  # noqa: BLE001
        print(f"El candado de calidad falló al revisar {raiz}: {type(error).__name__}: {error}", file=sys.stderr)
        return 2
    if fallas:
        print(f"Commit bloqueado por el candado de calidad en {raiz}:\n\n" + "\n\n".join(fallas), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
