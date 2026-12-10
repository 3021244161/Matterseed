import hashlib
import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from tools import release


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.source = self.root / "source"
        self.output = self.root / "out"
        for name in release.FILES:
            target = self.source / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(release.ROOT / name, target)

    def test_archive_contains_exact_local_runtime_and_license(self):
        (self.source / ".env").write_text("unrelated file", encoding="utf-8")
        archive, digest = release.build(self.source, self.output)
        self.assertEqual(archive.name, "Matterseed-1.4.0-web.zip")
        self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(), digest)
        sidecar = self.output / (archive.name + ".sha256")
        self.assertEqual(sidecar.read_text(encoding="ascii").split(), [digest, archive.name])
        with ZipFile(archive) as package:
            self.assertIsNone(package.testzip())
            self.assertEqual(sorted(package.namelist()), sorted(release.FILES))
            self.assertIn("docs/部署与运行.md", package.namelist())
            self.assertIn("assets/feather-license.txt", package.namelist())
            self.assertNotIn(".env", package.namelist())
            for name in release.FILES:
                self.assertEqual(package.read(name), (self.source / name).read_bytes())
            # Check the extracted root as shipped, independent of the source folder.
            extracted = self.root / "clean-install"
            package.extractall(extracted)
            release.validate_runtime({name: (extracted / name).read_bytes() for name in release.RUNTIME})
        same, again = release.build(self.source, self.root / "another")
        self.assertEqual(digest, again)
        self.assertEqual(archive.read_bytes(), same.read_bytes())

    def test_missing_script_cannot_replace_a_previous_release(self):
        archive, digest = release.build(self.source, self.output)
        (self.source / "engine.js").unlink()
        with self.assertRaisesRegex(ValueError, "engine.js"):
            release.build(self.source, self.output)
        self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(), digest)

    def test_runtime_rejects_external_unlisted_and_missing_dependencies(self):
        cases = [
            ("index.html", '<script src="https://example.invalid/client.js"></script>'),
            ("index.html", '<img src="/absolute/sprite.png">'),
            ("index.html", '<script src="new-file.js"></script>'),
            ("style.css", 'body { background-image: url(../outside.png) }'),
            ("style.css", '@import "https://example.invalid/theme.css";'),
            ("workbench.js", 'fetch("https://example.invalid/extra")'),
            ("captures.js", 'fetch("https://example.invalid/extra")'),
            ("workbench.js", 'const img = new Image(); img.src = "missing.png";'),
        ]
        for name, extra in cases:
            with self.subTest(name=name, extra=extra):
                payload = {n: (self.source / n).read_bytes() for n in release.RUNTIME}
                payload[name] += extra.encode("utf-8")
                with self.assertRaises(ValueError):
                    release.validate_runtime(payload)
        payload = {n: (self.source / n).read_bytes() for n in release.RUNTIME}
        payload["index.html"] = payload["index.html"].replace(b'<script defer src="engine.js"></script>', b'')
        with self.assertRaisesRegex(ValueError, "engine.js"):
            release.validate_runtime(payload)


if __name__ == "__main__":
    unittest.main()
