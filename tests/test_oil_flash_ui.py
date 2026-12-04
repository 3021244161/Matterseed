"""Check the real canvas flare independently of the heat and light overlays."""
import base64
import io
import os
import unittest
from pathlib import Path

import test_browser as harness


class OilFlashUI(unittest.TestCase):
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

    def steps(self, count):
        self.pg.locator('#step').evaluate('(b,n)=>{for(let i=0;i<n;i++)b.click()}', count)

    def material(self, material, radius):
        self.ui.click(f'[data-material="{material}"]')
        self.pg.locator('#brush-size').fill(str(radius))

    def stroke(self, x1,y1,x2,y2):
        canvas=self.pg.locator('#world')
        canvas.scroll_into_view_if_needed()
        box=canvas.bounding_box()
        px=lambda x:box['x']+(x+.5)*box['width']/416
        py=lambda y: box['y']+(y+.5)*box['height']/232
        self.pg.mouse.move(px(x1),py(y1));self.pg.mouse.down()
        self.pg.mouse.move(px(x2),py(y2),steps=max(abs(x2-x1),abs(y2-y1)))
        self.pg.mouse.up()

    def measure(self, barrier_x):
        seed=self.ui.snapshot()
        self.ui.navigate('sandbox')
        return self.pg.evaluate("""({seed,wall})=>{
          const scene=MatterLandscape.generate(seed.biome,416,232,seed.seed);
          const e=new MatterSim.Engine(document.createElement('canvas'),scene);
          e.restore(seed.engine);
          const live=document.getElementById('world');
          const screen=new Uint32Array(live.getContext('2d').getImageData(0,0,416,232).data.buffer);
          const before=JSON.stringify(e.snapshot()), normal=e.pixels.slice();
          const original=MatterFields.drawOilFlares;
          try { MatterFields.drawOilFlares=()=>{};e.frameDirty=true;e.render(); }
          finally { MatterFields.drawOilFlares=original; }
          const base=e.pixels, young=[];
          let burning=0,behindBurn=0,behindHot=-300,drift=0,changed=0,behind=0,onSolid=0,maxRange=0,maxLuma=0,minChannel=0,energy=0,continuous=true;
          for(let i=0;i<base.length;i++){
            if(e.cells[i]===11&&e.burning[i]){
              burning++;if(i%416>wall+1)behindBurn++;
              if(MatterThermal.oilFuel-e.burning[i]<MatterFields.flareSteps)young.push(i);
            }
            if(i%416>wall+1&&i%416<=wall+7)behindHot=Math.max(behindHot,e.temperature[i]);
            if(screen[i]!==normal[i])drift++;
          }
          for(const source of young){
            const y=Math.floor(source/416);
            for(let row=Math.max(0,y-10);row<=Math.min(231,y+10);row++)
              if(e.materialProperties[e.cells[row*416+wall]].transport==='gas')continuous=false;
          }
          for(let i=0;i<base.length;i++)if(normal[i]!==base[i]){
            changed++;
            if(i%416>wall+1)behind++;
            // The bright core may cover its own newly ignited oil pixel.
            // The ring may color only reachable gas, never another material.
            if(e.materialProperties[e.cells[i]].transport!=='gas'&&!young.includes(i))onSolid++;
            const a=normal[i],b=base[i],dr=(a&255)-(b&255),dg=((a>>>8)&255)-((b>>>8)&255),db=((a>>>16)&255)-((b>>>16)&255);
            const bright=.2126*dr+.7152*dg+.0722*db;
            minChannel=Math.min(minChannel,dr,dg,db);
            maxLuma=Math.max(maxLuma,bright);energy+=bright;
            let near=Infinity;for(const j of young)near=Math.min(near,Math.abs(i%416-j%416)+Math.abs(Math.floor(i/416)-Math.floor(j/416)));
            maxRange=Math.max(maxRange,near);
          }
          // Export only a small crop of this synthetic public test pond.
          const crop=document.createElement('canvas');crop.width=42;crop.height=30;
          crop.getContext('2d').drawImage(live,wall-25,46,42,30,0,0,42,30);
          return {tick:e.tick,changed,behind,onSolid,maxRange,maxLuma,minChannel,energy,burning,young:young.length,
            behindBurn,behindHot,drift,continuous,unchanged:before===JSON.stringify(e.snapshot()),crop:crop.toDataURL('image/png')};
        }""",{'seed':seed,'wall':barrier_x})

    def test_newly_burning_oil_has_a_transient_flare_on_the_ignited_side_of_a_wall(self):
        self.ui.new(preset='empty',name='油面闪焰验收')
        self.pg.select_option('#field-mode','material')
        wall=205
        self.material(201,1)
        self.stroke(176,68,218,68)
        for x in [176,wall,218]:self.stroke(x,39,x,82)
        self.material(11,1)
        self.ui.point(201,62);self.ui.point(210,62)
        self.steps(18)
        calm=self.measure(wall)
        self.assertEqual((calm['changed'],calm['burning'],calm['drift']),(0,0,0))
        self.ui.click('[data-tool="heat"]')
        self.pg.locator('#brush-size').fill('2')
        lit=None
        for _ in range(8):
            self.ui.point(201,66);self.steps(1)
            observed=self.measure(wall)
            if observed['changed']:
                lit=observed;break
        self.assertIsNotNone(lit,'a genuinely ignited oil surface must affect the rendered canvas')
        frames=[lit]
        for count in [3,3,4,5,6,5]:
            self.steps(count);frames.append(self.measure(wall))
        peak=max(frames,key=lambda f:f['changed'])
        for frame in frames:
            self.assertEqual(frame['drift'],0,'visible game canvas must match its restored material frame')
            self.assertTrue(frame['unchanged'],'turning the render pass off must not change any saved state')
            self.assertEqual((frame['behind'],frame['onSolid'],frame['behindBurn']),(0,0,0))
            self.assertTrue(frame['continuous'],'the actual barrier must span the observed radius')
            self.assertGreaterEqual(frame['minChannel'],0,'a warm highlight must never darken the source pixel')
            self.assertLessEqual(frame['maxRange'],10)
            if frame['changed']:self.assertGreater(frame['young'],0)
        self.assertGreater(peak['changed'],lit['changed'],'the short flash expands in actual gas cells')
        self.assertGreater(peak['energy'],0)
        self.assertGreater(lit['maxLuma'],0)
        tail=next((f for f in frames if f['burning'] and not f['changed'] and not f['young']),None)
        self.assertIsNotNone(tail,'the flare must end while the underlying fuel is still burning')
        self.assertEqual(frames[-1]['changed'],0)
        output=os.environ.get('MATTERSEED_FLASH_EVIDENCE')
        if output:self.save_strip(Path(output),[calm,lit,peak,tail])
        print('Oil flare frames (tick, burning, changed pixels, radius, lowest channel delta, peak luma gain)',
              [(f['tick'],f['burning'],f['changed'],f['maxRange'],f['minChannel'],round(f['maxLuma'],2)) for f in [calm,*frames]])

    def test_water_and_ice_barriers_mask_the_flash_while_air_on_the_ignited_side_brightens(self):
        for barrier_id in (2,10):
            with self.subTest(barrier_id=barrier_id):
                wall=205
                self.ui.new(preset='empty',name='闪焰遮挡对照')
                self.pg.select_option('#field-mode','material')
                # Hold the liquid curtain in place to separate optical masking
                # from the gravity-driven motion of water/ice after ignition.
                self.ui.click('#rules')
                self.pg.select_option('#gravity','0')
                self.ui.click('#apply-rules')
                self.material(barrier_id,1)
                self.stroke(wall,138,wall,95)
                self.material(11,1)
                self.ui.point(201,116)
                self.steps(1)
                self.ui.click('[data-tool="heat"]')
                self.pg.locator('#brush-size').fill('1')
                for attempt in range(8):
                    self.ui.point(201,116);self.steps(1)
                    frame=self.measure(wall)
                    if frame['changed']:break
                self.assertGreater(frame['changed'],0)
                self.steps(6)
                expanded=self.measure(wall)
                self.assertGreater(expanded['maxRange'],wall-201)
                self.assertEqual((expanded['behind'],expanded['onSolid'],expanded['behindBurn'],expanded['drift']),
                                 (0,0,0,0))
                self.assertTrue(expanded['continuous'],'the barrier must remain physically continuous at this time')
                self.assertGreaterEqual(expanded['minChannel'],0)

    @staticmethod
    def save_strip(path,frames):
        from PIL import Image, ImageDraw, ImageFont

        sheet=Image.new('RGB',(1050,243),'#25282f')
        pen=ImageDraw.Draw(sheet)
        font_path=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'/'msyh.ttc'
        font=ImageFont.truetype(str(font_path),15) if font_path.exists() else ImageFont.load_default()
        for index,(frame,label) in enumerate(zip(frames,['点火前','刚点燃','闪焰展开','持续燃烧'])):
            image=Image.open(io.BytesIO(base64.b64decode(frame['crop'].split(',')[1]))).convert('RGB')
            x=10+260*index
            sheet.paste(image.resize((252,180),Image.Resampling.NEAREST),(x,9))
            pen.text((x,194),f'{label} · 第 {frame["tick"]} 步',fill='#eceee9',font=font)
            pen.text((x,216),f'闪焰层增亮 {frame["changed"]} 个像素',fill='#b5bec8',font=font)
        path.parent.mkdir(parents=True,exist_ok=True);sheet.save(path)


if __name__=='__main__':
    unittest.main()
