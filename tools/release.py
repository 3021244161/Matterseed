"""Build and verify Matterseed's relocatable offline web distribution."""

import argparse
import hashlib
import os
import posixpath
import re
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = "Matterseed-1.5.0-web.zip"
RUNTIME = (
    "index.html", "style.css", "assets/icons.js", "sprites.js", "landscape.js",
    "catalog.js", "fields.js", "pollution.js", "physics.js", "fluids.js", "displacement.js", "support.js", "foliage.js", "thermal.js", "plant-species.js", "botany.js", "plant-art.js", "vegetation.js", "geology.js", "engine.js", "aquatic.js", "electricity.js", "respiration.js", "occupants.js", "systems.js", "seeds.js", "assets/html2canvas.min.js", "captures.js", "workbench.js",
)
FILES = (*RUNTIME, "assets/feather-license.txt", "assets/html2canvas-license.txt", "tools/local_server.py", "tools/inspect_capture.cjs", "docs/部署与运行.md")
RESOURCE_TAGS = {
    "script": ("src",), "link": ("href",), "img": ("src",), "source": ("src",),
    "iframe": ("src",), "video": ("src", "poster"), "audio": ("src",), "object": ("data",),
}
CSS_URL = re.compile(r"""url\(\s*['"]?([^)'"]+)['"]?\s*\)|@import\s+['"]([^'"]+)['"]""", re.I)
JS_LOAD = re.compile(r"""(?:\.src\s*=|new\s+(?:Shared)?Worker\s*\(|importScripts\s*\()\s*['"]([^'"]+)['"]""")
NETWORK = re.compile(r"\b(?:fetch|WebSocket|EventSource|XMLHttpRequest|sendBeacon)\s*\(")


class RuntimeReferences(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        for key in RESOURCE_TAGS.get(tag, ()):
            if attrs.get(key):
                self.refs.append(attrs[key])
        if attrs.get("srcset"):
            self.refs.extend(part.strip().split()[0] for part in attrs["srcset"].split(",") if part.strip())
        for match in CSS_URL.finditer(attrs.get("style") or ""):
            self.refs.append(match.group(1) or match.group(2))


def resolve_reference(owner, reference):
    reference = reference.strip()
    url = urlsplit(reference)
    if reference.startswith("#") or url.scheme in {"blob", "data"}:
        return None
    if url.scheme or url.netloc or url.path.startswith(("/", "\\")):
        raise ValueError(f"{owner} 使用了无法随离线包迁移的引用 {reference}")
    name = posixpath.normpath(posixpath.join(posixpath.dirname(owner), unquote(url.path)))
    if name not in RUNTIME:
        raise ValueError(f"{owner} 引用了白名单之外的运行文件 {name}")
    return name


def validate_runtime(payload):
    """Walk the entry point, CSS URLs and literal JS resource assignments."""
    pending = ["index.html"]
    visited = set()
    while pending:
        name = pending.pop()
        if name in visited:
            continue
        visited.add(name)
        source = payload[name].decode("utf-8-sig")
        references = []
        if name.endswith(".html"):
            parser = RuntimeReferences()
            parser.feed(source)
            references = parser.refs
        elif name.endswith(".css"):
            references = [m.group(1) or m.group(2) for m in CSS_URL.finditer(source)]
        elif name.endswith(".js"):
            if name == "assets/html2canvas.min.js":
                if hashlib.sha256(payload[name]).hexdigest() != "e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb":
                    raise ValueError("离线截图依赖校验失败")
                continue
            # Only this one call site can communicate with the local capture archive.
            checked = re.sub(r"\bfetch\s*\(\s*api\s*\+\s*suffix\s*,", "local_request(", source, count=1) if name == "captures.js" else source
            network = NETWORK.search(checked)
            if network:
                raise ValueError(f"{name} 包含在线请求入口 {network.group()}")
            references = JS_LOAD.findall(source)
        for reference in references:
            resolved = resolve_reference(name, reference)
            if resolved:
                pending.append(resolved)
    missing = set(RUNTIME) - visited
    if missing:
        raise ValueError("入口未加载以下运行文件 " + ", ".join(sorted(missing)))


def build(source, output_dir):
    source, output_dir = Path(source).resolve(), Path(output_dir).resolve()
    payload = {}
    for name in FILES:
        item = (source / name).resolve()
        if not item.is_relative_to(source) or not item.is_file():
            raise ValueError(f"发布源缺少本地文件 {name}")
        payload[name] = item.read_bytes()
    validate_runtime(payload)
    output_dir.mkdir(parents=True, exist_ok=True)
    archive = output_dir / ARCHIVE
    checksum = output_dir / (ARCHIVE + ".sha256")
    with tempfile.TemporaryDirectory(dir=output_dir) as temporary:
        staged = Path(temporary) / ARCHIVE
        with ZipFile(staged, "w", compression=ZIP_DEFLATED) as package:
            for name in sorted(payload):
                entry = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                package.writestr(entry, payload[name], compress_type=ZIP_DEFLATED, compresslevel=9)
        with ZipFile(staged) as package:
            if set(package.namelist()) != set(FILES) or package.testzip() is not None:
                raise ValueError("ZIP 文件清单或完整性检查失败")
        digest = hashlib.sha256(staged.read_bytes()).hexdigest()
        staged_checksum = Path(temporary) / checksum.name
        staged_checksum.write_bytes(f"{digest}  {ARCHIVE}\n".encode("ascii"))
        os.replace(staged, archive)
        os.replace(staged_checksum, checksum)
    return archive, digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "release")
    args = parser.parse_args()
    try:
        archive, digest = build(ROOT, args.output_dir)
    except (OSError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1
    print(archive)
    print(f"SHA-256 {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
