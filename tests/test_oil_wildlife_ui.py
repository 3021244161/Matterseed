"""Import a real weathered-water fixture, expose a fish through the UI and replay its exported checkpoint."""
import json
import unittest
from pathlib import Path

from playwright.sync_api import expect
import test_browser as harness


class OilWildlifeUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        harness.BrowserAcceptance.setUpClass()

    @classmethod
    def tearDownClass(cls):
        harness.BrowserAcceptance.tearDownClass()

    def setUp(self):
        self.ui=harness.BrowserAcceptance()
        self.ui.setUp()
        self.pg=self.ui.pg

    def tearDown(self):
        self.ui.tearDown()

    def steps(self,n):
        self.pg.locator('#step').evaluate('(b,n)=>{for(let i=0;i<n;i++)b.click()}',n)

    def imported(self,payload,name,expected_count):
        self.ui.navigate('worlds')
        self.pg.set_input_files('#import-file',{'name':name+'.matterseed.json','mimeType':'application/json','buffer':payload})
        expect(self.pg.locator('.world-card')).to_have_count(expected_count)
        self.ui.click('[data-save-action="load"]')
        self.ui.click('#confirm-load')

    def snapshot(self):
        seed=self.ui.snapshot()
        self.ui.navigate('sandbox')
        return seed

    def test_fish_in_polluted_freshwater_roundtrip_rescue_and_control_death(self):
        self.ui.new(name='无自由油的浅水池')
        base=self.snapshot()
        # Generate the testing pond with the real simulation. No contamination
        # is injected into the save: all residues came from the overlying oil.
        with self.pg.expect_download() as dl:
            self.pg.evaluate("""seed=>{
              const sc=MatterLandscape.generate('empty',416,232,seed.seed);
              for(let y=221;y<232;y++)for(let x=182;x<=200;x++)
                sc.cells[y*416+x]=x===182||x===200||y===231?3:y===230?2:y>=227?11:0;
              const e=new MatterSim.Engine(document.createElement('canvas'),sc);
              const s=new MatterSystems.Session(e,'sandbox',seed.seed,{initialize:false});
              for(let t=0;t<610;t++)s.advance();
              for(let i=0;i<e.cells.length;i++)if(e.cells[i]===11)e.write(i,0);
              seed.engine=e.snapshot(); seed.systems=s.snapshot(); delete seed.checksum;
              MatterSeeds.download(seed);
            }""",base)
        self.imported(Path(dl.value.path()).read_bytes(),'浅池',1)
        self.ui.click('[data-library="devices"]')
        self.ui.click('[data-item="fish"]');self.ui.point(191,230);self.steps(55)
        exposed=self.snapshot()
        before=exposed['systems']['agents'][0]
        self.assertEqual(exposed['version'],5)
        self.assertEqual(before['condition'],'oil')
        self.assertGreater(before['oilStress'],50);self.assertLess(before['health'],100)
        self.assertEqual((before['breath'],before['salinity'],before['saltStress']),(90,0,0))
        self.assertEqual(harness.decode_cells(exposed['engine']).count(11),0)
        self.ui.click('[data-tool="probe"]');self.ui.point(before['x'],before['y'])
        expect(self.pg.locator('#dialog-content')).to_contain_text('油污胁迫')
        self.ui.click('#dialog-close')
        # Real cleanup: drain the shallow water and refill with freshwater. The
        # eraser center stays well away from the fish, leaving the animal alive.
        self.ui.click('[data-tool="erase"]');self.pg.locator('#brush-size').fill('20')
        self.ui.point(before['x'],218)
        self.ui.click('[data-library="materials"]');self.ui.click('[data-material="2"]')
        self.pg.locator('#brush-size').fill('12')
        self.ui.point(191,223);self.steps(40);self.ui.point(194,219);self.steps(155)
        rescued=self.snapshot()['systems']
        self.assertEqual(len(rescued['agents']),1);self.assertEqual(rescued['agents'][0]['oilStress'],0)
        self.assertEqual(rescued['counters']['oilDeaths'],0)
        # Re-import the full signed game file, including distributed oil and the
        # animal's already accumulated stress. No rescue is applied to this fork.
        self.imported(json.dumps(exposed).encode(),'受胁淡水鱼',2)
        resumed=self.snapshot()
        self.assertEqual(resumed['systems'],exposed['systems']);self.assertEqual(resumed['engine'],exposed['engine'])
        self.steps(200)
        fatal=self.snapshot()['systems']
        self.assertEqual(fatal['agents'],[]);self.assertEqual(fatal['counters']['oilDeaths'],1)
        self.assertEqual(fatal['counters']['saltDeaths']+fatal['counters']['airDeaths']+fatal['counters']['heatDeaths'],0)


if __name__=='__main__':
    unittest.main()
