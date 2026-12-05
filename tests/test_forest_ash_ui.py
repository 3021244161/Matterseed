"""Count the dry residue of a reproducible wood burn through the shipping game UI.

Run the same test on the unmodified 1.3.2 site with
MATTERSEED_WEB_ROOT=<old site> and MATTERSEED_ASH_132_BASELINE=1.
The default expectation is the current one-ash-per-five rule.
"""
import os
import unittest
from collections import Counter

import test_browser as harness


class ForestAshUI(unittest.TestCase):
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

    def material(self, material, size):
        self.ui.click(f'[data-material="{material}"]')
        self.pg.locator('#brush-size').fill(str(size))

    def stroke(self,x1,y1,x2,y2):
        canvas=self.pg.locator('#world')
        canvas.scroll_into_view_if_needed()
        box=canvas.bounding_box()
        def point(x,y):
            return box['x']+(x+.5)*box['width']/416,box['y']+(y+.5)*box['height']/232
        self.pg.mouse.move(*point(x1,y1));self.pg.mouse.down()
        self.pg.mouse.move(*point(x2,y2),steps=max(abs(x2-x1),abs(y2-y1)))
        self.pg.mouse.up()

    def steps(self,n):
        self.pg.locator('#step').evaluate('(b,n)=>{for(let i=0;i<n;i++)b.click()}',n)

    def state(self):
        seed=self.ui.snapshot()
        self.ui.navigate('sandbox')
        cells=harness.decode_cells(seed['engine'])
        # Read the actual serialized material and combustion arrays. The
        # saved world is inspected in an independent engine without advancing it.
        burning=self.pg.evaluate("""s=>{
          const e=new MatterSim.Engine(document.createElement('canvas'),
            MatterLandscape.generate(s.biome,416,232,s.seed));
          e.restore(s.engine);
          return e.burning.reduce((n,v,i)=>n+Number(!!v&&e.cells[i]===5),0);
        }""",seed)
        counts=Counter(cells)
        self.assertEqual(counts[2]+counts[35]+counts[36]+counts[146],0,'the collection tray must stay dry')
        return {'tick':seed['engine']['tick'],'wood':counts[5],'fire':counts[6],'ember':counts[21],
                'ash':counts[16],'burningWood':burning,'cells':cells,'discoveries':seed['discoveries']}

    def test_complete_dry_wood_combustion_yields_the_counted_forest_ash(self):
        self.ui.new(preset='empty',name='木材燃尽收集盘')
        self.pg.select_option('#field-mode','material')
        tray=167
        self.material(201,1)
        self.stroke(175,tray,219,tray)
        self.stroke(175,tray,175,tray-4)
        self.stroke(219,tray,219,tray-4)
        # Mask the top arm of the brush while loading the fuel. The floor
        # masks the bottom arm. After removing the mask each wood cell has
        # its own exposed upper face, even when its neighbour turns to ash.
        self.stroke(179,tray-4,215,tray-4)
        self.material(5,1)
        for x in range(181,212,6):
            self.ui.point(x,tray-2)
            self.ui.point(x+2,tray-2)
        self.ui.click('[data-tool="erase"]');self.stroke(179,tray-4,215,tray-4)
        self.ui.click('[data-tool="brush"]')
        start=self.state()
        self.assertEqual((start['wood'],start['ash'],start['ember'],start['fire']),(30,0,0,0))
        sites=[i for i,id in enumerate(start['cells']) if id==5]
        self.assertTrue(all(i//416==tray-2 and start['cells'][i-416]==0 and start['cells'][i+416]==201
                            for i in sites))
        baseline=os.environ.get('MATTERSEED_ASH_132_BASELINE')=='1'
        version=self.pg.locator('meta[name="application-version"]').get_attribute('content')
        if baseline:self.assertEqual(version,'1.3.2')

        def check_residue(sample):
            retired=start['wood']-sample['wood']-sample['ember']
            self.assertEqual(sample['ash'],retired if baseline else retired//5)

        self.material(6,4)
        for _ in range(3):self.stroke(180,tray-4,214,tray-4)
        self.steps(12)
        lit=self.state()
        self.assertGreater(lit['fire'],0)
        self.assertGreater(lit['burningWood'],0,'heat must come from a real brush igniting the timber')
        check_residue(lit)
        self.steps(100)
        middle=self.state()
        self.assertLess(middle['wood'],start['wood'])
        self.assertGreater(middle['ember']+middle['ash'],0,'observe the intermediary char/ash stage')
        check_residue(middle)
        final=middle
        for _ in range(5):
            if final['wood']==0 and final['ember']==0 and final['burningWood']==0:break
            if final['wood']>final['burningWood']:
                self.stroke(180,tray-4,214,tray-4)
            self.steps(70)
            final=self.state()
            check_residue(final)
        self.assertEqual((final['wood'],final['ember'],final['burningWood']),(0,0,0))
        self.assertIn('char',final['discoveries'])
        expected=start['wood'] if baseline else start['wood']//5
        self.assertEqual(final['ash'],expected)
        ashes=[(i%416,i//416) for i,id in enumerate(final['cells']) if id==16]
        self.assertTrue(all(175<x<219 and tray-6<=y<tray for x,y in ashes))
        history=[(r['tick'],r['wood'],r['burningWood'],r['ember'],r['ash']) for r in (start,lit,middle,final)]
        print('Forest ash',version,'(tick, wood, burning wood, ember, ash)',history)


if __name__=='__main__':
    unittest.main()
