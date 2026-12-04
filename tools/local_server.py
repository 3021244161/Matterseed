"""Serve Matterseed on loopback, archive player-triggered captures and search them locally."""
import argparse
import base64
import datetime as dt
import functools
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_RECORDS = ROOT / "local-data" / "captures"
MAX_BODY = 56 * 1024 * 1024
ID = re.compile(r"MS-[0-9]{8}-[a-f0-9]{32}\Z")
LOOPBACK = {"127.0.0.1", "localhost", "[::1]"}


def read_json(path):
    return json.loads(path.read_text(encoding="utf8"))


def json_bytes(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf8")


def png_bytes(value, max_pixels):
    prefix = "data:image/png;base64,"
    if not isinstance(value, str) or not value.startswith(prefix):
        raise ValueError("缺少 PNG 现场图")
    data = base64.b64decode(value[len(prefix):], validate=True)
    if len(data) < 45 or data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR" or data[-8:-4] != b"IEND":
        raise ValueError("PNG 格式无效")
    width, height = struct.unpack(">II", data[16:24])
    if not width or not height or width * height > max_pixels:
        raise ValueError("图像尺寸超出限制")
    return data, (width, height)


class CaptureStore:
    def __init__(self, directory):
        self.path = Path(directory).resolve()
        self.lock = threading.Lock()

    def record(self, payload):
        if not isinstance(payload, dict) or payload.get("format") != "matterseed.capture" or payload.get("version") != 1:
            raise ValueError("现场记录格式无效")
        key = payload.get("id")
        if not isinstance(key, str) or not ID.fullmatch(key):
            raise ValueError("记录编号无效")
        seed, ui = payload.get("seed"), payload.get("ui")
        if not isinstance(seed, dict) or not isinstance(ui, dict) or seed.get("format") != "matterseed.world":
            raise ValueError("没有完整的世界状态")
        level, ecology = seed.get("engine"), seed.get("systems")
        if not isinstance(level, dict) or not isinstance(ecology, dict) or not isinstance(level.get("data"), str):
            raise ValueError("世界数据不完整")
        if (level.get("width"), level.get("height")) != (416,232) or not isinstance(level.get("tick"),int) or level.get("tick") != ecology.get("tick") or level.get("tick") != ui.get("tick"):
            raise ValueError("画面和模拟状态没有对齐")
        if not isinstance(seed.get("name"),str) or not 0 < len(seed["name"]) <= 48:
            raise ValueError("世界名称无效")
        if len(json_bytes(ui)) > 256 * 1024:
            raise ValueError("操作上下文过大")
        captured = dt.datetime.fromisoformat(str(payload.get("capturedAt","")).replace("Z","+00:00"))
        if captured.tzinfo is None:
            raise ValueError("截图时刻必须包含时区")
        screen, screen_size = png_bytes(payload.get("screen"), 12_000_000)
        world, world_size = png_bytes(payload.get("worldImage"), 416*232)
        if world_size != (416,232):
            raise ValueError("画布尺寸无效")
        seed_data = json_bytes(seed)
        digest=hashlib.sha256(seed_data+b"\0"+json_bytes(ui)+b"\0"+screen+b"\0"+world).hexdigest()
        meta={"id":key,"capturedAt":captured.isoformat(),"receivedAt":dt.datetime.now(dt.timezone.utc).isoformat(),
              "world":seed["name"],"mode":seed.get("mode"),"biome":seed.get("biome"),"tick":level["tick"],
              "build":str(ui.get("build",""))[:64],"screenSize":list(screen_size),"digest":digest,"ui":ui}
        with self.lock:
            self.path.mkdir(parents=True,exist_ok=True)
            final = self.path / key
            if final.exists():
                prior = read_json(final/"context.json")
                if prior["digest"] != digest:
                    raise ValueError("记录编号冲突")
                return prior
            with tempfile.TemporaryDirectory(dir=self.path,prefix=".writing-") as temp:
                stage=Path(temp)/key;stage.mkdir()
                (stage/"screen.png").write_bytes(screen)
                (stage/"world.png").write_bytes(world)
                (stage/"state.matterseed.json").write_bytes(seed_data)
                (stage/"context.json").write_bytes(json_bytes(meta))
                os.replace(stage,final)
        return meta

    def list(self, query="", limit=10):
        if not self.path.is_dir(): return []
        matches=[]
        for p in self.path.glob("MS-*/context.json"):
            if not ID.fullmatch(p.parent.name): continue
            m=read_json(p)
            haystack=" ".join(str(m.get(k,"")) for k in ["id","world","mode","biome","capturedAt","receivedAt","build"])
            ui=m.get("ui",{})
            haystack+=" "+" ".join(str(ui.get(k,"")) for k in ["materialName","material","tool","fieldMode","focus"])
            probe=ui.get("probe") or {}
            if isinstance(probe,dict) and isinstance(probe.get("material"),dict):haystack+=" "+str(probe["material"].get("name",""))
            if all(token in haystack.casefold() for token in query.casefold().split()):
                matches.append(m)
        return sorted(matches,key=lambda r:(r["capturedAt"],r["receivedAt"]),reverse=True)[:limit]

    def show(self, key):
        if not ID.fullmatch(key): raise ValueError("记录编号无效")
        return read_json(self.path/key/"context.json")


class LocalHandler(SimpleHTTPRequestHandler):
    def __init__(self,*args,store,origins,**kwargs):
        self.store,self.origins=store,origins
        super().__init__(*args,**kwargs)

    def end_headers(self):
        origin=self.headers.get("Origin")
        if origin in self.origins:
            self.send_header("Access-Control-Allow-Origin",origin)
            self.send_header("Vary","Origin")
        self.send_header("X-Content-Type-Options","nosniff")
        super().end_headers()

    def respond(self,code,body):
        data=json_bytes(body)
        self.send_response(code);self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(data)));self.end_headers()
        self.wfile.write(data)

    def authorized(self,write=False):
        port=self.server.server_address[1]
        if self.headers.get("Host") not in {f"{h}:{port}" for h in LOOPBACK}: return False
        origin=self.headers.get("Origin")
        return origin in self.origins if write or origin else True

    def do_OPTIONS(self):
        if urlsplit(self.path).path!="/api/captures" or not self.authorized(True):
            self.respond(403,{"error":"来源不允许"});return
        self.send_response(204);self.send_header("Access-Control-Allow-Methods","POST, GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers","Content-Type");self.send_header("Content-Length","0");self.end_headers()

    def do_POST(self):
        if urlsplit(self.path).path != "/api/captures":
            self.respond(404,{"error":"未知接口"});return
        if not self.authorized(True):
            self.respond(403,{"error":"来源不允许"});return
        if self.headers.get_content_type()!="application/json":
            self.respond(415,{"error":"需要 JSON"});return
        try:
            size=int(self.headers.get("Content-Length","0"))
            if not 0<size<=MAX_BODY:
                self.respond(413,{"error":"现场文件大小超限"});return
            data=self.rfile.read(size)
            if len(data)!=size: raise ValueError("数据不完整")
            meta=self.store.record(json.loads(data))
            self.respond(201,{"id":meta["id"],"tick":meta["tick"],"committed":True})
        except (TypeError,ValueError,UnicodeError,OverflowError):
            self.respond(400,{"error":"现场数据校验失败"})
        except OSError:
            self.respond(507,{"error":"现场写入失败"})

    def list_directory(self,path):
        self.send_error(404);return None

    def send_head(self):
        target=Path(self.translate_path(self.path)).resolve()
        if target.is_relative_to(self.store.path) or not target.is_relative_to(Path(self.directory).resolve()) or any(part.startswith(".") or part.casefold()=="local-data" for part in target.relative_to(Path(self.directory).resolve()).parts):
            self.send_error(404);return None
        return super().send_head()

    def do_GET(self):
        if not self.authorized():
            self.respond(403,{"error":"来源不允许"});return
        url=urlsplit(self.path)
        if url.path=="/api/captures":
            q=parse_qs(url.query).get("q",[""])[0]
            self.respond(200,{"captures":[{k:m[k] for k in ("id","capturedAt","world","tick","build")} for m in self.store.list(q,40)]});return
        if url.path.startswith("/api/captures/"):
            key=url.path[len("/api/captures/"):]
            try:
                m=self.store.show(key)
                self.respond(200,{"format":"matterseed.replay","id":key,"seed":read_json(self.store.path/key/"state.matterseed.json"),"ui":m["ui"]})
            except (FileNotFoundError,ValueError):
                self.respond(404,{"error":"未找到现场"})
            return
        super().do_GET()


def server(directory, records,port=4176, extra_origins=()):
    store=CaptureStore(records)
    origins=set(extra_origins)
    handler=functools.partial(LocalHandler,directory=str(Path(directory).resolve()),store=store,origins=origins)
    srv=ThreadingHTTPServer(("127.0.0.1",port),handler)
    for host in ("127.0.0.1","localhost"):
        origins.add(f"http://{host}:{srv.server_address[1]}")
    return srv


def main():
    p=argparse.ArgumentParser(description="本机 Matterseed 游戏与手动现场记录")
    p.add_argument("action",choices=["serve","list","show"]);p.add_argument("id",nargs="?")
    p.add_argument("--directory",type=Path,default=ROOT);p.add_argument("--records",type=Path,default=DEFAULT_RECORDS)
    p.add_argument("--port",type=int,default=4176);p.add_argument("--query",default="");p.add_argument("--limit",type=int,default=10)
    a=p.parse_args()
    if a.action=="serve":
        origins=["http://127.0.0.1:4175","http://localhost:4175"] if a.port==4176 else []
        srv=server(a.directory,a.records,a.port,origins)
        print(f"http://127.0.0.1:{srv.server_address[1]}/  |  {a.records.resolve()}",flush=True)
        try:srv.serve_forever()
        except KeyboardInterrupt:pass
        finally:srv.server_close()
        return
    store=CaptureStore(a.records)
    if a.action=="show":
        try:m=store.show(a.id or "")
        except (ValueError,FileNotFoundError):p.exit(1,"记录不存在\n")
        version = str(m.get("build",""))
        entry = "v" + version + "/" if re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",version) else ""
        print(json.dumps({"directory":str(store.path/m["id"]),"replay":"http://127.0.0.1:4175/"+entry+"?capture="+m["id"],**m},ensure_ascii=False,indent=2))
    else:
        rows=store.list(a.query,max(1,min(a.limit,200)))
        for m in rows:print(f'{m["id"]}  {m["capturedAt"]}  {m["world"]}  tick={m["tick"]}  {m["build"]}')
        if not rows:print("没有匹配的现场记录")


if __name__=="__main__":
    main()
