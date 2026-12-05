"""Exercise brine/freshwater mixing with the normal player brush and gravity.

To measure the previous behavior, set MATTERSEED_WEB_ROOT to the actual 1.3.3
release and MATTERSEED_BRINE_133_BASELINE=1. Current builds must homogenize
connected water; only liquid volume is conserved under this binary game rule.
"""
import os
import unittest
from collections import Counter

import test_browser as harness


WATER, OIL, BRINE, WALL = 2, 11, 35, 201


class BrineMixingUI(unittest.TestCase):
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
        self.baseline=os.environ.get('MATTERSEED_BRINE_133_BASELINE')=='1'
        if self.baseline:
            self.assertEqual(self.pg.locator('meta[name="application-version"]').get_attribute('content'),'1.3.3')

    def tearDown(self):
        self.ui.tearDown()

    def material(self,id,size):
        self.ui.click(f'[data-material="{id}"]')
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

    def basin(self,divider=False):
        self.ui.new(preset='empty',name='盐水流动对照池')
        self.pg.select_option('#field-mode','material')
        self.material(WALL,1)
        for x in ([177,201,225] if divider else [177,225]):self.stroke(x,231,x,185)

    def steps(self,n):
        self.pg.locator('#step').evaluate('(button,n)=>{for(let i=0;i<n;i++)button.click()}',n)

    def observe_steps(self,n):
        # Only observe this existing engine method and restore it on exit.
        # Every step is advanced by the visible player's single-step button.
        return self.pg.locator('#step').evaluate("""(button,n)=>{
          const observations=[],prototype=MatterSim.Engine.prototype,step=prototype.step;
          prototype.step=function(...args){
            const result=step.apply(this,args);
            let fresh=0,saline=0,oil=0,rightFresh=0,rightSaline=0,near=0,far=0,gateContacts=0;
            for(let i=0;i<this.cells.length;i++){
              const id=this.cells[i];if(id!==2&&id!==35&&id!==11)continue;
              const x=i%this.width;
              if(id===2){fresh++;if(x>=203)rightFresh++;}
              if(id===11)oil++;
              if(id===35){
                saline++;if(x>=203)rightSaline++;if(x>=203&&x<=208)near++;if(x>=218&&x<=223)far++;
                if(x>=198&&x<=205)for(let d=0;d<4;d++){
                  const next=this.neighbor(i,d);
                  if(next>=0&&this.cells[next]===2)gateContacts++;
                }
              }
            }
            observations.push({tick:this.tick,fresh,saline,oil,rightFresh,rightSaline,near,far,gateContacts});
            return result;
          };
          try{for(let i=0;i<n;i++)button.click();}finally{prototype.step=step;}
          return observations;
        }""",n)

    def read(self):
        record=self.ui.snapshot()
        self.ui.navigate('sandbox')
        self.assertEqual(record['engine']['rules']['gravity'],1)
        world=harness.decode_cells(record['engine'])
        return record,world,Counter(world)

    def pour(self,material,x,y,size,n,pause=15):
        self.material(material,size)
        for _ in range(n):
            self.ui.point(x,y)
            self.steps(pause)

    def single_drop(self,material,x,y):
        # The smallest UI brush is a five-cell plus. Mask its four arms with
        # wall tips, then remove the tips in air before gravity is stepped.
        self.material(WALL,1)
        for dx,dy in [(-2,0),(2,0),(0,-2),(0,2)]:self.ui.point(x+dx,y+dy)
        self.material(material,1);self.ui.point(x,y)
        self.ui.click('[data-tool="erase"]')
        for dx,dy in [(-2,0),(2,0),(0,-2),(0,2)]:self.ui.point(x+dx,y+dy)

    def check_volume(self,states,total):
        self.assertTrue(states)
        self.assertTrue(all(r['fresh']+r['saline']==total for r in states))

    def settling_result(self,states,initial_fresh,initial_brine):
        self.check_volume(states,initial_fresh+initial_brine)
        final=states[-1]
        if self.baseline:
            self.assertEqual((final['fresh'],final['saline']),(initial_fresh,initial_brine))
        else:
            self.assertEqual((final['fresh'],final['saline']),(0,initial_fresh+initial_brine))
        return final

    def test_one_brine_pixel_poured_above_a_connected_fresh_pool(self):
        self.basin()
        self.pour(WATER,191,211,4,3)
        self.steps(40)
        _,_,old=self.read()
        self.assertGreater(old[WATER],110);self.assertEqual(old[BRINE],0)
        self.single_drop(BRINE,191,195)
        _,_,start=self.read()
        self.assertEqual((start[WATER],start[BRINE]),(old[WATER],1))
        states=self.observe_steps(220)
        # The high drop must first travel through the air before mixing.
        self.assertEqual(states[0]['saline'],1)
        final=self.settling_result(states,start[WATER],1)
        _,_,saved=self.read()
        self.assertEqual((final['fresh'],final['saline']),(saved[WATER],saved[BRINE]))
        first=next((i+1 for i,r in enumerate(states) if r['saline']>1),None)
        complete=next((i+1 for i,r in enumerate(states) if r['fresh']==0),None)
        if not self.baseline:self.assertTrue(1<first<complete)
        print('single brine drop: initial/final (fresh,brine), first/complete steps',
              (start[WATER],1),(final['fresh'],final['saline']),first,complete)

    def test_fresh_pour_into_brine_and_a_separate_oil_layer(self):
        self.basin()
        self.pour(BRINE,203,208,4,3);self.steps(40)
        _,_,brine=self.read()
        self.material(WATER,4);self.ui.point(195,196)
        _,_,start=self.read()
        self.assertEqual(start[BRINE],brine[BRINE]);self.assertGreater(start[WATER],20)
        states=self.observe_steps(230)
        final=self.settling_result(states,start[WATER],start[BRINE])
        complete=next((i+1 for i,r in enumerate(states) if r['fresh']==0),None)
        self.material(OIL,3);self.ui.point(198,197);self.ui.point(211,197)
        initial_oil,_,oil=self.read()
        self.assertGreater(oil[OIL],20)
        self.steps(210);record,cells,end=self.read()
        self.assertEqual((end[WATER],end[BRINE]),(final['fresh'],final['saline']))
        self.assertGreater(end[OIL],0)
        def oil_units(s,grid):
            amount=100*grid.count(OIL)+s['engine'].get('oilWeathered',0)
            for index,value in s['engine'].get('oilFields',[]):amount+=value-(100 if grid[index]==OIL else 0)
            return amount
        self.assertEqual(oil_units(record,cells),
                         oil_units(initial_oil,harness.decode_cells(initial_oil['engine'])))
        columns=0
        for x in range(179,224):
            free=[y for y in range(232) if cells[y*416+x]==OIL]
            water=[y for y in range(232) if cells[y*416+x] in (WATER,BRINE)]
            if free and water:
                columns+=1
                self.assertLess(max(free),min(water))
        self.assertGreater(columns,10)
        print('fresh into brine: initial/final (fresh,brine), complete step, layered columns, accounted oil units',
              (start[WATER],start[BRINE]),(end[WATER],end[BRINE]),complete,columns,oil_units(record,cells))

    def test_solid_divider_blocks_brine_then_a_real_gate_opens_the_water_path(self):
        self.basin(divider=True)
        self.pour(BRINE,188,208,4,3);self.pour(WATER,213,208,4,3)
        _,_,initial=self.read()
        liquid_volume=initial[WATER]+initial[BRINE]
        sealed=self.observe_steps(140)
        self.check_volume(sealed,liquid_volume)
        self.assertTrue(all(r['rightSaline']==0 and r['rightFresh']==initial[WATER] for r in sealed))
        self.assertFalse(any(r['gateContacts'] for r in sealed))
        _,before,count=self.read()
        for x in range(200,203):self.assertEqual(before[230*416+x],WALL)
        self.ui.click('[data-tool="erase"]');self.pg.locator('#brush-size').fill('1')
        self.ui.point(201,230)
        _,opened,after=self.read()
        for x in range(200,203):self.assertEqual(opened[230*416+x],0)
        self.assertEqual((after[WATER],after[BRINE]),(count[WATER],count[BRINE]))
        states=self.observe_steps(220)
        final=self.settling_result(states,after[WATER],after[BRINE])
        near=next((i+1 for i,r in enumerate(states) if r['near']>0),None)
        far=next((i+1 for i,r in enumerate(states) if r['far']>0),None)
        if self.baseline:
            self.assertTrue(any(r['gateContacts'] for r in states),
                            'the old liquids should have an actual contact through the opened wall')
        else:
            self.assertIsNotNone(near);self.assertIsNotNone(far)
            self.assertLess(near,far,'the distant end must not convert before the brine reaches the open gate')
        print('partition: initial/final (fresh,brine), protected-side brine while closed, near/far after opening',
              (initial[WATER],initial[BRINE]),(final['fresh'],final['saline']),sealed[-1]['rightSaline'],near,far)


if __name__=='__main__':
    unittest.main()
