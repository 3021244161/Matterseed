"""Iron heating, melting and casting through actual material, device and probe buttons."""
import json
import os
import unittest
from pathlib import Path

import test_browser as harness
import test_world_behavior as gameplay


class IronWorkbench(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.p=gameplay.WorldBehavior();self.p.setUp()
        self.ui=self.p.ui;self.pg=self.p.pg
        self.ui.new(name="铁的温度与形态")
        self.pg.select_option("#field-mode","material")

    def tearDown(self):
        self.p.tearDown()

    def material(self,id,r=1):
        self.ui.click('[data-library="materials"]')
        self.pg.locator("#brush-size").fill(str(r))
        self.ui.click(f'[data-material="{id}"]')

    def tool(self,id,x,y):
        self.ui.click(f'[data-tool="{id}"]');self.ui.point(x,y)

    def probe(self,x,y):
        self.tool("probe",x,y)
        dlg=self.pg.locator("#dialog")
        rows=dlg.locator(".probe-stat").evaluate_all("""els=>Object.fromEntries(els.map(row=>
          [row.querySelector("span").textContent,row.querySelector("strong").textContent]))""")
        title=self.pg.locator("#dialog-title").inner_text()
        self.pg.keyboard.press("Escape")
        self.assertIn("铁的热状态",rows,title)
        self.assertIn("固液相变温度",rows,title)
        self.assertIn("加热方式",rows,title)
        self.assertIn("1538",rows["固液相变温度"])
        rgb=self.pg.locator("#world").evaluate("""(c,point)=>Array.from(
          c.getContext('2d').getImageData(...point,1,1).data.slice(0,3))""",[x,y])
        return {"title":title,"state":rows["铁的热状态"],"temperature":int(rows["温度"].split()[0]),"rgb":rgb}

    def seed(self):
        s=self.p.actual_seed()
        self.assertEqual(s["engine"]["rules"]["gravity"],1)
        return s

    @staticmethod
    def audit(key,record):
        directory=os.environ.get("MATTERSEED_IRON_AUDIT")
        if directory:
            out=Path(directory);out.mkdir(parents=True,exist_ok=True)
            (out/(key+".json")).write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding="utf8")

    def test_native_heat_brush_reveals_red_hot_solid_then_molten_iron_and_hot_cast(self):
        # Side walls and the floor mask all but one pixel of the smallest iron brush.
        self.material(19)
        for line in [(198,231,198,218),(202,231,202,218),(198,229,202,229)]:
            self.p.stroke(*line)
        self.material(33);self.ui.point(200,228)
        x,y=200,227;i=y*416+x
        cold=self.seed();cells=harness.decode_cells(cold["engine"])
        self.assertEqual((cells[i],cells.count(33),cells.count(34)),(33,1,0))
        samples=[self.probe(x,y)]
        self.assertEqual((samples[0]["state"],samples[0]["temperature"]),("固态铁",20))
        for _ in range(14):
            self.tool("heat",x,y)
            current=self.probe(x,y);samples.append(current)
            if "熔融金属" in current["title"]:break
        self.audit("iron-stages",samples)
        preheated=next((r for r in samples if "预热" in r["state"]),None)
        red=next((r for r in samples if "红热" in r["state"]),None)
        self.assertIsNotNone(preheated,samples);self.assertIsNotNone(red,samples)
        self.assertTrue(20<preheated["temperature"]<red["temperature"]<1538)
        self.assertIn("铁",red["title"]);self.assertNotIn("熔融",red["title"])
        self.assertGreater(red["rgb"][0],red["rgb"][2]+40)
        self.assertNotEqual(red["rgb"],samples[0]["rgb"])
        for r in samples:
            if "熔化吸热" in r["state"]:self.assertEqual(r["temperature"],1538)
        self.assertGreaterEqual(samples[-1]["temperature"],1538)
        self.assertIn("铁水",samples[-1]["state"])
        molten=self.seed();m=harness.decode_cells(molten["engine"])
        self.assertEqual((m[i],m.count(33),m.count(34)),(34,0,1))
        self.assertIn("iron-remelt",molten["discoveries"])
        # Remove heat with the UI cooling tool. The result retains sensible heat.
        cooling=[]
        for _ in range(5):
            self.tool("cool",x,y);cast=self.probe(x,y);cooling.append(cast)
            if "熔融金属" not in cast["title"]:break
        self.audit("iron-casting",cooling)
        reformed=self.seed();m=harness.decode_cells(reformed["engine"])
        self.assertEqual((m[i],m.count(33),m.count(34)),(33,1,0))
        self.assertIn("cast",reformed["discoveries"])
        self.assertTrue(20<cast["temperature"]<=1538)

    def test_one_flame_brush_preheats_an_exposed_iron_strip_locally(self):
        self.material(19,2);self.p.stroke(156,230,234,230)
        self.material(33,3);self.p.stroke(171,226,219,226)
        self.p.steps(32)
        cells=harness.decode_cells(self.seed()["engine"])
        def surface(x):
            return (x,next(y for y in range(216,232) if cells[y*416+x]==33))
        source=surface(177);adjacent=surface(179);far=surface(210)
        cold=self.probe(*source)
        self.material(6,1);self.ui.point(*source)
        touched=self.probe(*source)
        self.assertGreater(touched["temperature"],cold["temperature"])
        self.assertEqual(self.probe(*far)["temperature"],20)
        log=[]
        for dt in (3,5,10):
            self.p.steps(dt)
            log.append([self.probe(*source),self.probe(*adjacent),self.probe(*far)])
        self.audit("ordinary-flame",{"cold":cold,"afterBrush":touched,"alongStrip":log})
        self.assertTrue(any(n["temperature"]>q["temperature"] for _,n,q in log),log)
        self.assertTrue(all(q["temperature"]<70 for _,_,q in log))
        cells=harness.decode_cells(self.seed()["engine"])
        self.assertGreater(cells.count(33),100)
        self.assertEqual(cells.count(34),0)

    def test_the_same_furnace_heats_iron_only_while_an_actual_power_source_is_connected(self):
        self.material(19,2);self.p.stroke(165,230,233,230)
        self.material(33,1);self.ui.point(203,227)
        self.ui.click('[data-library="devices"]')
        self.ui.click('[data-item="heater"]');self.ui.point(199,227)
        self.p.steps(80)
        off=self.seed();g=harness.decode_cells(off["engine"]);amount=g.count(33)
        self.assertGreater(amount,1)
        self.assertEqual(g.count(34),0)
        cold=self.probe(203,227);self.assertEqual(cold["temperature"],20)
        self.assertTrue(all(not d["powered"] for d in off["systems"]["devices"]))
        self.ui.click('[data-library="devices"]')
        self.ui.click('[data-item="generator"]');self.ui.point(190,227)
        log=[];molten=None
        for _ in range(20):
            self.p.steps(12)
            state=self.seed();g=harness.decode_cells(state["engine"])
            self.assertEqual(g.count(33)+g.count(34),amount)
            heaters=[d for d in state["systems"]["devices"] if d["type"]=="heater"]
            self.assertTrue(heaters and heaters[0]["powered"])
            if g.count(34):
                at=g.index(34);reading=self.probe(at%416,at//416)
                log.append(reading);molten=state;break
            at=g.index(33);log.append(self.probe(at%416,at//416))
        self.audit("furnace",{"unpowered":cold,"powered":log})
        self.assertIsNotNone(molten,log)
        self.assertGreater(max(v["temperature"] for v in log),cold["temperature"]+1000)
        self.assertIn("iron-remelt",molten["discoveries"])
        generator=next(d for d in molten["systems"]["devices"] if d["type"]=="generator")
        self.ui.click('[data-tool="erase"]');self.pg.select_option("#erase-layer","objects")
        self.ui.point(generator["x"],generator["y"])
        for _ in range(12):
            self.p.steps(20);ended=self.seed();final=harness.decode_cells(ended["engine"])
            if final.count(34)==0:break
        self.assertTrue(all(d["type"]!="generator" for d in ended["systems"]["devices"]))
        self.assertEqual((final.count(33),final.count(34)),(amount,0))
        self.assertIn("cast",ended["discoveries"])
