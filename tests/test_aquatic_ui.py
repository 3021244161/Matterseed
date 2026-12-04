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
        self.ui.new(name='盐度对照池')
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
        expect(self.pg.locator('#dialog-content')).to_contain_text('局部盐水占比')
        expect(self.pg.locator('#dialog-content')).to_contain_text('盐度胁迫')
        self.ui.click('#dialog-close')
        self.material(13, 1)
        self.ui.point(187, 214)
        self.steps(36)
        diluted = self.checkpoint()
        fish = diluted['systems']['agents'][0]
        self.assertIn('dissolve', diluted['discoveries'])
        self.assertIn(35, harness.decode_cells(diluted['engine']))
        self.assertEqual((fish['health'], fish['saltStress']), (100,0))
        self.material(13, 3)
        for _ in range(4):
            self.ui.point(187, 214)
            self.steps(15)
        self.steps(15)
        exposed = self.checkpoint()
        self.assertEqual(exposed['version'], 4)
        fish = exposed['systems']['agents'][0]
        self.assertGreater(fish['saltStress'], 25)
        self.assertGreater(fish['salinity'], 25)
        self.assertGreater(fish['health'], 0)
        self.assertEqual(exposed['systems']['counters']['saltDeaths'], 0)
        self.ui.click('#save-world')
        expect(self.pg.locator('#toast')).to_contain_text('已保存')

        # A wide eraser drains the pond. Its center is kept away from the fish,
        # which remains in the world while the player refills it with fresh water.
        self.ui.click('[data-tool="erase"]')
        self.pg.locator('#brush-size').fill('20')
        self.ui.point(195 if fish['x']<187 else 179, 225)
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

        self.ui.navigate('worlds')
        self.pg.set_input_files('#import-file', {'name':'fish-pond-1.2.matterseed.json',
            'mimeType':'application/json','buffer':json.dumps(exposed).encode()})
        expect(self.pg.locator('.world-card')).to_have_count(2)
        self.ui.click('[data-save-action="load"]')
        self.ui.click('#confirm-load')
        loaded = self.checkpoint()
        self.assertEqual(loaded['systems']['agents'],exposed['systems']['agents'])
        self.assertEqual(loaded['engine'],exposed['engine'])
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
        self.assertTrue(all(x==y or (y==201 and x in (3,4,8)) for x,y in zip(before,after)))


if __name__=='__main__':
    unittest.main()
