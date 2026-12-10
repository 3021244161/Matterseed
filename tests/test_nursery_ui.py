"""Player-level checks for the creek, both planting tools and portable branching."""
import unittest

from playwright.sync_api import expect
import test_browser as base


class NurseryUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.BrowserAcceptance.setUpClass()

    @classmethod
    def tearDownClass(cls):
        base.BrowserAcceptance.tearDownClass()

    def setUp(self):
        self.ui = base.BrowserAcceptance()
        self.ui.setUp()
        self.pg = self.ui.pg

    def tearDown(self):
        self.ui.tearDown()

    def test_held_brush_uses_visible_sites_and_switches_to_physical_grains(self):
        self.ui.new("survival", "nursery", "溪岸播种")
        self.ui.click('[data-material="38"]')
        self.ui.point(132, 130, "hover")
        sites = self.pg.locator("#plant-sites i").count()
        self.assertEqual(sites, 1)
        before = self.ui.snapshot()
        self.ui.navigate("sandbox")
        self.ui.point(132, 130, "hover")
        self.pg.mouse.down()
        self.pg.wait_for_timeout(600)  # Several normal continuous-brush deposits in a paused world.
        self.pg.mouse.up()
        expect(self.pg.locator("#plant-sites i")).to_have_count(0)
        after = self.ui.snapshot()
        self.assertEqual(len(after["engine"]["vegetation"]["seeds"])-len(before["engine"]["vegetation"]["seeds"]), sites)
        self.assertEqual(before["systems"]["budget"]-after["systems"]["budget"], sites)
        self.ui.navigate("sandbox")
        self.pg.select_option("#sowing-mode", "scatter")
        self.ui.point(210, 45)
        scattered = self.ui.snapshot()
        self.assertGreater(len(scattered["engine"]["vegetation"]["seeds"]), len(after["engine"]["vegetation"]["seeds"]))
        cells = base.decode_cells(scattered["engine"])
        self.assertEqual(cells[45*416+210], 7)

    def test_sowing_oaks_repeatedly_above_grass_and_watering_the_trunk(self):
        self.ui.new("sandbox","nursery","纵深花圃")
        self.pg.locator("#brush-size").fill("1")
        for material in (8,106,106,106):
            self.ui.click(f'[data-material="{material}"]')
            self.ui.point(133,128)
            self.ui.steps(3)
        self.ui.steps(95)
        first=self.ui.snapshot()
        roots=[p for p in first["engine"]["vegetation"]["groups"] if p["x"]==133 and not p["art"]]
        oak=next(p for p in roots if p["kind"]==106)
        self.assertEqual(oak["mature"],3)
        self.assertTrue(any(p["kind"]==8 and p["y"]==oak["y"] for p in roots))
        self.ui.navigate("sandbox")
        self.ui.click('[data-material="2"]')
        self.ui.point(133,oak["y"]-4)
        soaked=self.ui.snapshot()
        i=(oak["y"]-4)*416+133
        self.assertEqual(base.decode_cells(soaked["engine"])[i],2)
        same=next(p for p in soaked["engine"]["vegetation"]["groups"] if p["id"]==oak["id"])
        self.assertEqual([same["x"],same["y"],same["mature"]],[oak["x"],oak["y"],3])
        self.ui.navigate("sandbox")
        self.ui.click('[data-tool="probe"]');self.ui.point(133,oak["y"]-4)
        expect(self.pg.locator("#dialog-content")).to_contain_text("前景物质")
        expect(self.pg.locator("#dialog-content")).to_contain_text("此处重叠植株")

    def test_offline_gate_flowering_and_branch_replay(self):
        self.ui.ctx.set_offline(True)
        self.pg.goto((base.ROOT / "index.html").as_uri())
        expect(self.pg.locator("#world-name")).to_have_text("溪岸花圃")
        self.ui.click("#play")
        self.ui.click('[data-nursery="flowers"]')
        self.ui.click('[data-nursery="butterfly"]')
        before = self.ui.snapshot()
        self.assertGreaterEqual(len(before["systems"]["agents"]), 4)
        self.ui.navigate("sandbox")
        self.ui.click('[data-nursery="gate"]')
        self.ui.steps(12)
        self.ui.click("#save-world")
        self.ui.navigate("worlds")
        expect(self.pg.locator(".world-card")).to_have_count(1)
        self.ui.click('[data-save-action="branch"]')
        self.ui.click("#confirm-load")
        branched = self.ui.snapshot()
        self.assertTrue(branched["parent"])
        gate = 120*416+326
        self.assertEqual(base.decode_cells(before["engine"])[gate], 201)
        self.assertNotEqual(base.decode_cells(branched["engine"])[gate], 201)
        self.ui.navigate("sandbox")
        self.ui.steps(135)
        later = self.ui.snapshot()
        self.assertIn("bloom", later["discoveries"])
        self.assertGreater(base.mature_plants(later["engine"],38),0)
        self.ui.click('[data-save-action="load"]')
        self.ui.click("#confirm-load")
        self.ui.steps(135)
        replay = self.ui.snapshot()
        self.assertEqual(replay["engine"], later["engine"])
        self.assertEqual(replay["systems"], later["systems"])
