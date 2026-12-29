"""Revisión visual con aprobación humana y sin dejar archivos.

Uso: python3 visual.py revisar [repo] [--ruta /otra/pantalla ...] [--minutos 30]
     python3 visual.py capturar [repo] --destino <carpeta> [--ruta /pantalla ...]
     python3 visual.py limpiar [repo]

Levanta la versión del último commit (antes) y la del árbol de trabajo (después) con el servidor de datos ficticios
de `[visual] servidor`, captura cada pantalla en escritorio y celular, abre en el navegador una página con el antes y
el después y espera Aprobar o Pedir cambios. Al decidir, al cerrar la pestaña o al vencer el tiempo borra todo:
capturas, perfil de Chrome y copia temporal del repo. Solo una aprobación deja registro, en .git/calidad-visual/.
Imprime APROBADO, CAMBIOS PEDIDOS: <comentario>, SIN DECISIÓN o SIN DIFERENCIAS.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import fnmatch
import html
import json
import os
import secrets
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import tomllib
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import revision

PREFIJO = "calidad-visual-"
CARPETA = "calidad-visual"
TOLERANCIA = 0
MINUTOS_MAXIMOS = 120
PASO_CAPTURA = 25
GRACIA = 60
ANCHOS = [1440, 390]
ALTO_MAXIMO = 6000
ESPERA_CIERRE = 6.0
CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "/Applications/Chromium.app/Contents/MacOS/Chromium", "google-chrome", "chromium"]


def chrome() -> str | None:
    for candidato in CHROME:
        if os.path.isabs(candidato) and os.path.isfile(candidato):
            return candidato
        if not os.path.isabs(candidato) and shutil.which(candidato):
            return shutil.which(candidato)
    return None


def configuracion(repo: Path) -> dict:
    ruta = repo / "calidad.toml"
    return tomllib.loads(ruta.read_text(encoding="utf-8")).get("visual", {}) if ruta.is_file() else {}


def archivos_visuales(repo: Path, config: dict) -> list[str]:
    import calidad

    rutas, _, borrados = calidad.cambiados(repo)
    patrones = config.get("archivos", [])
    return sorted(r for r in rutas + borrados if any(fnmatch.fnmatch(r, p) for p in patrones))


def diff_visual(repo: Path, config: dict) -> str:
    import calidad

    _, nuevos, _ = calidad.cambiados(repo)
    return revision.diff_de(repo, archivos_visuales(repo, config), nuevos)


def aprobada(repo: Path, config: dict) -> tuple[bool, str]:
    return revision.revisada(repo, diff_visual(repo, config), CARPETA, TOLERANCIA)


def _inicio(pid: int) -> str:
    """La hora de arranque del proceso según ps; vacía si no existe. Distingue un PID reciclado del original."""
    r = subprocess.run(["ps", "-p", str(pid), "-o", "lstart="], capture_output=True, text=True, check=False)
    return r.stdout.strip()


def _firma(pid: int) -> str:
    return f"{pid} {_inicio(pid)}"


def _vigente(firma: str) -> bool:
    pid, _, inicio = firma.strip().partition(" ")
    return pid.isdigit() and bool(inicio) and _inicio(int(pid)) == inicio


def _huerfana(carpeta: Path) -> bool:
    """Una carpeta de corrida es huérfana si el proceso que la creó ya no existe (mismo PID y misma hora de arranque)."""
    try:
        return not _vigente((carpeta / "dueno").read_text())
    except OSError:
        try:
            return time.time() - carpeta.stat().st_mtime > GRACIA
        except OSError:
            return False


def _matar_registrados(carpeta: Path) -> None:
    """Termina los grupos de procesos que dejó una corrida muerta, solo si siguen siendo los mismos procesos."""
    with contextlib.suppress(OSError):
        for firma in (carpeta / "procesos").read_text().splitlines():
            if _vigente(firma):
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.killpg(int(firma.split()[0]), signal.SIGKILL)


def limpiar(repo: Path | None = None) -> int:
    """Borra las carpetas de corridas anteriores cuyo proceso ya terminó, y sus copias temporales del repo."""
    borradas = 0
    for carpeta in Path(tempfile.gettempdir()).glob(PREFIJO + "*"):
        if _huerfana(carpeta):
            _matar_registrados(carpeta)
            shutil.rmtree(carpeta, ignore_errors=True)
            borradas += 1
    if repo is not None:
        lista = subprocess.run(["git", "-C", str(repo), "worktree", "list", "--porcelain"], capture_output=True,
                               text=True, check=False).stdout
        for linea in lista.splitlines():
            if linea.startswith("worktree ") and PREFIJO in linea and _huerfana(Path(linea[9:]).parent):
                subprocess.run(["git", "-C", str(repo), "worktree", "remove", "--force", linea[9:]],
                               capture_output=True, check=False)
        subprocess.run(["git", "-C", str(repo), "worktree", "prune"], capture_output=True, check=False)
    return borradas


def _puerto() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _esperar(url: str, segundos: float, proceso: subprocess.Popen) -> None:
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        if proceso.poll() is not None:
            raise RuntimeError(f"el proceso de {url} terminó con código {proceso.returncode}")
        try:
            with urllib.request.urlopen(url, timeout=2):
                return
        except urllib.error.HTTPError:
            return
        except OSError:
            pass
        time.sleep(0.3)
    raise RuntimeError(f"{url} no respondió en {segundos:.0f} s")


class Cdp:
    def __init__(self, ws):
        self.ws, self.n = ws, 0

    async def __call__(self, metodo: str, **params):
        self.n += 1
        yo = self.n
        await self.ws.send(json.dumps({"id": yo, "method": metodo, "params": params}))
        while True:
            r = json.loads(await self.ws.recv())
            if r.get("id") == yo:
                if "error" in r:
                    raise RuntimeError(f"{metodo}: {r['error']}")
                return r.get("result", {})


async def _capturar(ws_url: str, bases: dict[str, str], cookie: str, rutas: list[str], anchos: list[int],
                    destino: Path) -> list[dict]:
    import websockets

    capturas = []
    async with websockets.connect(ws_url, max_size=200_000_000) as ws:
        cdp = Cdp(ws)
        await cdp("Page.enable")
        await cdp("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "reduce"}])
        for version, base in bases.items():
            if cookie:
                nombre, _, valor = cookie.partition("=")
                await cdp("Network.setCookie", name=nombre, value=valor, url=base)
            for ruta in rutas:
                for ancho in anchos:
                    await cdp("Emulation.setDeviceMetricsOverride", width=ancho, height=900, deviceScaleFactor=1,
                              mobile=ancho < 600)
                    await asyncio.wait_for(cdp("Page.navigate", url=base + ruta), PASO_CAPTURA)
                    await asyncio.sleep(1.2)
                    metricas = await cdp("Page.getLayoutMetrics")
                    alto = min(ALTO_MAXIMO, int((metricas.get("cssContentSize") or {}).get("height", 900)))
                    r = await asyncio.wait_for(cdp("Page.captureScreenshot", format="png", captureBeyondViewport=True,
                                  clip={"x": 0, "y": 0, "width": ancho, "height": max(alto, 900), "scale": 1}),
                                             PASO_CAPTURA)
                    nombre_archivo = f"{version}-{len(capturas)}.png"
                    (destino / nombre_archivo).write_bytes(base64.b64decode(r["data"]))
                    capturas.append({"version": version, "ruta": ruta, "ancho": ancho, "archivo": nombre_archivo})
    return capturas


def _pagina(pares: list[dict], archivos: list[str]) -> str:
    cambiadas = [p for p in pares if p["cambio"]]
    iguales = [p for p in pares if not p["cambio"]]

    def bloque(p: dict) -> str:
        antes = (f'<figure><figcaption>Antes</figcaption><img src="img/{p["antes"]}"></figure>' if p["antes"]
                 else '<figure><figcaption>Antes</figcaption><p class="vacio">Sin versión anterior</p></figure>')
        return (f'<section><h2>{html.escape(p["ruta"])} <small>{p["ancho"]} px</small></h2>'
                f'<div class="par{" movil" if p["ancho"] < 600 else ""}">{antes}'
                f'<figure class="despues"><figcaption>Después</figcaption><a href="img/{p["despues"]}" target="_blank">'
                f'<img src="img/{p["despues"]}" data-antes="{p["antes"] or ""}"></a></figure></div></section>')

    lista_iguales = "".join(f"<li>{html.escape(p['ruta'])} · {p['ancho']} px</li>" for p in iguales)
    return f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Revisión visual</title><style>
body{{font:15px/1.5 -apple-system,system-ui,sans-serif;margin:0;background:#f4f4f2;color:#1d1d1b}}
header{{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #ddd;padding:14px 24px;display:flex;
gap:16px;align-items:center;flex-wrap:wrap}}
header h1{{font-size:17px;margin:0;flex:1}} textarea{{width:320px;height:38px;font:inherit;padding:6px}}
button{{font:inherit;padding:9px 18px;border:0;border-radius:6px;cursor:pointer}}
.si{{background:#1f7a3a;color:#fff}} .no{{background:#b3261e;color:#fff}}
main{{padding:20px 24px}} section{{margin-bottom:36px}} h2{{font-size:15px;margin:0 0 8px}}
small{{color:#777;font-weight:400}} .par{{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}}
.par.movil{{grid-template-columns:repeat(2,minmax(0,390px))}}
figure{{margin:0;background:#fff;border:1px solid #ddd}} figcaption{{padding:4px 8px;font-size:12px;color:#555;
border-bottom:1px solid #eee}} img{{display:block;width:100%}} .despues a{{position:relative;display:block}}
.marca{{position:absolute;border:2px solid #e0007a;background:rgba(224,0,122,.08);pointer-events:none}} .vacio{{padding:24px;color:#777}}
.listo{{padding:80px;text-align:center;font-size:18px}} details{{color:#555}}
</style></head><body><header><h1>Revisión visual · {len(cambiadas)} de {len(pares)} capturas con cambios</h1>
<textarea id="c" placeholder="Qué cambiar (opcional al aprobar)"></textarea>
<button class="si" onclick="decidir('aprobado')">Aprobar</button>
<button class="no" onclick="decidir('cambios')">Pedir cambios</button></header><main>
<p><small>Archivos de UI cambiados: {html.escape(", ".join(archivos) or "ninguno")}</small></p>
{"".join(bloque(p) for p in cambiadas)}
<details><summary>{len(iguales)} pantallas sin cambios</summary><ul>{lista_iguales}</ul></details></main>
<script>
let hecho=false;
function cargar(src){{return new Promise(ok=>{{const i=new Image();i.onload=()=>ok(i);i.src=src;}});}}
function pixeles(img,w,h){{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
x.drawImage(img,0,0);return x.getImageData(0,0,w,h).data;}}
async function marcar(img){{if(!img.dataset.antes)return;const a=await cargar('img/'+img.dataset.antes);
const d=await cargar(img.src);const w=Math.max(a.width,d.width),h=Math.max(a.height,d.height);
const pa=pixeles(a,w,h),pd=pixeles(d,w,h),celda=24,cajas=[];
for(let y=0;y<h;y+=celda)for(let x=0;x<w;x+=celda){{let dif=false;
for(let yy=y;yy<Math.min(y+celda,h)&&!dif;yy+=2)for(let xx=x;xx<Math.min(x+celda,w);xx+=2){{const k=(yy*w+xx)*4;
if(pa[k]!==pd[k]||pa[k+1]!==pd[k+1]||pa[k+2]!==pd[k+2]){{dif=true;break;}}}}
if(dif)cajas.push([x,y]);}}
const grupos=[];for(const[x,y]of cajas){{const g=grupos.find(g=>x>=g.x0-celda*2&&x<=g.x1+celda*2&&y>=g.y0-celda*2&&y<=g.y1+celda*2);
if(g){{g.x0=Math.min(g.x0,x);g.y0=Math.min(g.y0,y);g.x1=Math.max(g.x1,x+celda);g.y1=Math.max(g.y1,y+celda);}}
else grupos.push({{x0:x,y0:y,x1:x+celda,y1:y+celda}});}}
for(const g of grupos.slice(0,40)){{const m=document.createElement('span');m.className='marca';
m.style.left=(g.x0/w*100)+'%';m.style.top=(g.y0/h*100)+'%';m.style.width=((g.x1-g.x0)/w*100)+'%';
m.style.height=((g.y1-g.y0)/h*100)+'%';img.parentNode.appendChild(m);}}}}
document.querySelectorAll('.despues img').forEach(marcar);
async function decidir(a){{hecho=true;await fetch('decision',{{method:'POST',headers:{{'Content-Type':'application/json'}},
body:JSON.stringify({{accion:a,comentario:document.getElementById('c').value}})}});
document.body.innerHTML='<p class="listo">Listo. Las capturas ya se borraron; puedes cerrar esta pestaña.</p>';}}
addEventListener('pagehide',()=>{{if(!hecho)navigator.sendBeacon('cerrar');}});
setInterval(()=>{{if(!hecho)fetch('latido',{{method:'POST'}}).catch(()=>{{}});}},5000);
</script></body></html>"""


class _Decision:
    def __init__(self):
        self.evento = threading.Event()
        self.resultado: dict = {}
        self.ultimo_latido = time.monotonic()
        self.cierre: threading.Timer | None = None

    def decidir(self, resultado: dict) -> None:
        if not self.evento.is_set():
            self.resultado = resultado
            self.evento.set()

    def cerrar_pronto(self) -> None:
        self.cancelar_cierre()
        self.cierre = threading.Timer(ESPERA_CIERRE, self.decidir, args=({"accion": "cerrado"},))
        self.cierre.daemon = True
        self.cierre.start()

    def cancelar_cierre(self) -> None:
        self.ultimo_latido = time.monotonic()
        if self.cierre:
            self.cierre.cancel()
            self.cierre = None


def _servidor(carpeta: Path, pagina: str, decision: _Decision, token: str) -> ThreadingHTTPServer:
    """Sirve la página solo bajo /<token>/; el token va únicamente en la URL que se abre en el navegador."""
    imagenes = {p.name for p in carpeta.glob("*.png")}
    raiz = f"/{token}/"

    class Manejador(BaseHTTPRequestHandler):
        def log_message(self, *args):
            return

        def _responder(self, codigo: int, cuerpo: bytes, tipo: str) -> None:
            self.send_response(codigo)
            self.send_header("Content-Type", tipo)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(cuerpo)))
            self.end_headers()
            self.wfile.write(cuerpo)

        def _ruta(self) -> str | None:
            return self.path[len(raiz):] if self.path.startswith(raiz) else None

        def do_GET(self):
            ruta = self._ruta()
            if ruta is None:
                self._responder(404, b"", "text/plain")
                return
            decision.cancelar_cierre()
            if ruta == "":
                self._responder(200, pagina.encode(), "text/html; charset=utf-8")
            elif ruta.startswith("img/") and ruta[4:] in imagenes:
                self._responder(200, (carpeta / ruta[4:]).read_bytes(), "image/png")
            else:
                self._responder(404, b"", "text/plain")

        def do_POST(self):
            ruta = self._ruta()
            origen = self.headers.get("Origin")
            propio = f"http://127.0.0.1:{self.server.server_address[1]}"
            if ruta is None or (origen is not None and origen != propio):
                self._responder(403, b"", "text/plain")
                return
            largo = min(int(self.headers.get("Content-Length") or 0), 20000)
            cuerpo = self.rfile.read(largo) if largo else b""
            self._responder(204, b"", "text/plain")
            if ruta == "decision" and self.headers.get("Content-Type", "").startswith("application/json"):
                try:
                    datos = json.loads(cuerpo or b"{}")
                except ValueError:
                    datos = {}
                if datos.get("accion") in ("aprobado", "cambios"):
                    decision.decidir({"accion": datos["accion"], "comentario": str(datos.get("comentario", ""))[:4000]})
            elif ruta == "cerrar":
                decision.cerrar_pronto()
            elif ruta == "latido":
                decision.cancelar_cierre()

    servidor = ThreadingHTTPServer(("127.0.0.1", 0), Manejador)
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    return servidor


def _detener(proceso: subprocess.Popen | None) -> None:
    if proceso is None or proceso.poll() is not None:
        return
    with contextlib.suppress(ProcessLookupError, PermissionError):
        os.killpg(proceso.pid, signal.SIGTERM)
    try:
        proceso.wait(5)
    except subprocess.TimeoutExpired:
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(proceso.pid, signal.SIGKILL)


def _abrir(url: str) -> None:
    subprocess.run(["open", url] if sys.platform == "darwin" else ["xdg-open", url], check=False)


def revisar(repo: Path, rutas_extra: list[str], minutos: float, abrir=_abrir,
            destino: Path | None = None) -> tuple[str, int]:
    """Con destino, solo captura el árbol de trabajo y deja las imágenes ahí, sin pedir aprobación."""
    config = configuracion(repo)
    if not config.get("servidor"):
        return "SIN CONFIGURACIÓN: calidad.toml no tiene [visual] servidor.", 2
    navegador = chrome()
    if not navegador:
        return "SIN NAVEGADOR: no encontré Chrome ni Chromium.", 2
    limpiar(repo)
    archivos = archivos_visuales(repo, config)
    rutas = list(dict.fromkeys(config.get("pantallas", ["/"]) + rutas_extra)) or ["/"]
    minutos = min(minutos, MINUTOS_MAXIMOS)
    anchos = config.get("anchos", ANCHOS)
    diff_mostrado = diff_visual(repo, config)
    carpeta = Path(tempfile.mkdtemp(prefix=f"{PREFIJO}{os.getpid()}-"))
    (carpeta / "dueno").write_text(_firma(os.getpid()))
    procesos: list[subprocess.Popen] = []
    servidor = None

    def salir(*_):
        raise KeyboardInterrupt

    principal = threading.current_thread() is threading.main_thread()
    senales = (signal.SIGTERM, signal.SIGHUP)
    anteriores = {s: signal.signal(s, salir) for s in senales} if principal else {}
    try:
        tiene_head = subprocess.run(["git", "-C", str(repo), "rev-parse", "--verify", "-q", "HEAD"],
                                    capture_output=True, check=False).returncode == 0
        versiones = {"despues": repo}
        if tiene_head and destino is None:
            subprocess.run(["git", "-C", str(repo), "worktree", "add", "--detach", "-q", str(carpeta / "antes"), "HEAD"],
                           capture_output=True, check=True)
            for nombre in config.get("enlazar", []):
                origen, destino = repo / nombre, carpeta / "antes" / nombre
                if origen.exists() and not destino.exists():
                    destino.symlink_to(origen)
            versiones = {"antes": carpeta / "antes", "despues": repo}
        bases = {}
        bitacora = (carpeta / "servidores.log").open("w")
        for version, directorio in versiones.items():
            puerto = _puerto()
            comando = [parte.replace("{repo}", str(repo)) for parte in shlex.split(config["servidor"])]
            proceso = subprocess.Popen(comando, cwd=directorio, env={**os.environ, "PUERTO": str(puerto)},
                                       stdout=bitacora, stderr=subprocess.STDOUT, start_new_session=True)
            procesos.append(proceso)
            with (carpeta / "procesos").open("a") as registro:
                registro.write(_firma(proceso.pid) + "\n")
            bases[version] = f"http://127.0.0.1:{puerto}"
            _esperar(bases[version] + "/", 60, proceso)
        puerto_chrome = _puerto()
        procesos.append(subprocess.Popen(
            [navegador, "--headless=new", f"--remote-debugging-port={puerto_chrome}", f"--user-data-dir={carpeta / 'perfil'}",
             "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--force-color-profile=srgb", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True))
        with (carpeta / "procesos").open("a") as registro:
            registro.write(_firma(procesos[-1].pid) + "\n")
        _esperar(f"http://127.0.0.1:{puerto_chrome}/json/version", 30, procesos[-1])
        peticion = urllib.request.Request(f"http://127.0.0.1:{puerto_chrome}/json/new?about:blank", method="PUT")
        ws_url = json.load(urllib.request.urlopen(peticion, timeout=10))["webSocketDebuggerUrl"]
        limite = 30 + PASO_CAPTURA * len(rutas) * len(anchos) * len(bases)
        capturas = asyncio.run(asyncio.wait_for(
            _capturar(ws_url, bases, config.get("cookie", ""), rutas, anchos, carpeta), limite))
        for proceso in procesos:
            _detener(proceso)
        if destino is not None:
            destino.mkdir(parents=True, exist_ok=True)
            guardadas = []
            for c in capturas:
                nombre = (c["ruta"].strip("/").replace("/", "_") or "inicio") + f"-{c['ancho']}.png"
                shutil.copyfile(carpeta / c["archivo"], destino / nombre)
                guardadas.append(str(destino / nombre))
            return "CAPTURAS:\n" + "\n".join(guardadas), 0
        pares = []
        for c in (c for c in capturas if c["version"] == "despues"):
            previa = next((a for a in capturas if a["version"] == "antes" and a["ruta"] == c["ruta"]
                           and a["ancho"] == c["ancho"]), None)
            cambio = previa is None or (carpeta / previa["archivo"]).read_bytes() != (carpeta / c["archivo"]).read_bytes()
            pares.append({"ruta": c["ruta"], "ancho": c["ancho"], "antes": previa and previa["archivo"],
                          "despues": c["archivo"], "cambio": cambio})
        if not any(p["cambio"] for p in pares):
            return ("SIN DIFERENCIAS en " + ", ".join(rutas) + ". Si el cambio se ve en otra pantalla, repite con "
                    "--ruta <pantalla>; si no se ve en ninguna, explícalo en el commit con «Sin cambio visual: <razón>».", 3)
        decision = _Decision()
        token = secrets.token_urlsafe(24)
        servidor = _servidor(carpeta, _pagina(pares, archivos), decision, token)
        abrir(f"http://127.0.0.1:{servidor.server_address[1]}/{token}/")
        print("Revisión visual abierta en el navegador; esperando la decisión.", flush=True)
        decision.evento.wait(minutos * 60)
        resultado = decision.resultado or {"accion": "vencido"}
        if resultado["accion"] == "aprobado":
            diff = diff_mostrado
            if diff_visual(repo, config) != diff:
                return ("SIN DECISIÓN: los archivos de UI cambiaron mientras se revisaban; la aprobación no cuenta. "
                        "Repite la revisión con la versión final."), 1
            destino = revision._carpeta(repo).parent / CARPETA
            destino.mkdir(parents=True, exist_ok=True)
            temporal = destino / f".{os.getpid()}.tmp"
            temporal.write_text(json.dumps({"diff": diff, "comentario": resultado.get("comentario", ""),
                                            "fecha": datetime.now(timezone.utc).isoformat(), "archivos": archivos},
                                           ensure_ascii=False), encoding="utf-8")
            os.replace(temporal, destino / f"{revision.huella(diff)}.json")
            nota = resultado.get("comentario", "").strip()
            return "APROBADO" + (f". Nota: {nota}" if nota else ""), 0
        if resultado["accion"] == "cambios":
            return f"CAMBIOS PEDIDOS: {resultado.get('comentario', '').strip() or '(sin comentario)'}", 1
        return "SIN DECISIÓN: la pestaña se cerró o venció el tiempo sin aprobar.", 1
    except KeyboardInterrupt:
        return "SIN DECISIÓN: la revisión se interrumpió.", 1
    except Exception as error:  # noqa: BLE001
        bitacora_servidores = carpeta / "servidores.log"
        cola = bitacora_servidores.read_text(errors="replace")[-1500:] if bitacora_servidores.is_file() else ""
        return f"ERROR: {error}\n{cola}", 2
    finally:
        for senal, manejador in anteriores.items():
            signal.signal(senal, manejador)
        if servidor:
            servidor.shutdown()
        for proceso in procesos:
            _detener(proceso)
        subprocess.run(["git", "-C", str(repo), "worktree", "remove", "--force", str(carpeta / "antes")],
                       capture_output=True, check=False)
        subprocess.run(["git", "-C", str(repo), "worktree", "prune"], capture_output=True, check=False)
        shutil.rmtree(carpeta, ignore_errors=True)


def main() -> int:
    argumentos = sys.argv[1:]
    accion = argumentos.pop(0) if argumentos else ""
    rutas, minutos, posicionales, destino = [], 30.0, [], None
    while argumentos:
        a = argumentos.pop(0)
        if a == "--ruta" and argumentos:
            rutas.append(argumentos.pop(0))
        elif a == "--destino" and argumentos:
            destino = Path(argumentos.pop(0)).resolve()
        elif a == "--minutos" and argumentos:
            minutos = float(argumentos.pop(0))
        else:
            posicionales.append(a)
    repo = Path(subprocess.run(["git", "-C", posicionales[0] if posicionales else ".", "rev-parse", "--show-toplevel"],
                               capture_output=True, text=True, check=True).stdout.strip())
    if accion == "limpiar":
        print(f"{limpiar(repo)} carpetas temporales borradas.")
        return 0
    if accion == "capturar" and destino is None:
        print("capturar necesita --destino <carpeta>", file=sys.stderr)
        return 2
    if accion not in ("revisar", "capturar"):
        print(__doc__, file=sys.stderr)
        return 2
    import importlib.util

    if importlib.util.find_spec("websockets") is None:
        os.execvp("uv", ["uv", "run", "-q", "--no-project", "--with", "websockets", "python", __file__, *sys.argv[1:]])
    mensaje, codigo = revisar(repo, rutas, minutos, destino=destino)
    print(mensaje)
    return codigo


if __name__ == "__main__":
    sys.exit(main())
