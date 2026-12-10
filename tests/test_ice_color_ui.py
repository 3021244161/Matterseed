"""Pixel-level acceptance of the ordinary ice swatch, cursor and saved pigments."""
import base64
import gzip
import json
from pathlib import Path
import unittest

import test_browser as harness
import test_world_behavior as gameplay


def saved_pixels(snapshot, wanted):
    """Decode the selected material's stored RGBs without applying display colors."""
    raw=base64.b64decode(snapshot["data"],validate=True)
    cursor=index=0
    pixels={}
    while cursor<len(raw):
        count=int.from_bytes(raw[cursor:cursor+2],"little")
        material=raw[cursor+2]
        if material==wanted:
            tone=tuple(raw[cursor+3:cursor+6])
            for i in range(index,index+count):pixels[i]=tone
        cursor+=8 if material else 3
        index+=count
    return pixels


def lifted(rgb):
    # The channel numerator is integral and cannot result in a half-integer tie.
    return tuple((4*channel+255+2)//5 for channel in rgb)


class IceColorAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.p=gameplay.WorldBehavior();self.p.setUp()
        self.pg=self.p.pg;self.ui=self.p.ui

    def tearDown(self):
        self.p.tearDown()

    def colors(self,indices):
        return [tuple(c) for c in self.pg.locator("#world").evaluate("""(canvas,indices)=>{
          const px=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
          return indices.map(i=>[px[4*i],px[4*i+1],px[4*i+2]]);
        }""",list(indices))]

    def test_original_1_3_1_ice_save_renders_lighter_without_repainting_the_world(self):
        path=Path(__file__).parent/"fixtures"/"ice-colors-1.3.1.json.gz"
        old=json.loads(gzip.decompress(path.read_bytes()))
        self.p.restore_player_seed(old)
        self.pg.select_option("#field-mode","material")
        pigments=saved_pixels(old["engine"],10)
        visible=self.colors(pigments)
        self.assertEqual(visible,[lifted(raw) for raw in pigments.values()])
        self.assertEqual(set(visible),{(167,221,233),(199,237,241),(158,213,229),(143,199,218)})
        self.assertEqual(len(set(pigments.values())),4)
        # Nearby materials remain independently recognizable at the same coordinates.
        for material,x in [(2,130),(17,234),(19,286)]:
            raw=saved_pixels(old["engine"],material)
            core=[(96+dy)*416+x+dx for dy in range(-2,3) for dx in range(-2,3)]
            controls=self.colors(core)
            self.assertEqual(controls,[raw[i] for i in core])
            self.assertTrue(set(visible).isdisjoint(controls))
        self.pg.select_option("#field-mode","heat");cold=self.colors(pigments)
        self.assertNotEqual(cold,visible)
        self.pg.select_option("#field-mode","light");self.assertEqual(self.colors(pigments),visible)
        self.pg.select_option("#field-mode","both");self.assertEqual(self.colors(pigments),cold)
        saved=self.p.actual_seed()
        expected=dict(old["engine"])
        if harness.game_version(self.pg)>=(1,3,3):
            # The fixture contains no raw minerals, so the version marker is the
            # only permitted migration. Its data bytes, fields and RNG stay exact.
            expected["rockMotion"]=1
        if harness.game_version(self.pg)>=(1,5):
            expected.update(version=5,vegetation={"version":1,"next":1,"seeds":[],"groups":[],"films":[]},ripples=[])
        self.assertEqual(saved["engine"],expected)
        self.p.restore_player_seed(saved);self.pg.select_option("#field-mode","material")
        self.assertEqual(self.colors(pigments),visible)
        self.assertEqual(self.p.actual_seed()["engine"],expected)

    def test_brush_icon_cursor_and_frost_biome_use_the_pale_ice_color(self):
        self.ui.new(name="冰笔刷")
        self.pg.select_option("#field-mode","material")
        self.ui.click('[data-material="10"]')
        self.ui.point(190,90)
        actual=self.p.actual_seed();pigments=saved_pixels(actual["engine"],10)
        self.assertEqual(self.colors(pigments),[lifted(c) for c in pigments.values()])
        self.pg.locator("#world").hover(position={"x":50,"y":35})
        self.assertEqual(self.pg.locator("#brush-cursor").evaluate("el=>getComputedStyle(el).borderTopColor"),"rgb(167, 221, 233)")
        self.assertTrue(self.pg.locator('[data-material="10"] img').evaluate("""async img=>{
          await img.decode();const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;
          const ctx=c.getContext("2d");ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,c.width,c.height).data;
          for(let i=0;i<a.length;i+=4)if(a[i]===167 && a[i+1]===221 && a[i+2]===233 && a[i+3]===255)return true;
          return false;
        }"""))
        self.ui.new(preset="frost",name="霜松湖岸")
        self.pg.select_option("#field-mode","material")
        authored=self.p.actual_seed();pigments=saved_pixels(authored["engine"],10)
        self.assertGreater(len(pigments),100)
        indices=list(pigments)[::5]
        # Wildlife can be in front of a few native ice pixels when the player
        # pauses. Compare the material layer and the composed game view separately.
        layers=self.pg.evaluate("""([seed,indices])=>{
          const canvas=document.createElement('canvas');
          const engine=new MatterSim.Engine(canvas,MatterLandscape.generate(seed.biome,416,232,seed.seed));
          engine.restore(seed.engine);
          const ctx=canvas.getContext('2d');
          const read=()=>{
            const p=ctx.getImageData(0,0,416,232).data;
            return indices.map(i=>[p[i*4],p[i*4+1],p[i*4+2]]);
          };
          const matter=read(),life=new MatterSystems.Session(engine,seed.mode,seed.seed,{initialize:false});
          life.restore(seed.systems);life.draw(ctx);
          return {matter,scene:read()};
        }""",[authored,indices])
        self.assertEqual([tuple(rgb) for rgb in layers["matter"]],[lifted(pigments[i]) for i in indices])
        self.assertEqual(self.colors(indices),[tuple(rgb) for rgb in layers["scene"]])
