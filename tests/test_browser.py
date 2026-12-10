"""Browser acceptance of the actual UI, including file:// and static HTTP.
Run: python -m unittest discover -s tests -p test_browser.py -v
Set MATTERSEED_BROWSER to use an installed Chromium executable.
"""
import base64
import functools
import http.server
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest

from playwright.sync_api import sync_playwright, expect


ROOT = Path(os.environ.get("MATTERSEED_WEB_ROOT", Path(__file__).resolve().parents[1]))


def game_version(page):
    version=page.evaluate("document.querySelector('meta[name=application-version]')?.content || '1.0.0'")
    return tuple(int(v) for v in version.split(".")[:3])


def expected_palette_count(page):
    return 201 if game_version(page)>=(1,3) else 200


def construction_material(page):
    # Old releases used rigid stone. Keep those fixtures reproducible and build
    # new containers and supports from masonry once ordinary rock becomes loose.
    return 176 if game_version(page)>=(1,3,3) else 3


def scatter_grains(page):
    """Physical air-drop, burial and flotation trials require loose grains."""
    mode = page.locator("#sowing-mode")
    if mode.is_visible():
        mode.select_option("scatter")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class BrowserAssetServer(http.server.ThreadingHTTPServer):
    # Each fresh browser context loads the full script set in parallel.
    # Keep loopback connections queued while Windows starts the handler threads.
    request_queue_size = 64


def occupied_records(snapshot):
    """Material, three pigment channels, lifetime and activity bits by occupied index."""
    data=base64.b64decode(snapshot["data"],validate=True)
    cells={};i=offset=0
    while offset<len(data):
        count=int.from_bytes(data[offset:offset+2],"little")
        if data[offset+2]:
            entry=data[offset+2:offset+8]
            for j in range(i,i+count):cells[j]=entry
            offset+=8
        else:offset+=3
        i+=count
    return cells


def decode_cells(snapshot):
    data = base64.b64decode(snapshot["data"], validate=True)
    cells = bytearray()
    pos = 0
    while pos < len(data):
        count = data[pos] + data[pos + 1] * 256
        material = data[pos + 2]
        cells.extend(bytes([material]) * count)
        pos += 8 if material else 3
    assert len(cells) == snapshot["width"] * snapshot["height"]
    return cells


def mature_plants(level, kind):
    return sum(p["mature"] for p in level["vegetation"]["groups"] if p["kind"]==kind)


def native_tissue(level):
    # Coordinates from the saved root and its original, editable outline.
    w=level["width"]; result={}
    for p in sorted(level["vegetation"]["groups"],key=lambda p:(p["y"],p["id"])):
        cuts=set(p["cuts"])
        for dx,dy,material,_ in p["art"] or []:
            x,y=p["x"]+dx,p["y"]+dy
            if (dy+512)*1024+dx+512 not in cuts and 0<=x<w and 0<=y<level["height"]:
                result[y*w+x]=material
    return result


class BrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        executable = os.environ.get("MATTERSEED_BROWSER")
        if not executable:
            for path in [r"C:\Program Files\Google\Chrome\Application\chrome.exe", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"]:
                if Path(path).exists():
                    executable = path
                    break
        cls.browser = cls.playwright.chromium.launch(executable_path=executable, headless=True)
        cls.server = BrowserAssetServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
        cls.worker = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.worker.start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/index.html"

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.ctx = self.browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        self.pg = self.ctx.new_page()
        self.errors = []
        failed_assets=[]
        self.pg.on("pageerror", lambda err: self.errors.append(str(err)))
        self.pg.on("requestfailed",lambda req:failed_assets.append((req.url,req.failure)))
        self.pg.set_default_timeout(5000)
        self.pg.goto(self.url)
        try:
            expect(self.pg.locator("[data-material]")).to_have_count(expected_palette_count(self.pg),timeout=15000)
        except AssertionError as exc:
            self.ctx.close()
            raise AssertionError(f"{exc}\nPage errors: {self.errors}; failed assets: {failed_assets}") from exc

    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors, [])

    def click(self, selector):
        self.pg.locator(selector).first.click()

    def navigate(self, name):
        self.click(f'.main-nav [data-nav="{name}"]')

    def new(self, mode="sandbox", preset="empty", name="Test seed"):
        self.navigate("sandbox")
        self.click("#new-world")
        self.click(f'[data-mode="{mode}"]')
        self.pg.select_option("#biome", preset)
        self.pg.fill("#new-name", name)
        self.click("#new-form [type=submit]")
        expect(self.pg.locator("#world-name")).to_have_text(name)
        self.click("#play")
        expect(self.pg.locator("#play")).to_have_attribute("aria-label", "继续模拟")

    def point(self, x, y, action="click"):
        box = self.pg.locator("#world").bounding_box()
        pos = {"x": (x+.5)/416*box["width"], "y": (y+.5)/232*box["height"]}
        getattr(self.pg.locator("#world"), action)(position=pos)

    def snapshot(self):
        self.navigate("worlds")
        with self.pg.expect_download() as dl:
            self.click("#export-current")
        return json.loads(Path(dl.value.path()).read_text(encoding="utf8"))

    def test_01_material_input_tools_undo_and_guides(self):
        self.new()
        self.click("#search-toggle")
        self.pg.fill("#search-input", "水晶")
        expect(self.pg.locator('[data-material="14"]')).to_be_visible()
        self.click('[data-material="14"]')
        self.point(115, 70)
        seed = self.snapshot()
        cells = decode_cells(seed["engine"])
        self.assertEqual(cells[70*416+115], 14)
        self.navigate("sandbox")
        self.click("#undo")
        self.assertEqual(sum(decode_cells(self.snapshot()["engine"])), 0)
        self.navigate("sandbox")
        self.pg.keyboard.press("Control+y")
        self.assertIn(14, decode_cells(self.snapshot()["engine"]))
        self.navigate("sandbox")
        self.click('[data-tool="sample"]')
        self.point(115, 70)
        expect(self.pg.locator("#selection strong")).to_have_text("水晶")
        self.click('[data-tool="erase"]')
        self.point(115, 70)
        self.assertEqual(sum(decode_cells(self.snapshot()["engine"])), 0)
        self.navigate("sandbox"); self.click("#help")
        expect(self.pg.locator("dialog")).to_be_visible()
        self.pg.keyboard.press("Escape")
        self.click("#brush-larger")
        expect(self.pg.locator("#brush-value")).to_contain_text("6")

    def test_02_challenge_and_journal_observe_real_reactions(self):
        self.new()
        self.click('[data-task="forge"]')
        self.click("#begin-task")
        self.click("#rules")
        self.pg.select_option("#gravity", "0")
        self.click("#apply-rules")
        self.click('[data-material="9"]'); self.point(120, 65)
        self.click('[data-material="2"]'); self.point(127, 65)
        for _ in range(4):
            self.click("#step")
        expect(self.pg.locator("#mission-hud")).to_contain_text("2/2")
        self.click('[data-material="9"]'); self.point(180, 65)
        self.click('[data-material="1"]'); self.point(187, 65)
        for _ in range(4):
            self.click("#step")
        expect(self.pg.locator("#mission-hud")).to_be_hidden()
        seed = self.snapshot()
        self.assertIn("forge", seed["completed"])
        self.assertTrue({"quench","vitrify"} <= set(seed["discoveries"]))
        self.navigate("journal"); self.click('[data-journal-filter="known"]')
        expect(self.pg.locator('[data-recipe="quench"]')).to_have_count(1)
        self.click('[data-recipe="quench"]')
        self.click('[data-pick-recipe="9"]')
        expect(self.pg.locator("#selection strong")).to_have_text("熔岩")

    def test_03_seeds_branch_download_import_and_corrupt_data(self):
        self.new("survival", "valley", "Branch A")
        self.click("#rules"); self.pg.select_option("#weather","rain"); self.click("#apply-rules")
        self.point(160, 20)
        self.click('[data-library="devices"]');self.click('[data-item="generator"]');self.point(200,55)
        self.click("#step")
        original=self.snapshot()
        self.assertLess(original["systems"]["budget"],480)
        self.assertEqual(original["systems"]["devices"][0]["type"],"generator")
        self.assertEqual(original["engine"]["rules"]["weather"],"rain")
        self.navigate("sandbox");self.click("#save-world")
        expect(self.pg.locator("#toast")).to_contain_text("已保存")
        self.navigate("worlds")
        expect(self.pg.locator(".world-card")).to_have_count(1)
        self.click('[data-save-action="branch"]');self.click("#confirm-load")
        fork=self.snapshot()
        self.assertEqual(original["engine"],fork["engine"])
        self.assertEqual(original["systems"],fork["systems"])
        self.assertTrue(fork["parent"])
        self.navigate("sandbox");self.click("#rules");self.pg.select_option("#weather","snow");self.click("#apply-rules")
        self.click("#step");self.click("#save-world")
        self.navigate("worlds");expect(self.pg.locator(".world-card")).to_have_count(2)
        self.click('[data-save-action="lineage"]')
        expect(self.pg.locator(".lineage-row")).to_have_count(2)
        self.click("#dialog-close")
        self.click("#compare");expect(self.pg.locator("#compare-view-a")).to_contain_text("降雪")
        expect(self.pg.locator("#compare-view-b")).to_contain_text("降雨");self.click("#dialog-close")
        self.pg.reload();expect(self.pg.locator(".world-card")).to_have_count(2)
        self.pg.set_input_files("#import-file", {"name":"ok.matterseed.json","mimeType":"application/json","buffer":json.dumps(original).encode()})
        expect(self.pg.locator(".world-card")).to_have_count(3)
        broken={**original,"engine":{**original["engine"],"data":"AAAA"}}
        self.pg.set_input_files("#import-file", {"name":"bad.json","mimeType":"application/json","buffer":json.dumps(broken).encode()})
        expect(self.pg.locator("#toast")).to_contain_text("导入失败")
        expect(self.pg.locator(".world-card")).to_have_count(3)
        edited={**original,"name":"Damaged but structurally valid"}
        self.pg.set_input_files("#import-file", {"name":"edited.json","mimeType":"application/json","buffer":json.dumps(edited).encode()})
        expect(self.pg.locator("#toast")).to_contain_text("校验失败")
        expect(self.pg.locator(".world-card")).to_have_count(3)
        self.click('[data-save-action="delete"]');self.click("#confirm-delete")
        expect(self.pg.locator(".world-card")).to_have_count(2)

    def test_04_six_modes_goals_and_hazards(self):
        for mode in ["sandbox","lab","survival","challenge","genesis","civilization"]:
            self.new(mode,"valley",mode)
            if mode != "sandbox":
                self.click("#mission-hud")
                self.assertGreater(self.pg.locator(".goal-row").count(),0)
            else:
                self.click("#rules")
            self.click('[data-disaster="cold"]')
            seed=self.snapshot()
            self.assertEqual(seed["mode"],mode)
            self.assertEqual(seed["systems"]["event"]["id"],"cold")

    def test_05_file_offline_and_mobile_touch(self):
        self.pg.goto((ROOT/"index.html").as_uri())
        expect(self.pg.locator("[data-material]")).to_have_count(expected_palette_count(self.pg))
        self.ctx.set_offline(True)
        self.new();self.point(70,40)
        self.assertIn(1,decode_cells(self.snapshot()["engine"]))
        mobile=self.browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1)
        try:
            pg=mobile.new_page();pg.on("pageerror",lambda err:self.errors.append(str(err)));pg.goto(self.url)
            self.assertEqual(pg.evaluate("document.documentElement.scrollWidth"),390)
            self.assertLess(pg.locator("#tools").bounding_box()["y"],600)
            expect(pg.locator("[data-material]")).to_have_count(expected_palette_count(pg))
            pg.locator("#play").tap()
            pg.locator('#world').tap(position={"x":140,"y":30})
            expect(pg.locator("#undo")).to_be_enabled()
            pg.locator('[data-material="6"]').tap()
            expect(pg.locator("#selection strong")).to_have_text("火焰")
        finally:
            mobile.close()
    def test_06_landscape_touch_and_fullscreen_selection(self):
        for width in [667,812]:
            ctx=self.browser.new_context(viewport={"width":width,"height":375},has_touch=True,is_mobile=True,device_scale_factor=1)
            try:
                pg=ctx.new_page();pg.goto(self.url)
                first=pg.locator('[data-material="1"]')
                expect(first).to_be_visible()
                for selector in ["#world", "#tools", ".library"]:
                    box=pg.locator(selector).bounding_box()
                    self.assertLessEqual(box["y"]+box["height"],375)
                self.assertEqual(pg.evaluate("document.documentElement.scrollWidth"),width)
                pg.locator("#fullscreen").tap()
                expect(pg.locator("#quick-pick")).to_be_visible()
                pg.select_option("#quick-pick","14")
                pg.locator("#world").tap(position={"x":120,"y":40})
                expect(pg.locator("#undo")).to_be_enabled()
                pg.locator("#fullscreen").tap()
                expect(pg.locator("#selection strong")).to_have_text("水晶")
            finally:
                ctx.close()

    def steps(self, count):
        # The normal single-step control drives both simulation layers.
        self.pg.locator("#step").evaluate("(button,n)=>{for(let i=0;i<n;i++)button.click()}",count)

    def test_07_pause_and_resume_extended_growth(self):
        self.new()
        self.click("#rules");self.pg.select_option("#growth","0");self.click("#apply-rules")
        self.click('[data-material="37"]')
        for x in range(88,130,6):
            self.point(x,229)
        self.click('[data-material="105"]');self.point(109,192)
        self.steps(110)
        stopped=self.snapshot()
        self.assertIn(105,decode_cells(stopped["engine"]))
        self.assertNotIn(106,decode_cells(stopped["engine"]))
        self.navigate("sandbox");self.click("#rules");self.pg.select_option("#growth","1");self.click("#apply-rules")
        self.steps(100)
        resumed=self.snapshot()
        self.assertGreater(mature_plants(resumed["engine"],106),0)

    def test_08_parallel_history_reconnects_after_portable_import(self):
        self.new("sandbox","empty","Origin")
        self.click("#save-world");self.navigate("worlds")
        expect(self.pg.locator(".world-card")).to_have_count(1)
        def export_checkpoint():
            with self.pg.expect_download() as out:
                self.click('[data-save-action="download"]')
            return json.loads(Path(out.value.path()).read_text(encoding="utf8"))
        parent=export_checkpoint()
        self.click('[data-save-action="branch"]');self.click("#confirm-load")
        self.point(100,44);self.click("#step");self.click("#save-world");self.navigate("worlds")
        expect(self.pg.locator(".world-card")).to_have_count(2)
        child=export_checkpoint()
        self.assertEqual(child["parent"],parent["checkpoint"])
        second=self.browser.new_context()
        # Exercise the per-checkpoint localStorage fallback on another browser profile.
        second.add_init_script("Object.defineProperty(window, 'indexedDB', {get(){throw new Error('unavailable')}})")
        try:
            tab=second.new_page();tab.goto(self.url+"#worlds")
            for count,seed in enumerate([child,parent],start=1):
                tab.set_input_files("#import-file",{"name":"world.json","mimeType":"application/json","buffer":json.dumps(seed,sort_keys=True,indent=1).encode()})
                expect(tab.locator(".world-card")).to_have_count(count)
            tab.reload()
            card=tab.locator(".world-card").filter(has_text=child["name"])
            card.locator('[data-save-action="lineage"]').click()
            expect(tab.locator(".lineage-row")).to_have_count(2)
            tab.locator(".lineage-row").last.locator("button").click()
            tab.locator("#confirm-load").click()
            expect(tab.locator("#world-name")).to_contain_text("Origin")
        finally:
            second.close()

    def test_09_probe_thermal_history_and_airborne_flowers(self):
        self.new()
        self.click("#rules");self.pg.select_option("#gravity","0");self.click("#apply-rules")
        self.click('[data-material="4"]');self.point(170,60)
        self.click('[data-tool="probe"]');self.point(170,60)
        expect(self.pg.locator("#dialog-title")).to_contain_text("泥土")
        expect(self.pg.locator(".probe-stat").filter(has_text="温度").first).to_contain_text("20 °C")
        self.click("#dialog-close")
        self.click('[data-tool="heat"]')
        for _ in range(12):
            self.point(170,60)
        saved=self.snapshot()
        self.assertTrue({"desiccate","earthmelt"}<=set(saved["discoveries"]))
        self.assertEqual(saved["engine"]["version"],5)
        self.assertTrue(saved["engine"]["fields"])
        self.navigate("sandbox");self.click('[data-material="38"]');scatter_grains(self.pg);self.point(250,40)
        immediate=self.snapshot()
        cells=decode_cells(immediate["engine"])
        self.assertIn(7,cells)
        self.assertNotIn(38,cells)

    def test_10_original_v1_world_upgrades_to_portable_physics_fields(self):
        fixture=Path(__file__).parent/"fixtures"/"matterseed-1.0.json"
        legacy=json.loads(fixture.read_text(encoding="utf8"))
        self.navigate("worlds")
        self.pg.set_input_files("#import-file",str(fixture))
        expect(self.pg.locator(".world-card")).to_have_count(1)
        self.click('[data-save-action="load"]');self.click("#confirm-load")
        upgraded=self.snapshot()
        self.assertEqual(upgraded["version"],5)
        self.assertEqual(legacy["engine"]["tick"],upgraded["engine"]["tick"])
        self.assertEqual(decode_cells(legacy["engine"]),decode_cells(upgraded["engine"]))
        self.assertTrue(upgraded["engine"]["fields"])

    def test_11_default_brush_garden_reaches_flower_and_seeds(self):
        self.new("lab","empty","Garden")
        self.click('[data-task="garden"]');self.click("#begin-task")
        self.click(f'[data-material="{construction_material(self.pg)}"]')
        for x in list(range(160,227,6))+[226]:
            self.point(x,190)
        for y in range(162,191,6):
            self.point(160,y);self.point(226,y)
        self.click('[data-material="41"]');self.point(193,164);self.steps(72)
        self.click('[data-material="2"]');self.point(193,143);self.steps(80)
        self.click('[data-material="7"]');self.point(193,140);self.steps(160)
        checkpoint=self.snapshot()
        self.assertIn("bloom",checkpoint["discoveries"])
        self.assertGreater(mature_plants(checkpoint["engine"],38),0)
        self.navigate("sandbox");self.click('[data-material="2"]')
        flower=next(p for p in checkpoint["engine"]["vegetation"]["groups"] if p["kind"]==38 and p["mature"])
        self.point(flower["x"],flower["y"]-6)
        self.steps(130)
        self.assertIn("garden",self.snapshot()["completed"])

    def test_12_legacy_1_1_sleeping_matter_after_loading(self):
        fixture=Path(__file__).parent/"fixtures"/"matterseed-1.1.json"
        previous=json.loads(fixture.read_text(encoding="utf8"))
        self.navigate("worlds")
        self.pg.set_input_files("#import-file",str(fixture))
        expect(self.pg.locator(".world-card")).to_have_count(1)
        self.click('[data-save-action="load"]');self.click("#confirm-load")
        upgraded=self.snapshot()
        original=decode_cells(previous["engine"])
        self.assertEqual(original,decode_cells(upgraded["engine"]))
        self.assertEqual(upgraded["engine"]["version"],5)
        self.navigate("sandbox");self.steps(70)
        moved=decode_cells(self.snapshot()["engine"])
        for material in [3,10]:
            before=[i for i,v in enumerate(original) if v==material]
            after=[i for i,v in enumerate(moved) if v==material]
            self.assertEqual(len(before),len(after))
            self.assertGreater(min(after)//416,min(before)//416+50)

    def test_13_atmospheric_heat_and_cold_change_water_via_world_rules(self):
        for temperature,product,event in [("120",12,"boil"),("-30",10,"freeze")]:
            self.new("sandbox","empty","Climate "+temperature)
            self.click("#rules")
            self.pg.select_option("#ambient-temperature",temperature)
            self.click("#apply-rules")
            self.click('[data-material="2"]');self.point(130,226)
            self.steps(165)
            seed=self.snapshot()
            self.assertEqual(seed["engine"]["rules"]["ambientTemperature"],int(temperature))
            self.assertTrue(event in seed["discoveries"],seed["discoveries"])
            self.assertGreater(decode_cells(seed["engine"]).count(product),0)

    def test_14_open_and_return_wired_measurements_through_the_probe(self):
        self.new()
        self.click('[data-material="32"]')
        for x in range(80,123,5):
            self.point(x,230)
        self.click('[data-library="devices"]');self.click('[data-item="generator"]');self.point(80,230)
        self.click('[data-tool="probe"]');self.point(100,230)
        expect(self.pg.locator(".probe-stat").filter(has_text="稳态电流")).to_contain_text("0.00")
        expect(self.pg.locator(".probe-stat").filter(has_text="材料回路")).to_contain_text("无持续回流")
        self.click("#dialog-close")
        self.click('[data-item="returnNode"]');self.point(120,230);self.steps(5)
        self.click('[data-tool="probe"]');self.point(100,230)
        expect(self.pg.locator(".probe-stat").filter(has_text="材料回路")).to_contain_text("已接通")
        reading=self.pg.locator(".probe-stat").filter(has_text="稳态电流").locator("strong").inner_text()
        self.assertGreater(float(reading.split()[0]),0)
        self.click("#dialog-close")

    def test_15_deep_burial_in_a_played_world_tracks_parent_material(self):
        self.new("sandbox","empty","Sediment")
        self.click('[data-material="5"]');self.point(150,230)
        self.click('[data-material="39"]');scatter_grains(self.pg);self.point(190,230)
        self.click('[data-material="37"]')
        for x in [142,147,152,157,182,187,192,197]:
            for y in [230,225,221,217,214]:
                self.point(x,y)
        self.steps(550)
        middle=self.snapshot()
        self.assertIn("peatbed",middle["discoveries"])
        self.assertIn("aquatic-silt",middle["discoveries"])
        self.navigate("sandbox");self.steps(1200)
        mature=self.snapshot()
        self.assertIn("organic-oil",mature["discoveries"])
        self.assertIn("coalification",mature["discoveries"])
        self.assertIn(29,decode_cells(mature["engine"]));self.assertIn(11,decode_cells(mature["engine"]))
