"""Gravity, support and water-load acceptance through the shipping game UI.

MATTERSEED_WEB_ROOT can point at a freshly unpacked release. MATTERSEED_AUDIT_JSON
optionally writes the observed matrix for the version under test.
"""
import json
import os
import statistics
import unittest
from collections import Counter
from pathlib import Path

import test_browser as browser_checks


def cell_positions(cells, width, *, material=None, left=0, right=None):
    right = width if right is None else right
    return [(x, y) for y in range(len(cells) // width) for x in range(left, right)
            if (material is None and cells[y * width + x]) or
            (material is not None and cells[y * width + x] == material)]


class WorldBehavior(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        browser_checks.BrowserAcceptance.setUpClass()

    @classmethod
    def tearDownClass(cls):
        browser_checks.BrowserAcceptance.tearDownClass()

    def setUp(self):
        self.ui = browser_checks.BrowserAcceptance()
        self.ui.setUp()
        self.pg = self.ui.pg

    def tearDown(self):
        self.ui.tearDown()

    def export(self):
        seed = self.ui.snapshot()
        self.assertEqual(seed["engine"]["rules"]["gravity"], 1)
        self.ui.navigate("sandbox")
        return browser_checks.decode_cells(seed["engine"])

    def steps(self, n):
        # Each click follows the exact single-step control used by a player. Advancing
        # explicitly avoids guessing how many frames a slow CI machine got to render.
        self.pg.locator("#step").evaluate("(button,n)=>{for(let t=0;t<n;t++)button.click()}", n)

    def assert_lake_water_accounted(self, before, after, discoveries):
        # The natural lake has a soil bed. A disturbed patch can consume exactly
        # one water and one soil cell to produce one mud cell (the loam reaction).
        consumed=before.count(2)-after.count(2)
        self.assertGreaterEqual(consumed,0)
        self.assertEqual(after.count(15)-before.count(15),consumed)
        self.assertEqual(before.count(4)-after.count(4),consumed)
        if consumed:self.assertIn("loam",discoveries)

    def deposit(self, material, x, y):
        self.ui.click(f'[data-material="{material}"]')
        browser_checks.scatter_grains(self.pg)
        self.ui.point(x, y)

    def stroke(self, x1, y1, x2, y2):
        canvas=self.pg.locator("#world")
        canvas.scroll_into_view_if_needed()
        r=canvas.bounding_box()
        point=lambda x,y:(r["x"]+(x+.5)*r["width"]/416,r["y"]+(y+.5)*r["height"]/232)
        self.pg.mouse.move(*point(x1,y1))
        self.pg.mouse.down()
        self.pg.mouse.move(*point(x2,y2),steps=12)
        self.pg.mouse.up()

    def test_entire_palette_air_drops_and_the_wall_is_the_only_fixed_brush(self):
        names = self.pg.evaluate("""() => MatterSim.elements.slice(1).map(e=>[e.name,e.state])""")
        total=browser_checks.expected_palette_count(self.pg)
        self.assertEqual(len(names),total)
        gases = {6, 12, 20, 47, 48, 49, 145, 152}
        all_rows = []
        for start in range(1, total+1, 10):
            self.ui.new(name=f"悬空投放 {start}")
            positions = []
            batch=range(start,min(total+1,start+10))
            for column, material in enumerate(batch):
                x = 22 + column * 41
                positions.append(x)
                self.deposit(material, x, 56)
            initial = self.export()
            self.steps(42)
            later = self.export()
            for column, material in enumerate(batch):
                x = positions[column]
                left, right = x - 19, x + 20
                before = cell_positions(initial, 416, left=left, right=right)
                after = cell_positions(later, 416, left=left, right=right)
                self.assertTrue(before, names[material-1][0])
                original = Counter(initial[y*416+xx] for xx,y in before)
                dye = "气体或火焰" if material in gases else (
                    "繁殖体" if any(key!=material for key in original)
                    else names[material-1][1])
                # Dynamic gases can rise, condense, dissipate, aggregate or precipitate.
                # Every non-gaseous unsupported deposit must move its mass down.
                moved = (statistics.median(y for _, y in after) - statistics.median(y for _, y in before)
                         if after else None)
                unchanged = sum(initial[y*416+xx] == later[y*416+xx] for xx,y in before)
                if material==201:
                    self.assertEqual(names[material-1][0],"墙")
                    dye="固定墙"
                    passed=moved==0 and unchanged==len(before)
                elif material in gases:
                    passed = unchanged < .9*len(before)
                else:
                    passed = bool(after and moved >= 4 and unchanged <= .4*len(before))
                all_rows.append({"id":material,"name":names[material-1][0],"group":dye,
                                 "placed":dict(original),"frames":42,"medianDy":moved,
                                 "retainedAtOrigin":unchanged,"originCount":len(before),"pass":passed})
        audit = os.environ.get("MATTERSEED_AUDIT_JSON")
        if audit:
            Path(audit).write_text(json.dumps(all_rows, ensure_ascii=False,indent=2),encoding="utf8")
        failures = [f'{r["id"]} {r["name"]} ({r["medianDy"]} 格)' for r in all_rows if not r["pass"]]
        self.assertEqual(len(all_rows),total)
        self.assertFalse(failures, "空中投放失败：" + "、".join(failures))

    def test_rock_soil_and_ice_leave_a_normal_brush_stroke_unsupported(self):
        self.ui.new(name="无支撑的高空笔刷")
        for material,x in [(3,85),(4,200),(10,325)]:
            self.deposit(material,x,48)
        before=self.export()
        self.steps(90)
        after=self.export()
        for material in [3,4,10]:
            with self.subTest(material=material):
                origins=cell_positions(before,416,material=material)
                self.assertGreater(len(origins),40)
                remaining=sum(after[y*416+x] != 0 for x,y in origins)
                self.assertEqual(remaining,0)

    def test_a_single_submerged_willow_propagule_rises_to_the_lake_surface(self):
        self.ui.new(preset="hanging",name="水下一粒柳种")
        baseline_seed=self.actual_seed()
        baseline=browser_checks.decode_cells(baseline_seed["engine"])
        x,y=196,190
        surface=min(yy for yy in range(150,210) if baseline[yy*416+x]==2)
        def willow(seed):
            # Native flowers can release other real seeds during this same water treatment.
            indices=self.pg.evaluate("""s=>{
                const e=new MatterSim.Engine(document.createElement('canvas'),MatterLandscape.generate(s.biome,416,232,s.seed));
                e.restore(s.engine);
                return Array.from(e.cells.keys()).filter(i=>e.cells[i]===7 && e.plantKind[i]===113);
            }""",seed)
            return {(i%416,i//416) for i in indices if 110<=i%416<=300 and i//416>=145}
        self.pg.locator("#brush-size").fill("3")
        self.ui.click('[data-tool="erase"]')
        self.ui.point(x,y)
        self.pg.locator("#brush-size").fill("1")
        arms=[(-2,0),(2,0),(0,-2),(0,2)]
        self.ui.click('[data-material="19"]')
        # Four temporary glass tips mask all but one pixel of the smallest brush.
        # Solid tips also work in versions that allow direct underwater deposition.
        for dx,dy in arms:
            self.ui.point(x+dx,y+dy)
        self.deposit(113,x,y)
        self.ui.click('[data-tool="erase"]')
        for dx,dy in arms:
            self.ui.point(x+dx,y+dy)
        self.ui.click('[data-material="2"]')
        for dx,dy in arms:
            self.ui.point(x+dx,y+dy)
        planted=self.actual_seed()
        inserted=browser_checks.decode_cells(planted["engine"])
        self.assertEqual(willow(planted)-willow(baseline_seed),{(x,y)})
        self.steps(60)
        result=self.actual_seed()
        settled=browser_checks.decode_cells(result["engine"])
        added=willow(result)-willow(baseline_seed)
        self.assertEqual(len(added),1)
        self.assertLessEqual(next(iter(added))[1],surface+1)
        self.assert_lake_water_accounted(inserted,settled,result["discoveries"])

    def test_repeated_willow_sowing_spreads_and_displaces_lake_water(self):
        self.ui.new(preset="hanging",name="水面负载")
        # Isolate displacement from growth after a grain reaches the shore.
        self.ui.click("#rules");self.pg.select_option("#growth","0");self.ui.click("#apply-rules")
        initial=self.export()
        surface=min(y for y in range(150,220) if initial[y*416+196]==2)
        self.ui.click('[data-material="113"]')
        browser_checks.scatter_grains(self.pg)
        for _ in range(50):
            self.ui.point(196,156)
            self.steps(5)
        last_drop=self.export()
        self.steps(220)
        result=self.actual_seed()
        settled=browser_checks.decode_cells(result["engine"])
        seeds=[(x,y) for x,y in cell_positions(settled,416,material=7)
               if 105<=x<=320 and 145<=y<228]
        self.assertGreater(len(seeds),320)
        self.assertEqual(settled.count(7),last_drop.count(7))
        self.assert_lake_water_accounted(last_drop,settled,result["discoveries"])
        width=max(x for x,y in seeds)-min(x for x,y in seeds)+1
        p05=sorted(y for x,y in seeds)[len(seeds)//20]
        self.assertGreaterEqual(width,80,"seed mass should use the lake surface")
        self.assertLessEqual(surface-p05,9,"most grains should remain near the new waterline")
        self.assertGreater(sum(y>=surface for x,y in seeds),10,"the load should occupy former water cells")
        # A lake and its feeding waterfall are connected, but the falling stream
        # is not an elevated lake surface that can carry seed rafts uphill.
        upstream=[(x,y) for x,y in cell_positions(settled,416,material=7,left=264,right=276)
                  if 82<=y<surface-20 and initial[y*416+x]!=7]
        self.assertEqual(upstream,[],"seeds climbed the falling water column")

    def test_rock_and_soil_sink_while_submerged_ice_rises(self):
        self.ui.new(preset="hanging",name="同池密度对比")
        base=self.export()
        # Place an ice clump into a hole under the waterline before allowing time to pass.
        self.ui.click('[data-tool="erase"]')
        self.ui.point(186,189)
        self.deposit(10,186,189)
        self.deposit(3,225,153)
        self.deposit(4,156,153)
        initial=self.export()
        before=[y for x,y in cell_positions(initial,416,material=10,left=165,right=204) if y>=165]
        self.assertGreater(len(before),40)
        self.steps(18)
        moving=self.export()
        ice=[y for x,y in cell_positions(moving,416,material=10,left=158,right=214) if y>=155]
        self.assertTrue(ice,"ice must be observable before melting")
        self.assertLess(statistics.median(ice),statistics.median(before)-3)
        self.steps(75)
        after=self.export()
        surface=min(y for y in range(150,210) if base[y*416+225]==2)
        for material,x in [(3,225),(4,156)]:
            extra=[yy for xx,yy in cell_positions(after,416,left=x-16,right=x+17)
                   if yy>=150 and after[yy*416+xx] in ({3} if material==3 else {4,15})
                   and base[yy*416+xx] != after[yy*416+xx]]
            self.assertGreater(len(extra),20)
            self.assertGreater(statistics.median(extra),surface+2)

    def test_a_supported_brick_bridge_stays_up_until_both_pillars_are_cut(self):
        self.ui.new(name="双墩桥")
        historical=browser_checks.game_version(self.pg)<(1,3,3)
        deck_y=190 if historical else 185
        self.pg.locator("#brush-size").fill("2")
        self.ui.click('[data-material="176"]')
        self.stroke(157,230,157,190)
        self.stroke(207,230,207,190)
        self.stroke(157,deck_y,207,deck_y)
        if not historical:
            # Seat the beam directly on the tops of the posts instead of at
            # their side faces. Rounded brush fringes settle before sampling.
            self.ui.point(157,deck_y);self.ui.point(207,deck_y)
            self.steps(75)
        built=self.export()
        self.steps(30)
        self.assertEqual(self.export(),built,"a floor-supported bridge must hold together")
        self.ui.click('[data-tool="erase"]')
        self.pg.locator("#brush-size").fill("4")
        self.stroke(151,209,163,209)
        self.steps(25)
        one_pillar=self.export()
        if historical:self.assertEqual(one_pillar[190*416+182],176)
        else:
            self.assertEqual(one_pillar[deck_y*416+182],0)
            self.assertEqual(one_pillar[218*416+207],176)
            after_first=min(y for y in range(deck_y-2,225) if one_pillar[y*416+182]==176)
            self.assertGreater(after_first,deck_y+3)
        self.stroke(201,209,213,209)
        cut=self.export()
        self.steps(60)
        collapsed=self.export()
        self.assertEqual(collapsed.count(176),cut.count(176))
        self.assertEqual(collapsed[deck_y*416+182],0)
        if historical:self.assertTrue(any(collapsed[y*416+182]==176 for y in range(197,229)))
        else:
            after_second=min(y for y in range(deck_y-2,229) if collapsed[y*416+182]==176)
            self.assertGreater(after_second,after_first+3)

    def test_deer_head_contact_with_molten_metal_and_water_at_normal_gravity(self):
        # The glass observation stand shelters the hoof coordinate while the actual
        # head and back project above it. This separates a silhouette hit from the
        # old foot-only detector without modifying an agent or changing gravity.
        head_back=[
            "..........p.p.","..........pp..",".........bcb..",".........sces.",
            "........cc.cis","..s.....cc....",".ccsicsccc....",".bcciicbch...."
        ]
        for material in (2,34):
            with self.subTest(material=material):
                self.ui.new(name=f"林地鹿接触对照 {material}")
                self.pg.locator("#brush-size").fill("1")
                self.ui.click('[data-material="19"]')
                for segment in [(198,231,198,194),(202,231,202,194),(198,201,202,201),(198,194,202,194)]:
                    self.stroke(*segment)
                self.ui.click('[data-library="devices"]')
                self.ui.click('[data-item="grazer"]');self.ui.point(200,199)
                start=self.ui.snapshot();self.ui.navigate("sandbox")
                self.assertEqual(len(start["systems"]["agents"]),1)
                deer=start["systems"]["agents"][0]
                self.ui.click('[data-library="materials"]')
                self.ui.click(f'[data-material="{material}"]')
                self.pg.locator("#brush-size").fill("4")
                covered=0;last=start
                for pulse in range(8):
                    self.ui.point(deer["x"]+3*deer["heading"],deer["y"]-14)
                    for advance in (0,2,4):
                        if advance:self.steps(advance)
                        last=self.ui.snapshot();self.ui.navigate("sandbox")
                        self.assertEqual(last["engine"]["rules"]["gravity"],1)
                        agents=last["systems"]["agents"]
                        if not agents:break
                        current=agents[0];x,y=current["x"],current["y"];face=current["heading"]
                        cells=browser_checks.decode_cells(last["engine"])
                        self.assertEqual(cells[y*416+x],0,"the hoof contact point should stay dry")
                        self.assertEqual(cells[(y+1)*416+x],19,"glass separates the lower point")
                        hits=sum(cells[(y-11+r)*416+x-7+(c if face>0 else 13-c)]==material
                                 for r,row in enumerate(head_back) for c,mark in enumerate(row) if mark!=".")
                        covered=max(covered,hits)
                    if not last["systems"]["agents"]:break
                self.assertGreater(covered,0,"the treatment must contact a rendered pixel of the head or back")
                if material==34:
                    self.assertEqual(last["systems"]["agents"],[])
                    self.assertEqual(last["systems"]["counters"]["heatDeaths"],1)
                else:
                    self.assertEqual(len(last["systems"]["agents"]),1)
                    self.assertEqual(last["systems"]["counters"].get("deaths"),0)
                    self.assertEqual(last["systems"]["agents"][0].get("health",100),100)

    def test_original_1_1_deer_exposure_seed_loads_and_reacts_to_heat(self):
        fixture=Path(__file__).parent/"fixtures"/"deer-molten-1.1.json"
        original=json.loads(fixture.read_text("utf8"))
        self.assertEqual(len(original["systems"]["agents"]),1)
        self.assertNotIn("health", original["systems"]["agents"][0])
        self.ui.navigate("worlds")
        self.pg.locator("#import-file").set_input_files(fixture)
        self.pg.locator('[data-save-action="load"]').first.click()
        self.ui.click("#confirm-load")
        restored=self.ui.snapshot()
        self.assertEqual(restored["systems"]["agents"][0]["health"],100)
        self.assertEqual(browser_checks.decode_cells(restored["engine"]),
                         browser_checks.decode_cells(original["engine"]))
        self.ui.navigate("sandbox")
        self.steps(60)
        later=self.ui.snapshot()
        self.assertEqual(later["systems"]["counters"]["heatDeaths"],1)
        self.assertEqual(later["systems"]["agents"],[])

    def water_native_crown(self, slab=False):
        self.ui.new(preset="hanging",name="真树浇水对照")
        if slab:
            self.pg.locator("#brush-size").fill("1")
            self.ui.click('[data-material="201"]')  # Independent fixed control, with no bearing from the canopy.
            self.stroke(42,48,91,48)
            self.steps(25)
        native=browser_checks.native_tissue(self.actual_seed()["engine"])
        self.pg.locator("#brush-size").fill("5")
        self.deposit(2,60,35)
        return {i:native[i] for y in range(48,74) for x in range(42,91)
                for i in [416*y+x] if native.get(i) in (8,38)}

    def actual_seed(self):
        seed=self.ui.snapshot()
        self.ui.navigate("sandbox")
        return seed

    def restore_player_seed(self, seed):
        self.ui.navigate("worlds")
        count=self.pg.locator("#save-count")
        browser_checks.expect(count).not_to_have_text("…")
        old=int(count.inner_text())
        self.pg.locator("#import-file").set_input_files({
            "name":"experiment.json","mimeType":"application/json","buffer":json.dumps(seed).encode("utf8")
        })
        browser_checks.expect(count).to_have_text(str(old+1))
        self.pg.locator('[data-save-action="load"]').first.click()
        self.ui.click("#confirm-load")

    def fresh_load_pool(self):
        self.ui.new(name="承重水池")
        self.pg.locator("#brush-size").fill("2")
        self.ui.click('[data-material="19"]')
        self.stroke(124,231,124,165)
        self.stroke(276,231,276,165)
        self.pg.locator("#brush-size").fill("15")
        self.ui.click('[data-material="2"]')
        self.stroke(143,212,257,212)
        self.steps(75)
        return self.actual_seed()

    @staticmethod
    def reference_waterline(cells):
        # Open water several body lengths away from the load measures the free surface.
        columns=(*range(134,147),*range(254,267))
        levels=[min((y for y in range(155,232) if cells[y*416+x]==2),default=232) for x in columns]
        return round(statistics.median(levels))

    def surface_fixture(self, pool, kind):
        if kind=="dry":
            self.ui.new(name="同尺寸干地对照")
            self.ui.click('[data-library="materials"]')
            self.pg.locator("#brush-size").fill("2")
            self.ui.click(f'[data-material="{browser_checks.construction_material(self.pg)}"]')
            self.stroke(145,230,255,230)
            self.steps(10)
            return self.actual_seed(),200,228
        self.restore_player_seed(pool)
        self.ui.click('[data-library="materials"]')
        waterline=self.reference_waterline(browser_checks.decode_cells(pool["engine"]))
        if kind=="water":
            initial=browser_checks.decode_cells(pool["engine"])
            surface=min(y for y in range(155,232) if initial[y*416+200]==2)
            return self.actual_seed(),200,surface
        if kind=="bridge":
            self.pg.locator("#brush-size").fill("2")
            self.ui.click(f'[data-material="{browser_checks.construction_material(self.pg)}"]')
            for x in (149,251):self.stroke(x,231,x,waterline-9)
            self.ui.click('[data-material="5"]')
            self.stroke(146,waterline-13,254,waterline-13)
        elif kind=="raft":
            self.pg.locator("#brush-size").fill("5")
            self.ui.click('[data-material="5"]')
            self.stroke(168,waterline-6,232,waterline-6)
        else:
            material={"seeds":113,"wood":5,"ice":10}[kind]
            self.pg.locator("#brush-size").fill("1")
            self.ui.click(f'[data-material="{material}"]')
            if kind=="seeds": browser_checks.scatter_grains(self.pg)
            length=38 if kind=="seeds" else 8
            self.stroke(200-length,waterline-2,200+length,waterline-2)
            self.ui.click('[data-tool="erase"]')
            self.stroke(198-length,waterline-4,202+length,waterline-4)
        self.steps(12)
        fixture=self.actual_seed()
        cells=browser_checks.decode_cells(fixture["engine"])
        ids={"seeds":7,"wood":5,"ice":10,"bridge":5,"raft":5}
        positions=cell_positions(cells,416,material=ids[kind],left=172,right=229)
        self.assertTrue(positions,kind+" fixture must contain real surface material")
        x=min({x for x,y in positions},key=lambda x:abs(x-200))
        surface=min(y for xx,y in positions if xx==x)
        if kind in ("wood","ice"):
            self.assertLessEqual(sum(xx==x for xx,y in positions),2)
        if kind=="seeds":
            self.assertLessEqual(sum(xx==x for xx,y in positions),2)
        return fixture,x,surface

    def measure_pool_load(self, seed, actor, x, top, marks=(0,12,28,44,60,78)):
        initial_grid=browser_checks.decode_cells(seed["engine"])
        self.restore_player_seed(seed)
        if actor=="rock":
            self.ui.click('[data-library="materials"]')
            self.pg.locator("#brush-size").fill("5")
            self.deposit(3,x,top-7)
        else:
            self.ui.click('[data-library="devices"]')
            self.ui.click(f'[data-item="{actor}"]')
            spawn_y=top-1
            while spawn_y>0 and initial_grid[spawn_y*416+x]!=0:
                spawn_y-=1
            self.ui.point(x,spawn_y)
        rows=[]
        initial_counts=None
        prev=0
        for t in marks:
            if t>prev:self.steps(t-prev)
            prev=t
            s=self.actual_seed()
            self.assertEqual(s["engine"]["rules"]["gravity"],1)
            g=browser_checks.decode_cells(s["engine"]);counts=Counter(g)
            counters=s["systems"]["counters"]
            if initial_counts is None:
                initial_counts=counts
                initial_harvest=counters["harvested"]
                initial_feed=counters["fed"]
            self.assertEqual(counts[2]+counts[10],initial_counts[2]+initial_counts[10])
            self.assertEqual(counts[5]+counters["harvested"]-initial_harvest,initial_counts[5])
            self.assertEqual(counts[7]+counters["fed"]-initial_feed,initial_counts[7])
            self.assertEqual(counts[3],initial_counts[3])
            waterline=self.reference_waterline(g)
            if actor=="rock":
                rock=[(xx,y) for xx,y in cell_positions(g,416,material=3,left=181,right=220)
                      if initial_grid[y*416+xx]!=3]
                self.assertGreaterEqual(len(rock),64)
                foot=statistics.median(y for xx,y in rock);head=min(y for xx,y in rock);xx=x
            else:
                agents=s["systems"]["agents"]
                self.assertEqual(len(agents),1,f"{actor} at ({x},{spawn_y}), step {t}: {s['systems']['counters']}")
                a=agents[0];xx,foot=a["x"],a["y"]
                head=foot-(11 if actor=="grazer" else 6)
            rows.append({"t":t,"x":xx,"foot":foot,"head":head,"waterline":waterline,
                         "footDepth":foot-waterline,"headDepth":head-waterline,
                         "water":counts[2],"ice":counts[10],"wood":counts[5],"seeds":counts[7],
                         "rock":counts[3],"fed":counters["fed"],"harvested":counters["harvested"]})
        return rows

    def test_surface_loads_distinguish_deep_water_thin_floaters_and_supported_decks(self):
        pool=self.fresh_load_pool()
        matrix=[]
        for kind in ("water","dry","seeds","wood","ice","bridge","raft"):
            fixture,x,top=self.surface_fixture(pool,kind)
            for actor in (("grazer",) if kind in ("bridge","raft") else ("grazer","resident","rock")):
                rows=self.measure_pool_load(fixture,actor,x,top)
                if kind=="dry":
                    passed=(top-7<=rows[-1]["foot"]<=top-1 and rows[-1]["water"]==0)
                elif kind in ("bridge","raft"):
                    passed=max(r["footDepth"] for r in rows)<=2
                else:
                    passed=max(r["headDepth"] for r in rows)>=0
                    if actor!="rock":
                        # A creature crossing the edge of an untouched coaster is not
                        # evidence that its weight penetrated the original surface.
                        passed &= any(r["footDepth"]>=3 and abs(r["x"]-x)<=7 for r in rows)
                matrix.append({"surface":kind,"actor":actor,"pass":passed,"samples":rows})
        audit=os.environ.get("MATTERSEED_LOAD_AUDIT")
        if audit:Path(audit).write_text(json.dumps(matrix,indent=2),encoding="utf8")
        bad=[(r["surface"],r["actor"],[(s["t"],s["footDepth"]) for s in r["samples"]])
             for r in matrix if not r["pass"]]
        self.assertFalse(bad,str(bad))

    def test_real_tree_leaves_survive_a_central_throughflow_but_a_rock_slab_admits_only_edge_flow(self):
        for slab in (False,True):
            with self.subTest(stone=slab):
                leaves=self.water_native_crown(slab)
                self.assertGreater(len(leaves),500)
                coexist=[];through=[];edge=[];last=0
                for t in (15,24,32,40,48,72,104):
                    self.steps(t-last);last=t
                    saved=self.actual_seed()["engine"]
                    cells=browser_checks.decode_cells(saved)
                    layer=browser_checks.native_tissue(saved)
                    # Match each pre-existing leaf or flower at its original coordinate.
                    # A water pixel temporarily hiding a living leaf is not erosion.
                    self.assertTrue(all(layer.get(i,cells[i])==leaf for i,leaf in leaves.items()))
                    coexist.append(sum(cells[i]==2 and layer.get(i)==leaf for i,leaf in leaves.items()))
                    through.append(sum(cells[y*416+x]==2 for x in range(56,65) for y in range(72,82)))
                    edge.append(sum(cells[y*416+x]==2 for x in (*range(32,48),*range(87,101)) for y in range(54,79)))
                if slab:
                    self.assertEqual(max(coexist),0)
                    self.assertEqual(max(through),0)
                    self.assertGreater(max(edge),10)
                else:
                    self.assertGreater(max(coexist),40)
                    self.assertGreater(max(through),15)

    def test_wet_crown_probe_selective_erasers_and_downloaded_seed_replay(self):
        leaves=self.water_native_crown()
        self.steps(24)
        wet=self.actual_seed()
        expected=wet["engine"]
        cells=browser_checks.decode_cells(expected)
        native=browser_checks.native_tissue(expected)
        i=next(i for i in leaves if native.get(i)==8 and cells[i]==2 and 56<=i%416<=64);x,y=i%416,i//416
        self.ui.click('[data-tool="probe"]');self.ui.point(x,y)
        self.assertIn("水",self.pg.locator("#dialog-title").inner_text())
        probe=self.pg.locator("#dialog-content").inner_text()
        for term in ("下层植被","绿叶","叶片湿度"):
            self.assertIn(term,probe)
        self.ui.click("#dialog-close")
        self.ui.click('[data-tool="erase"]')
        self.pg.locator("#brush-size").fill("1")
        self.pg.select_option("#erase-layer","plants")
        self.ui.point(x,y)
        removed=self.actual_seed()["engine"]
        self.assertEqual(browser_checks.decode_cells(removed)[i],2)
        self.assertNotIn(i,browser_checks.native_tissue(removed))
        self.ui.click("#undo")
        recovered=self.actual_seed()["engine"]
        self.assertEqual(recovered["vegetation"],expected["vegetation"])
        self.pg.select_option("#erase-layer","matter")
        self.ui.point(x,y)
        removed_water=self.actual_seed()["engine"]
        self.assertEqual(browser_checks.decode_cells(removed_water)[i],0)
        self.assertEqual(browser_checks.native_tissue(removed_water)[i],8)
        self.assertNotIn(i,{row[0] for row in removed_water["foliage"]})
        self.ui.click("#undo")
        self.steps(26)
        forward=self.actual_seed()
        self.ui.navigate("worlds")
        self.pg.locator("#import-file").set_input_files({
            "name":"wet-tree.json","mimeType":"application/json","buffer":json.dumps(wet).encode("utf8")
        })
        self.pg.locator('[data-save-action="load"]').first.click()
        self.ui.click("#confirm-load")
        restored=self.actual_seed()
        self.assertEqual(restored["engine"],expected)
        self.steps(26)
        replay=self.actual_seed()
        self.assertEqual(replay["engine"],forward["engine"])
        self.assertEqual(replay["systems"],forward["systems"])
