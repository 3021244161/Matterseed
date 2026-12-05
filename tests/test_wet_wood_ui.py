"""A real player draws and ignites a timber post, pours water, and checks its fuel.

Set MATTERSEED_WET_WOOD_133_BASELINE=1 to replay the scenes on the 1.3.3 package.
The visible roof tip confines floating wood while water flows around the post.
"""
import os
import unittest

import test_world_behavior as gameplay


class WetWoodUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.p=gameplay.WorldBehavior();self.p.setUp()
        self.ui=self.p.ui;self.pg=self.p.pg
        self.ui.new(preset='empty',name='水线与木柱')
        self.pg.select_option('#field-mode','material')
        self.baseline=os.environ.get('MATTERSEED_WET_WOOD_133_BASELINE')=='1'
        if self.baseline:
            self.assertEqual(self.pg.locator('meta[name="application-version"]').get_attribute('content'),'1.3.3')

    def tearDown(self):
        self.p.tearDown()

    def material(self,material,size):
        self.ui.click(f'[data-material="{material}"]')
        self.pg.locator('#brush-size').fill(str(size))

    def pen(self,top):
        self.material(201,1)
        for x in (181,219):self.p.stroke(x,231,x,173)
        self.p.stroke(196,top-5,204,top-5)
        self.material(5,3)
        self.p.stroke(200,228,200,top)
        self.p.steps(10)

    def flood(self,high,water=2):
        self.material(water,9)
        for y in range(226,high-1,-7):
            self.p.stroke(186,y,214,y)

    def spark(self,at):
        self.material(6,4)
        for _ in range(3):self.p.stroke(196,at,204,at)

    def sample(self):
        seed=self.p.actual_seed()
        self.assertEqual(seed['engine']['rules']['gravity'],1)
        return self.pg.evaluate("""s=>{
          const e=new MatterSim.Engine(document.createElement('canvas'),MatterLandscape.generate(s.biome,416,232,s.seed));
          e.restore(s.engine);
          const counts={wood:0,burning:0,touchingWater:0,wetSurface:0,wetSurfaceBurning:0,airSurface:0,airSurfaceBurning:0,
            deepWood:0,deepBurning:0,leftBurning:0,water:0,brine:0,steam:0,fire:0,ember:0,peakWood:-273};
          const top=[];
          for(let x=191;x<=209;x++)
            for(let y=173;y<232;y++){const id=e.cells[y*416+x];if(id===2||id===35){top.push(y);break;}}
          top.sort((a,b)=>a-b);counts.waterline=top[Math.floor(top.length/2)]??232;
          for(let y=173;y<232;y++)for(let x=182;x<=218;x++){
            const i=416*y+x,id=e.cells[i];
            if(id===2||id===35)counts.water++;
            if(id===35)counts.brine++;
            if(id===12)counts.steam++;if(id===6)counts.fire++;if(id===21)counts.ember++;
            if(id!==5)continue;
            counts.peakWood=Math.max(counts.peakWood,e.temperature[i]);
            const on=Number(e.burning[i]>0);counts.wood++;counts.burning+=on;
            if(x<=198)counts.leftBurning+=on;
            let wet=false,air=false;
            for(let d=0;d<4;d++){const j=e.neighbor(i,d);if(j<0)continue;
              const k=e.cells[j];if(k===2||k===35)wet=true;
              if(k===0||k===6||k===20)air=true;}
            if(wet)counts.touchingWater++;
            if(wet&&!air){counts.wetSurface++;counts.wetSurfaceBurning+=on;}
            if(air&&y<counts.waterline){counts.airSurface++;counts.airSurfaceBurning+=on;}
            if(y>counts.waterline+4){counts.deepWood++;counts.deepBurning+=on;}
          }
          return counts;
        }""",seed)

    def test_flooding_a_burning_post_ends_combustion_below_the_water_surface(self):
        self.pen(top=211)
        self.spark(218);self.p.steps(8)
        dry=self.sample()
        self.assertGreater(dry['burning'],0);self.assertEqual(dry['water'],0)
        self.flood(high=184)
        rows=[]
        for n in [1,3,6,12,20]:
            self.p.steps(n);rows.append(self.sample())
        print('flooded wood (wood,burning,water,steam,fire,peak wood C):',
              [tuple(s[k] for k in ('wood','burning','water','steam','fire','peakWood')) for s in [dry,*rows]],flush=True)
        self.assertTrue(all(r['water']>500 and r['wetSurface']>3 and r['deepWood']==r['wood'] for r in rows))
        self.assertTrue(all(r['airSurface']==0 for r in rows))
        if self.baseline:
            self.assertGreater(max(r['deepBurning'] for r in rows),0)
        else:
            self.assertTrue(all(r['burning']==0 and r['ember']==0 and r['fire']==0 for r in rows),rows)
            self.assertEqual(rows[-1]['wood'],dry['wood'])
            self.assertTrue(20<rows[-1]['peakWood']<rows[0]['peakWood'],'residual heat dissipates after combustion stops')

    def test_underwater_wood_remains_unlit_under_a_fire_brush_and_direct_heat(self):
        self.pen(top=211);self.flood(high=184,water=35);self.p.steps(20)
        cold=self.sample()
        self.assertEqual(cold['brine'],cold['water'])
        self.assertGreater(cold['wetSurface'],3);self.assertEqual(cold['wood'],cold['deepWood'])
        self.spark(218)
        rows=[self.sample()]
        for n in [1,4,14]:
            self.p.steps(n);rows.append(self.sample())
        if not self.baseline:
            self.assertTrue(all(r['peakWood']==cold['peakWood'] for r in rows),
                            'a fire brush cannot inject heat into an immersed wood core')
        self.ui.click('[data-tool="heat"]')
        self.pg.locator('#brush-size').fill('1')
        for _ in range(9):self.ui.point(200,218)
        hot=self.sample()
        self.assertGreater(hot['peakWood'],230,'the heat brush actually took the immersed timber past dry ignition temperature')
        self.p.steps(6);warm=self.sample()
        rows.extend([hot,warm])
        print('immersed brush control (wood,burning,fire,peak wood C):',
              [tuple(s[k] for k in ('wood','burning','fire','peakWood')) for s in rows],flush=True)
        self.assertTrue(all(r['airSurface']==0 and r['wood']==cold['wood'] for r in rows))
        if not self.baseline:
            self.assertTrue(all(r['burning']==0 and r['fire']==0 for r in rows),rows)

    def test_dry_tip_above_water_can_burn_while_the_lower_post_is_underwater(self):
        self.pen(top=191);self.flood(high=219);self.p.steps(25)
        start=self.sample()
        self.assertGreater(start['airSurface'],8);self.assertGreater(start['wetSurface'],8)
        self.assertGreater(start['deepWood'],10)
        self.spark(197);self.p.steps(5)
        burning=self.sample()
        print('partly submerged post (waterline,wood,exposed burning,deep wood,deep burning):',
              [tuple(s[k] for k in ('waterline','wood','airSurfaceBurning','deepWood','deepBurning'))
               for s in (start,burning)],flush=True)
        self.assertGreater(burning['airSurfaceBurning'],0)
        self.assertEqual(burning['deepBurning'],0)
        self.assertGreater(burning['water'],100)

    def test_a_small_splash_on_one_face_does_not_put_out_the_dry_opposite_face(self):
        self.pen(top=211)
        self.spark(218);self.p.steps(8)
        before=self.sample()
        self.assertGreater(before['leftBurning'],0)
        self.material(2,1);self.ui.point(204,218)
        touched=self.sample()
        self.assertTrue(0<touched['water']<=5)
        self.assertGreater(touched['touchingWater'],0)
        self.p.steps(8)
        after=self.sample()
        self.assertGreater(after['leftBurning'],0)
        print('small splash on right: water placed, burning wood on the left before/after',
              touched['water'],before['leftBurning'],after['leftBurning'],flush=True)


if __name__=='__main__':
    unittest.main()
