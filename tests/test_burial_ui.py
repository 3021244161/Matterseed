"""Land-animal burial, open-head control and live excavation through the game UI."""
import json
import os
import unittest
from pathlib import Path

import test_browser as harness
import test_world_behavior as gameplay


class BurialAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.p=gameplay.WorldBehavior();self.p.setUp()
        self.ui=self.p.ui;self.pg=self.p.pg

    def tearDown(self):
        self.p.tearDown()

    def material(self,material,radius):
        self.ui.click('[data-library="materials"]')
        self.pg.locator("#brush-size").fill(str(radius))
        self.ui.click(f'[data-material="{material}"]')

    def pen(self):
        self.ui.new(name="敞口观察槽")
        self.material(19,1)
        self.p.stroke(183,231,183,170);self.p.stroke(217,231,217,170)
        self.p.stroke(183,230,217,230)
        self.ui.click('[data-library="devices"]')
        self.ui.click('[data-item="grazer"]');self.ui.point(200,228)
        q=self.p.actual_seed()
        self.assertEqual(len(q["systems"]["agents"]),1)
        self.assertEqual(q["engine"]["rules"]["gravity"],1)
        return q

    def cast(self,material,deep=True):
        if deep:
            self.material(material,7)
            # Both swaths start above the head. A player can watch the soil fall
            # through the air before it surrounds the stationary pen's inhabitant.
            for y in (182,193,202):
                self.p.stroke(189,y,211,y)
        else:
            self.material(material,1)
            # This negative control applies the thin layer at hoof height so the
            # falling stream itself never brushes the face on the way down.
            self.p.stroke(186,227,214,227)

    def observe(self,state):
        agents=state["systems"]["agents"];c=state["systems"]["counters"]
        result={"tick":state["engine"]["tick"],"deaths":c["deaths"],
                "buriedDeaths":c.get("buriedDeaths",0),"airDeaths":c.get("airDeaths",0),
                "heatDeaths":c.get("heatDeaths",0),"alive":len(agents)}
        if not agents:return result
        a=agents[0];x,y,d=a["x"],a["y"],a["heading"]
        g=harness.decode_cells(state["engine"])
        # Adult antlers, face, muzzle and the top of the back. Legs are excluded.
        silhouette=["..........p.p.","..........pp..",".........bcb..",".........sces.",
                    "........cc.cis","..s.....cc....",".ccsicsccc...."]
        inside=lambda p,q:g[q*416+p] if 0<=p<416 and 0<=q<232 else 0
        head_hits=sum(inside(x-7+(i if d>0 else 13-i),y-11+j) in (1,4,15)
                      for j,row in enumerate(silhouette) for i,ch in enumerate(row) if ch!=".")
        glass_hits=sum(inside(x-7+(i if d>0 else 13-i),y-11+j)==19
                       for j,row in enumerate(silhouette) for i,ch in enumerate(row) if ch!=".")
        result.update(x=x,y=y,heading=d,headHits=head_hits,headGlassHits=glass_hits,footInSoil=inside(x,y) in (1,4,15),
                      breath=a["breath"],health=a["health"],condition=a["condition"],
                      access=a.get("airAccess"),depth=a.get("burialDepth"),load=a.get("burialLoad"))
        return result

    @staticmethod
    def record(key,output):
        dest=os.environ.get("MATTERSEED_LOCALITY_AUDIT")
        if dest:
            path=Path(dest);path.mkdir(parents=True,exist_ok=True)
            (path/(key+".json")).write_text(json.dumps(output,indent=2),encoding="utf8")

    def test_deep_falling_soil_vs_open_and_boot_deep_controls(self):
        start=self.pen();report={}
        for label in ("open","boots","covered"):
            self.p.restore_player_seed(start)
            if label!="open":self.cast(4,deep=label=="covered")
            data=[];last=0
            for t in (0,8,16,24,32,40,48,64,80,96,128,160):
                if t:self.p.steps(t-last)
                last=t;r=self.observe(self.p.actual_seed());r["elapsed"]=t;data.append(r)
                if not r["alive"]:break
            report[label]=data
        self.record("burial-soil",report)
        for label in ("open","boots"):
            self.assertTrue(all(r["alive"]==1 and r["breath"]==90 and r["health"]==100
                                and r["headHits"]==0 for r in report[label]),(label,report[label]))
        self.assertTrue(any(r["footInSoil"] for r in report["boots"]))
        self.assertTrue(all(not r["footInSoil"] for r in report["open"]))
        deep=report["covered"]
        self.assertEqual(deep[0]["headHits"],0)
        self.assertTrue(any(r.get("headHits",0)>5 and r.get("breath",90)<90 and r.get("access")=="buried" for r in deep),deep)
        self.assertEqual((deep[-1]["alive"],deep[-1]["buriedDeaths"],deep[-1]["heatDeaths"]),(0,1,0),deep)
        self.assertEqual(deep[-1]["deaths"],deep[-1]["buriedDeaths"])
        self.ui.click("#rules")
        self.assertIn("掩埋 1",self.pg.locator("#dialog").inner_text())

    def test_saved_partially_buried_deer_survives_a_real_open_air_excavation(self):
        self.pen();self.cast(1)
        history=[];branch=None
        for t in range(4,85,4):
            self.p.steps(4);s=self.p.actual_seed();r=self.observe(s)
            r["elapsed"]=t;history.append(r)
            if r.get("access")=="buried" and 24<=r["breath"]<=72 and r["health"]>40:
                branch=s;break
            if not r["alive"]:break
        self.record("burial-before-rescue",history)
        self.assertIsNotNone(branch,history)
        hurt=self.observe(branch)
        self.p.steps(140);closed=self.observe(self.p.actual_seed())
        self.assertEqual(closed["buriedDeaths"],1)
        self.p.restore_player_seed(branch)
        restored=self.observe(self.p.actual_seed())
        for field in ("breath","health","access","depth","load","headHits"):
            self.assertEqual(restored[field],hurt[field],field)
        self.ui.click('[data-tool="erase"]');self.pg.select_option("#erase-layer","matter")
        self.pg.locator("#brush-size").fill("5")
        # Clear continuously from sky into the neck-high material. Leave a bed of
        # sand around the hooves and never target animals with the object eraser.
        for y in range(175,224,5):self.p.stroke(186,y,214,y)
        self.p.steps(72);after=self.observe(self.p.actual_seed())
        self.record("burial-rescue",{"hurt":hurt,"unopened":closed,"rescued":after})
        self.assertEqual((after["alive"],after["headHits"],after["access"],after["breath"],after["deaths"]),
                         (1,0,"open",90,0),after)
