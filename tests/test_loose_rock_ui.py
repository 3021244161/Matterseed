"""Normal-gravity brush tests for ID 3 and its rigid building-material control.

The release version selects the historical 1.3.2 (rigid) or 1.3.3+ (granular)
contract. MATTERSEED_ROCK_EXPECTATION=loose also tests a pre-version-bump build.
MATTERSEED_ROCK_AUDIT optionally names a directory for sampled trajectories.
"""
import base64
from collections import Counter
import gzip
import json
import os
from pathlib import Path
import unittest

import test_browser as base
import test_world_behavior as gameplay


def grains(seed, material):
    """Map each occupied index to its authored/saved RGB, without rendering overlays."""
    data=base64.b64decode(seed["engine"]["data"],validate=True)
    cells={};index=offset=0
    while offset<len(data):
        run=int.from_bytes(data[offset:offset+2],"little")
        kind=data[offset+2]
        if kind==material:
            pigment=bytes(data[offset+3:offset+6]).hex()
            for at in range(index,index+run):cells[at]=pigment
        index+=run
        offset+=8 if kind else 3
    return cells


def shape(indices):
    xs=[i%416 for i in indices];ys=[i//416 for i in indices]
    return {
        "count":len(xs),"left":min(xs),"top":min(ys),"right":max(xs),"bottom":max(ys),
        "width":max(xs)-min(xs)+1,"height":max(ys)-min(ys)+1
    }


class RockBrushUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.play=gameplay.WorldBehavior();self.play.setUp()
        self.ui=self.play.ui;self.pg=self.play.pg
        version=self.pg.locator('meta[name="application-version"]').get_attribute("content")
        profile=os.environ.get("MATTERSEED_ROCK_EXPECTATION","")
        self.assertIn(profile,("","loose","rigid"))
        if profile=="rigid":self.assertEqual(version,"1.3.2")
        self.legacy=(profile=="rigid" or not profile and version=="1.3.2")
        self.ui.new(name="普通岩石真实画笔")

    def tearDown(self):
        self.play.tearDown()

    def brush(self, material, radius):
        self.ui.click('[data-library="materials"]')
        self.pg.locator("#brush-size").fill(str(radius))
        self.ui.click(f'[data-material="{material}"]')

    def export(self):
        state=self.play.actual_seed()
        self.assertEqual(state["engine"]["rules"]["gravity"],1)
        return state

    @staticmethod
    def log(name,value):
        directory=os.environ.get("MATTERSEED_ROCK_AUDIT")
        if directory:
            path=Path(directory);path.mkdir(parents=True,exist_ok=True)
            (path/(name+".json")).write_text(json.dumps(value,indent=2),encoding="utf8")

    def test_single_grains_and_wide_raw_material_brushes_settle_with_their_own_pigments(self):
        samples=[(3,25),(24,88),(32,151),(33,214),(54,277),(4,340)]
        for material,x in samples:
            self.brush(material,7);self.ui.point(x,159)
            single_x=x+23
            self.brush(material,1);self.ui.point(single_x,140)
            self.ui.click('[data-tool="erase"]');self.pg.select_option("#erase-layer","matter")
            for dx,dy in [(-2,0),(2,0),(0,-2),(0,2)]:self.ui.point(single_x+dx,140+dy)
        before=self.export();self.play.steps(25);falling=self.export();self.play.steps(110);after=self.export()
        rows={}
        for material,x in samples:
            footprints=[grains(s,material) for s in (before,falling,after)]
            single_x=x+23
            single_rgb=footprints[0][140*416+single_x]
            for y,items in zip((140,165,231),footprints):
                self.assertEqual(items[y*416+single_x],single_rgb)
            original,air,landed=({i:c for i,c in items.items() if i%416!=single_x} for items in footprints)
            self.assertGreater(len(original),100)
            self.assertEqual(Counter(original.values()),Counter(air.values()))
            self.assertEqual(Counter(original.values()),Counter(landed.values()))
            a,b,c=map(shape,(original,air,landed));rows[material]=[a,b,c]
            self.assertGreater(b["top"],a["top"]+10)
            self.assertEqual(c["bottom"],231)
            if material!=4 and self.legacy:
                self.assertEqual((c["width"],c["height"]),(a["width"],a["height"]))
            else:
                self.assertGreater(c["width"],a["width"]+2)
                self.assertLess(c["height"],a["height"]-2)
        self.log("landing",rows)

    def test_stone_does_not_adhere_to_a_wall_or_a_ceiling(self):
        self.brush(201,2)
        self.play.stroke(141,207,141,114)
        self.play.stroke(236,121,283,121)
        wall=grains(self.export(),201)
        side_y=next(y for y in range(138,149) if y*416+143 in wall)
        self.brush(3,2)
        self.play.stroke(146,side_y,175,side_y)
        self.play.stroke(247,126,270,126)
        before=self.export();rock=grains(before,3);self.play.steps(130);after=self.export()
        self.assertFalse(any(i+416 in wall for i in rock))
        self.assertTrue(any(i-1 in wall for i in rock))
        self.assertTrue(any(i-416 in wall for i in rock))
        later=grains(after,3)
        self.assertEqual(Counter(rock.values()),Counter(later.values()))
        rows={}
        for label,area in [
            ("side",[i for i in rock if 151<=i%416<=175]),
            ("overhead",[i for i in rock if 248<=i%416<=270])
        ]:
            self.assertGreater(len(area),40)
            kept=sum(i in later for i in area)
            rows[label]={"initial":len(area),"retained":kept}
            if self.legacy:self.assertGreater(kept,.88*len(area))
            else:self.assertEqual(kept,0)
        self.log("adhesion",rows)

    def test_a_structure_merely_touching_the_side_of_a_wall_cannot_hang_in_the_air(self):
        readings={}
        for material in (5,19,176):
            self.ui.new(name=f"侧面接触 {material}")
            self.brush(201,2);self.play.stroke(141,205,141,110)
            wall=grains(self.export(),201)
            y=next(y for y in range(147,161) if y*416+143 in wall)
            self.brush(material,2);self.play.stroke(146,y,175,y)
            first=grains(self.export(),material)
            self.assertTrue(any(i-1 in wall for i in first))
            self.assertFalse(any(i+416 in wall for i in first))
            self.play.steps(110)
            settled=grains(self.export(),material)
            self.assertEqual(Counter(first.values()),Counter(settled.values()))
            subset=[i for i in first if 152<=i%416<=175]
            kept=sum(i in settled for i in subset)
            self.assertGreater(len(subset),40)
            readings[material]=[len(subset),kept]
            if self.legacy and material in (19,176):
                self.assertGreater(kept,.8*len(subset))
            else:
                self.assertEqual(kept,0,(material,kept))
        self.log("structure-side-contact",readings)

    def piers(self):
        self.brush(176,2)
        for x in (154,209):self.play.stroke(x,231,x,182)

    def test_only_the_masonry_control_holds_the_span_between_two_piers(self):
        rows={}
        for material in (3,176):
            self.ui.new(name=f"双墩材料 {material}")
            self.piers();self.brush(material,2)
            self.play.stroke(153,177,210,177)
            initial=self.export();g0=grains(initial,material)
            self.play.steps(95);last=self.export();g1=grains(last,material)
            self.assertEqual(Counter(g0.values()),Counter(g1.values()))
            middle=[i for i in g0 if 169<=i%416<=194 and 174<=i//416<=180]
            self.assertGreater(len(middle),75)
            kept=sum(i in g1 for i in middle)
            rows[material]={"center":len(middle),"retained":kept}
            if material==176 or self.legacy:
                self.assertGreaterEqual(kept,.75*len(middle))
            else:
                self.assertEqual(kept,0)
                self.assertGreater(sum(169<=i%416<=194 and i//416>211 for i in g1),60)
        self.log("piers",rows)

    def test_real_1_3_2_save_preserves_pigments_and_hot_iron_before_new_gravity_runs(self):
        fixture=Path(__file__).parent/"fixtures"/"unsupported-raws-1.3.2.json.gz"
        original=json.loads(gzip.decompress(fixture.read_bytes()))
        self.play.restore_player_seed(original)
        restored=self.export()
        old={**original["engine"]};actual={**restored["engine"]}
        before=base.occupied_records(old);after=base.occupied_records(actual)
        del old["data"],actual["data"]
        if not self.legacy:old["rockMotion"]=1
        if base.game_version(self.pg)>=(1,5):
            old.update(version=5,vegetation={"version":1,"next":1,"seeds":[],"groups":[],"films":[]},ripples=[])
        self.assertEqual(actual,old)
        self.assertEqual(before.keys(),after.keys())
        for i,record in before.items():
            next_record=after[i]
            if record==next_record:continue
            self.assertFalse(self.legacy)
            self.assertIn(record[0],(3,24,32,33))
            self.assertEqual(next_record[:-1],record[:-1])  # id, RGB, remaining life
            self.assertEqual(next_record[-1],record[-1]|1)  # only activate the grain
            below=i+416
            escape=below not in before or any(
                below+d not in before and (i+d not in before or before[i+d][0]==record[0])
                for d in (-1,1))
            self.assertTrue(escape,i)
        self.ui.click('[data-tool="probe"]');self.ui.point(278,172)
        self.assertIn("铁",self.pg.locator("#dialog-title").inner_text())
        self.assertIn("216 °C",self.pg.locator("#dialog-content").inner_text())
        self.ui.click("#dialog-close")
        self.play.steps(125)
        later=self.export()
        old_rock=grains(original,3);new_rock=grains(later,3)
        self.assertEqual(Counter(new_rock.values()),Counter(old_rock.values()))
        if self.legacy:self.assertEqual(new_rock,old_rock)
        else:self.assertGreater(min(i//416 for i in new_rock),200)

    def test_removing_a_real_floor_drops_the_exposed_grains_and_replays_the_active_branch(self):
        self.piers()
        self.brush(176,1);self.play.stroke(150,179,214,179)
        self.brush(3,3);self.play.stroke(153,175,210,175)
        # Give any grains below the ends time to finish sliding on the arena
        # floor before comparing two stationary snapshots of the supported bed.
        self.play.steps(110);supported=self.export()
        self.play.steps(25);rest=self.export()
        self.assertEqual(grains(supported,3),grains(rest,3))
        self.ui.click('[data-tool="erase"]');self.pg.select_option("#erase-layer","matter")
        self.pg.locator("#brush-size").fill("2")
        self.play.stroke(163,179,201,179)
        open_floor=self.export();g0=grains(open_floor,3)
        gap=[i for i in g0 if 171<=i%416<=192 and 160<=i//416<=178]
        self.assertGreater(len(gap),50)
        self.play.steps(9);branch=self.export()
        self.play.steps(95);ended=self.export();g1=grains(ended,3)
        self.assertEqual(Counter(g0.values()),Counter(g1.values()))
        retained=sum(i in g1 for i in gap)
        self.log("undercut",{"gap":len(gap),"retained":retained,"replaySteps":95})
        if self.legacy:self.assertGreater(retained,.70*len(gap))
        else:self.assertLess(retained,.15*len(gap))
        self.play.restore_player_seed(branch)
        self.play.steps(95);copy=self.export()
        self.assertEqual(copy["engine"],ended["engine"])
        self.assertEqual(copy["systems"],ended["systems"])

    def test_raw_rock_and_each_raw_metal_require_bottom_support_and_sink_in_water(self):
        # Four physically separated bays keep the same sample independent from
        # the next geometry. All fixtures are built with the scene paused and
        # grounded first. Only the material under test changes across repetitions.
        records=[]
        for material in (3,24,32,33):
            self.ui.new(name=f"承载配对 {material}")
            self.brush(176,2)
            self.play.stroke(23,230,23,125)
            for x in (82,141,184,248):self.play.stroke(x,230,x,172)
            self.brush(176,1);self.play.stroke(180,170,252,170)
            self.brush(19,2)
            for x in (296,402):self.play.stroke(x,231,x,165)
            self.brush(2,12);self.play.stroke(311,216,386,216);self.play.steps(60)
            pool=base.decode_cells(self.export()["engine"])
            surface=min(y for y in range(165,232) if pool[y*416+350]==2)
            wall_y=next(y for y in range(135,150) if pool[y*416+25]==176)
            self.brush(material,1);self.play.stroke(27,wall_y,64,wall_y)
            self.brush(material,2);self.play.stroke(81,168,142,168)
            self.play.stroke(183,167,250,167)
            self.brush(material,4);self.ui.point(350,surface-13)
            start=self.export();original=grains(start,material)
            arm=[i for i in original if i%416<70]
            self.assertTrue(any(pool[i-1]==176 for i in arm))
            self.assertFalse(any(pool[i+416]==176 for i in arm))
            self.play.steps(100);settled=self.export();rest=grains(settled,material)
            self.assertEqual(Counter(rest.values()),Counter(original.values()),material)
            def retained(first,second,left,right):
                monitored=[i for i in first if left<=i%416<=right and i//416<185]
                self.assertGreater(len(monitored),40,(material,left,right))
                return len(monitored),sum(i in second for i in monitored)
            side=retained(original,rest,34,61)
            span=retained(original,rest,96,126)
            deposit=[i//416 for i in rest if 298<=i%416<=400]
            expected_water=[i for i in original if 298<=i%416<=400]
            self.assertEqual(len(deposit),len(expected_water),material)
            self.assertGreater(min(deposit),surface+2,material)
            self.assertEqual(max(deposit),231,material)
            before_cut=[i for i in rest if 198<=i%416<=235 and i//416<185]
            self.assertGreater(len(before_cut),80,material)
            self.ui.click('[data-tool="erase"]');self.pg.select_option("#erase-layer","matter")
            self.pg.locator("#brush-size").fill("2");self.play.stroke(193,170,240,170)
            exposed=grains(self.export(),material)
            self.play.steps(90);after=grains(self.export(),material)
            self.assertEqual(Counter(exposed.values()),Counter(after.values()),material)
            cut=retained(exposed,after,199,234)
            records.append({"material":material,"side":side,"span":span,"undercut":cut,
                            "waterline":surface,"wetCount":len(deposit),"wetTop":min(deposit),"wetBottom":max(deposit)})
        self.log("raw-matrix",records)
        for row in records:
            for shape_name in ("side","span","undercut"):
                original,held=row[shape_name]
                if self.legacy:self.assertGreaterEqual(held,original*.65,(shape_name,row))
                else:self.assertLess(held,original*.15,(shape_name,row))
