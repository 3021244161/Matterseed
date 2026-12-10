"""Fish acceptance through the same canvas, tools, controls and seed file used by a player."""
import json
import unittest
from playwright.sync_api import expect
import test_browser as harness


class AquaticUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        harness.BrowserAcceptance.setUpClass()

    @classmethod
    def tearDownClass(cls):
        harness.BrowserAcceptance.tearDownClass()

    def setUp(self):
        self.ui = harness.BrowserAcceptance()
        self.ui.setUp()
        self.pg = self.ui.pg

    def tearDown(self):
        self.ui.tearDown()

    def steps(self, number):
        self.pg.locator('#step').evaluate('(b,n)=>{for(let i=0;i<n;i++)b.click()}', number)

    def material(self, material, size):
        self.ui.click('[data-library="materials"]')
        self.ui.click(f'[data-material="{material}"]')
        self.pg.locator('#brush-size').fill(str(size))

    def wall(self, x):
        canvas = self.pg.locator('#world')
        canvas.scroll_into_view_if_needed()
        box = canvas.bounding_box()
        px = box['x'] + (x+.5)*box['width']/416
        def py(y):
            return box['y'] + (y+.5)*box['height']/232
        self.pg.mouse.move(px, py(231))
        self.pg.mouse.down()
        self.pg.mouse.move(px, py(205), steps=18)
        self.pg.mouse.up()

    def checkpoint(self):
        result = self.ui.snapshot()
        self.ui.navigate('sandbox')
        return result

    def test_freshwater_fish_brine_recovery_and_exposed_seed_branch(self):
        self.ui.new(name='淡水与盐水对照池')
        self.material(harness.construction_material(self.pg), 1)
        self.wall(177)
        self.wall(197)
        self.material(2, 3)
        for _ in range(4):
            self.ui.point(187, 212)
            self.steps(14)
        clear = self.checkpoint()
        cells = harness.decode_cells(clear['engine'])
        self.assertEqual(cells[229*416+187], 2)
        self.ui.click('[data-library="devices"]')
        self.ui.click('[data-item="fish"]')
        img = self.pg.locator('[data-item="fish"] img').first
        self.assertTrue(img.evaluate('i=>i.complete && i.naturalWidth===24 && i.src.startsWith("data:image/png")'))
        self.ui.point(187, 229)
        self.steps(8)
        first = self.checkpoint()
        self.assertEqual(first['systems']['agents'][0]['type'], 'fish')
        self.assertEqual(first['systems']['agents'][0]['health'], 100)
        swimmer = first['systems']['agents'][0]
        self.ui.click('[data-tool="probe"]')
        self.ui.point(swimmer['x'],swimmer['y'])
        probe=self.pg.locator('#dialog-content')
        expect(probe.locator('.probe-stat').filter(has_text='鱼鳃所在水体')).to_contain_text('淡水')
        stress_value=probe.locator('.probe-stat:has(span:text-is("盐水应激")) strong')
        expect(stress_value).to_contain_text('0 / 100')
        self.ui.click('#dialog-close')
        self.material(13, 1)
        self.ui.point(187, 214)
        self.steps(50)
        exposed = self.checkpoint()
        self.assertEqual(exposed['version'], 5)
        fish = exposed['systems']['agents'][0]
        pool=harness.decode_cells(exposed['engine'])
        self.assertIn('dissolve', exposed['discoveries'])
        self.assertEqual(pool.count(35),cells.count(2))
        self.assertNotIn(2,pool)
        self.assertGreater(fish['saltStress'], 25)
        self.assertEqual(fish['salinity'], 100)
        self.assertGreater(fish['health'], 0)
        self.assertEqual(exposed['systems']['counters']['saltDeaths'], 0)
        self.ui.click('[data-tool="probe"]')
        self.ui.point(fish['x'],fish['y'])
        expect(probe.locator('.probe-stat').filter(has_text='鱼鳃所在水体')).to_contain_text('盐水')
        expect(stress_value).to_contain_text('接触盐水')
        self.ui.click('#dialog-close')
        self.ui.click('#save-world')
        expect(self.pg.locator('#toast')).to_contain_text('已保存')

        # Remove all brine through the material-only eraser before refilling;
        # any surviving saline parcel would salinize the new water again.
        self.ui.click('[data-tool="erase"]')
        self.pg.select_option('#erase-layer','matter')
        self.pg.locator('#brush-size').fill('20')
        self.ui.point(187,225)
        drained=self.checkpoint()
        self.assertNotIn(35,harness.decode_cells(drained['engine']))
        self.assertEqual(drained['systems']['agents'][0]['id'],fish['id'])
        self.material(harness.construction_material(self.pg), 1)
        self.wall(177)
        self.wall(197)
        self.material(2, 6)
        for _ in range(3):
            self.ui.point(187, 222)
            self.steps(10)
        self.steps(160)
        restored = self.checkpoint()
        recovered = restored['systems']['agents'][0]
        self.assertEqual(recovered['id'],fish['id'])
        self.assertEqual(recovered['saltStress'],0)
        self.assertEqual(restored['systems']['counters']['saltDeaths'],0)
        self.assertGreaterEqual(recovered['health'],fish['health'])

        # The old save layout may contain a last-sampled salinity between 0 and
        # 100. Its paused probe must read the saved gill cell, not that number.
        fish['salinity']=37
        exposed.pop('checksum',None)
        with self.pg.expect_download() as legacy_file:
            self.pg.evaluate('(s)=>MatterSeeds.download(s)',exposed)
        self.ui.navigate('worlds')
        self.pg.set_input_files('#import-file',str(legacy_file.value.path()))
        expect(self.pg.locator('.world-card')).to_have_count(2)
        self.ui.click('[data-save-action="load"]')
        self.ui.click('#confirm-load')
        loaded = self.checkpoint()
        self.assertEqual(loaded['systems']['agents'],exposed['systems']['agents'])
        self.assertEqual(loaded['engine'],exposed['engine'])
        self.ui.click('[data-tool="probe"]');self.ui.point(fish['x'],fish['y'])
        expect(probe.locator('.probe-stat').filter(has_text='鱼鳃所在水体').locator('strong')).to_have_text('盐水')
        expect(probe).not_to_contain_text('局部盐水占比')
        self.ui.click('#dialog-close')
        self.steps(1)
        self.assertEqual(self.checkpoint()['systems']['agents'][0]['salinity'],100)
        self.steps(260)
        dead = self.checkpoint()
        self.assertEqual(dead['systems']['agents'],[])
        self.assertEqual(dead['systems']['counters']['saltDeaths'],1)

    def test_pre_fish_1_2_schema_can_load_without_the_new_death_counter(self):
        self.ui.new(preset='hanging',name='原生浮岛旧字段')
        import gzip
        from pathlib import Path
        old=json.loads(gzip.decompress((Path(__file__).parent/"fixtures"/"hanging-edited-1.2.json.gz").read_bytes()))
        self.assertEqual(old['version'],3)
        self.assertFalse(any(a['type']=='fish' for a in old['systems']['agents']))
        del old['systems']['counters']['saltDeaths']
        old.pop('checksum',None)
        # Use the game's own file writer to sign a fixture with the earlier
        # v3 world / v2 ecology fields, then go through the actual file picker.
        with self.pg.expect_download() as dl:
            self.pg.evaluate('(s)=>MatterSeeds.download(s)',old)
        self.ui.navigate('worlds')
        self.pg.set_input_files('#import-file',str(dl.value.path()))
        expect(self.pg.locator('.world-card')).to_have_count(1)
        self.ui.click('[data-save-action="load"]')
        self.ui.click('#confirm-load')
        restored=self.checkpoint()
        self.assertEqual(restored['systems']['counters']['saltDeaths'],0)
        self.assertEqual(restored['systems']['counters']['buriedDeaths'],0)
        self.assertEqual(restored['systems']['airDebt'],[])
        self.assertEqual(restored['systems']['agents'],[
            {**a,'oilStress':0,'oilExposure':0,'burialDepth':0,'burialLoad':0,'airAccess':'open'}
            for a in old['systems']['agents']])
        self.assertEqual(restored['engine']['tick'],old['engine']['tick'])
        before=harness.decode_cells(old['engine']);after=harness.decode_cells(restored['engine'])
        native=harness.native_tissue(restored["engine"])
        self.assertTrue(all(x==y or (y==201 and x in (3,4,8)) or (y==0 and x in (5,8,18,38))
                            for x,y in zip(before,after)))
        self.assertTrue(native)


if __name__=='__main__':
    unittest.main()
