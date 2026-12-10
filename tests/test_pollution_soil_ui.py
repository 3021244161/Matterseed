"""Player-brush acceptance of oil exposure and soil bearing at default gravity.

MATTERSEED_WEB_ROOT can name the product directory from an unpacked release.
Run with python -m unittest discover -s tests -p test_pollution_soil_ui.py -v.
"""
import json
import gzip
import os
import statistics
import unittest
from collections import Counter
from pathlib import Path

import test_browser as harness
import test_world_behavior as gameplay


def matter(seed):
    return harness.decode_cells(seed["engine"])


def plants(seed):
    cells=matter(seed)
    visible={8,18,38,39}
    out={i:cell for i,cell in enumerate(cells) if cell in visible}
    for row in seed["engine"]["foliage"]:
        if row[1] in visible:out[row[0]]=row[1]
    if "vegetation" in seed["engine"]:
        for plant in seed["engine"]["vegetation"]["groups"]:
            if plant["art"]:
                for dx,dy,kind,_ in plant["art"]:
                    x,y=plant["x"]+dx,plant["y"]+dy
                    if 0<=x<416 and 0<=y<232 and kind in visible and (dy+512)*1024+dx+512 not in plant["cuts"]:
                        out[y*416+x]=kind
            elif plant["mature"] and plant["kind"] in visible:
                out[plant["y"]*416+plant["x"]]=plant["kind"]
    return out


class PollutionSoilAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.p=gameplay.WorldBehavior()
        self.p.setUp()
        self.pg=self.p.pg
        self.u=self.p.ui

    def tearDown(self):
        self.p.tearDown()

    def material(self,id,r):
        self.u.click('[data-library="materials"]')
        self.pg.locator("#brush-size").fill(str(r))
        self.u.click(f'[data-material="{id}"]')

    def erase(self,r):
        self.pg.locator("#brush-size").fill(str(r))
        self.u.click('[data-tool="erase"]')
        self.pg.select_option("#erase-layer","matter")

    def checkpoint(self):
        s=self.p.actual_seed()
        self.assertEqual(s["engine"]["rules"]["gravity"],1)
        return s

    def soil_arm(self,id,geometry):
        natural=geometry=="island"
        self.u.new(preset="hanging" if natural else "empty",name="边缘土体")
        at_x,at_y=144,142
        if natural:
            native=self.p.export()
            options=[]
            revised=harness.game_version(self.pg)>=(1,3,3)
            ys=range(88,124) if revised else range(94,111)
            xs=range(75,125) if revised else range(87,125)
            terrain=(3,4,27,52,77,78,176,178) if revised else (3,4,27,52)
            for y in ys:
                for x in xs:
                    if native[y*416+x] not in terrain:continue
                    if all(native[(y+dy)*416+x+dx]==0 for dy in range(-1,12) for dx in range(2,30)):
                        options.append((x,y))
            self.assertTrue(options)
            at_x,at_y=max(options)
        else:
            self.material(harness.construction_material(self.pg),2)
            independent_support=harness.game_version(self.pg)>=(1,3,3)
            first_top=at_y+3 if independent_support and geometry=="bridge" else at_y-16
            self.p.stroke(at_x,231,at_x,first_top)
            if geometry=="bridge":
                self.p.stroke(at_x+29,231,at_x+29,at_y+3)
            if geometry in ("platform","cut"):
                if independent_support:
                    # A glass board touching the side of a masonry column cannot
                    # hang from it. Give the board genuine bearings under both ends.
                    for x in (at_x+3,at_x+33):
                        self.p.stroke(x,231,x,at_y+8)
                self.material(19,2)
                self.p.stroke(at_x,at_y+4,at_x+34,at_y+4)
        self.material(id,1)
        self.p.stroke(at_x+1,at_y,at_x+29,at_y)
        if geometry=="cut":
            self.p.steps(12)
            self.erase(3)
            self.p.stroke(at_x+5,at_y+5,at_x+31,at_y+5)
        old=self.checkpoint();self.p.steps(96);new=self.checkpoint()
        before,after=matter(old),matter(new)
        far=[(y*416+x) for x in range(at_x+9,at_x+30) for y in range(at_y-2,at_y+3)
             if before[y*416+x]==id]
        self.assertGreater(len(far),20)
        retained=sum(after[i]==id for i in far)
        return {"mode":geometry,"id":id,"arm":len(far),"retained":retained,
                "before":before.count(id),"after":after.count(id),"left":at_x,"y":at_y}

    def test_materials_respond_to_vertical_support_at_walls_cuts_and_floating_islands(self):
        rows=[]
        for id,geometry in [
                *((m,"wall") for m in (4,22,37,41,66,132,153,154,155)),
                (4,"platform"),(4,"cut"),(176,"bridge"),(4,"island")]:
            rows.append(self.soil_arm(id,geometry))
        failures=[]
        for r in rows:
            should_hold=r["mode"]=="platform" or r["id"]==176
            if should_hold:
                if r["retained"]<r["arm"]*.35:failures.append(r)
            elif r["retained"]>r["arm"]*.35:failures.append(r)
            if r["mode"]!="island":self.assertEqual(r["before"],r["after"],r)
        self.write_audit("support",rows)
        self.assertFalse(failures,failures)

    def flowerbed(self):
        self.u.new(name="透明花圃")
        self.material(19,2)
        self.p.stroke(176,231,176,184);self.p.stroke(226,231,226,184)
        self.material(37,4);self.p.stroke(180,229,222,229)
        self.material(38,5)
        for x in (197,200,203,206):self.u.point(x,204)
        self.p.steps(140)
        bed=self.checkpoint()
        self.assertGreaterEqual(harness.mature_plants(bed["engine"],38),2,"the exposure starts with living flowers")
        return bed

    def expose(self,bed,id,r,pulses,x=201):
        self.p.restore_player_seed(bed)
        if not id:
            self.p.steps(66)
            return self.checkpoint()
        self.material(id,r)
        for t in range(pulses):
            self.u.point(x,202)
            if t+1<pulses:self.p.steps(6)
        return self.checkpoint()

    @staticmethod
    def exposure_sample(initial,seed):
        g=matter(seed);live=plants(seed);p0=plants(initial)
        cover=seed["engine"]["foliage"]
        overlapped={r[0] for r in cover if g[r[0]]==11 and r[1] in (8,18,38,39)}
        return {"tick":seed["engine"]["tick"],"oil":g.count(11),"water":g.count(2),
                "flowers":sum(v==38 for v in live.values()),"leaves":sum(v==8 for v in live.values()),
                "leafOnOil":len(overlapped & p0.keys()),"retained":sum(live.get(i)==v for i,v in p0.items()),
                "litter":g.count(40)+sum(row[1]==40 for row in cover),
                "rootsBefore":sum(v==38 for v in p0.values()),"reseed":"reseed" in seed["discoveries"]}

    def deposits(self,seed,roi=(178,224,208,231)):
        # Read the exported seed on a separate engine; the active UI never advances
        # or changes state during measurement. Run against historical scripts as well.
        return self.pg.evaluate("""([s,b])=>{
            const e=new MatterSim.Engine(document.createElement('canvas'),
              MatterLandscape.generate(s.biome,416,232,s.seed));
            e.restore(s.engine);
            const r={soil:0,wood:0,leaf:0,water:0,soilWet:0,leafStress:0,total:0,weathered:e.oilWeathered||0,
              liveCoated:0,soilCells:0,layerEvidence:false};
            if(!e.oilResidue)return r;
            r.layerEvidence=true;
            const [left,right,top,bottom]=b;
            for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
              const i=y*416+x,id=e.cells[i],under=e.foliage.at(i),v=e.oilResidue[i];
              if([4,15,37,44,132,133,153,154,155].includes(id)){
                r.soil=Math.max(r.soil,v);r.soilWet=Math.max(r.soilWet,e.moisture[i]);
                if(v>0)r.soilCells++;
              }
              if(id===2||id===35)r.water=Math.max(r.water,v);
              if(id===5)r.wood=Math.max(r.wood,v);
              const leaf=e.vegetation?.organ[i]||under?.id||id;
              if([8,18,38,39].includes(leaf)){
                const coat=e.vegetation?.films.get(i)?.oilResidue??(under?under.oilResidue:v);
                r.leaf=Math.max(r.leaf,coat||0);r.leafStress=Math.max(r.leafStress,e.vegetation?.at(i)?.stress||under?.plantStress||e.plantStress[i]);
                if(coat>0)r.liveCoated++;
              }
            }
            for(const v of e.oilResidue)r.total+=v;
            for(const cover of [...e.foliage.layers.values(),...(e.vegetation?.films.values()||[])])r.total+=cover.oilResidue||0;
            return r;
        }""",[seed,roi])

    def test_oil_dose_contact_and_watering_are_different_observations(self):
        bed=self.flowerbed()
        matrix={}
        for name,id,r,pulses,x in [("dry",0,1,0,201),("water",2,5,12,201),
                ("light",11,1,1,201),("heavy",11,5,12,201),("separate",11,5,12,248)]:
            current=self.expose(bed,id,r,pulses,x)
            trajectory=[]
            for n in (0,24,96,240):
                if n:self.p.steps(n);current=self.checkpoint()
                trajectory.append({**self.exposure_sample(bed,current),**self.deposits(current)})
            matrix[name]=trajectory
        self.write_audit("flower",matrix)
        for key in ("dry","water","separate"):
            self.assertTrue(all(v["soil"]==v["leaf"]==0 for v in matrix[key]),key)
        self.assertTrue(matrix["water"][-1]["reseed"])
        self.assertGreater(max(v["soil"] for v in matrix["heavy"]),0)
        self.assertGreater(max(v["leaf"] for v in matrix["heavy"]),0)
        self.assertGreater(max(v["liveCoated"] for v in matrix["heavy"]),0)
        self.assertGreater(max(v["soilCells"] for v in matrix["heavy"]),
                           max(v["soilCells"] for v in matrix["light"]))
        self.assertGreater(matrix["separate"][-1]["retained"],matrix["heavy"][-1]["retained"])

    def test_wood_and_stone_rest_on_a_real_wall_and_fall_when_it_is_removed(self):
        self.u.new(name="悬空墙与普通梁")
        self.material(201,2);self.p.stroke(166,160,194,160)
        self.material(3,3);self.u.point(174,148)
        self.material(5,2);self.u.point(186,148)
        self.p.steps(32);stable=self.p.export()
        self.p.steps(36);self.assertEqual(self.p.export(),stable)
        self.assertGreater(stable.count(201),80)
        before_positions={m:[i for i,id in enumerate(stable) if id==m] for m in (3,5)}
        self.erase(4);self.p.stroke(162,161,198,161)
        cut=self.p.export();self.assertEqual(cut.count(201),0)
        self.p.steps(45);fallen=self.p.export()
        for m,old in before_positions.items():
            self.assertEqual(fallen.count(m),cut.count(m))
            self.assertTrue(all(fallen[i]!=m for i in old))
            self.assertGreater(min(i//416 for i,id in enumerate(fallen) if id==m),170)

    def test_real_1_2_island_edits_survive_migration_to_visible_removable_walls(self):
        fixture=Path(__file__).parent/"fixtures"/"hanging-edited-1.2.json.gz"
        old=json.loads(gzip.decompress(fixture.read_bytes()))
        self.assertEqual(matter(old)[104*416+71],32)
        self.assertEqual(matter(old)[120*416+210],0)
        self.p.restore_player_seed(old)
        migrated=self.p.export()
        self.assertEqual((migrated[104*416+71],migrated[120*416+210]),(32,0))
        self.assertFalse(any(migrated[y*416+x]==201 for x in range(64,78) for y in range(98,110)))
        self.assertFalse(any(migrated[y*416+x]==201 for x in range(204,216) for y in range(115,126)))
        # The separate, untouched eastern island is entitled to a masonry anchor.
        blocks=[i for i,v in enumerate(migrated) if v==201 and 307<=i%416<=322 and 87<=i//416<=100]
        self.assertTrue(blocks)
        i=blocks[len(blocks)//2];x,y=i%416,i//416
        self.u.click('[data-tool="probe"]');self.u.point(x,y)
        self.assertIn("墙",self.pg.locator("#dialog-title").inner_text())
        self.u.click("#dialog-close")
        self.erase(1);self.u.point(x,y)
        self.assertEqual(self.p.export()[i],0)
        if harness.game_version(self.pg)<(1,3,3):
            self.p.steps(36)
            fallen=self.p.export()
            self.assertEqual(fallen[104*416+71],0)
            self.assertEqual(fallen[99*416+65],0)
            return

        # Follow the player's five copper pixels and the old rocks' actual
        # pigments. A falling tree can occupy a vacated rock coordinate later.
        start=harness.occupied_records(self.checkpoint()["engine"])
        copper={i:r[1:4] for i,r in start.items() if r[0]==32}
        section={i:r[1:4] for i,r in start.items() if r[0]==3 and 56<=i%416<=78 and 96<=i//416<=110}
        self.assertEqual(len(copper),5);self.assertGreater(len(section),200)
        self.assertEqual(start[99*416+65][:4],bytes.fromhex("03786760"))
        initial_y=min(i//416 for i in copper);last=0;track=[]
        for t in (20,36,60,100):
            self.p.steps(t-last);last=t
            frame=self.checkpoint()["engine"];now=harness.occupied_records(frame)
            remaining={i:r[1:4] for i,r in now.items() if r[0]==32}
            self.assertEqual(Counter(remaining.values()),Counter(copper.values()))
            self.assertGreaterEqual(min(i//416 for i in remaining),initial_y+min(t,36)-2)
            held=sum(i in now and now[i][0]==3 and now[i][1:4]==rgb for i,rgb in section.items())
            self.assertEqual(held,0)
            self.assertNotIn(104*416+71,remaining)
            g=harness.decode_cells(frame);site=99*416+65
            self.assertIn(g[site],(0,5))
            if g[site]==5:
                self.assertTrue(self.canopy_reaches_ground(g,site))
            track.append([t,g[site],held,sorted(i//416 for i in remaining)])
        self.write_audit("legacy-island-release",track)

    @staticmethod
    def canopy_reaches_ground(grid, start):
        queue=[start];seen={start}
        for i in queue:
            below=i+416
            if below>=len(grid) or grid[below] in (3,4,27,52,176,201):
                return True
            for dx,dy in ((0,1),(-1,0),(1,0),(-1,1),(1,1)):
                x=i%416+dx;j=i+dx+dy*416
                if 0<=x<416 and j<len(grid) and j not in seen and grid[j] in (5,8,38):
                    seen.add(j);queue.append(j)
        return False

    def test_underwater_soil_loam_and_mud_cannot_rise_or_disappear(self):
        pool=self.p.fresh_load_pool();rows=[]
        for m in (4,15,22,37,44,133):
            self.p.restore_player_seed(pool)
            x,y=202,217
            self.erase(3);self.u.point(x,y)
            self.material(m,3);self.u.point(x,y)
            old=self.p.export()
            allowed={m,15} if m==4 else {m}
            positions=lambda g:[i//416 for i,v in enumerate(g) if v in allowed and 142<=i%416<=260]
            initial=positions(old)
            self.assertGreater(len(initial),10)
            self.p.steps(64);after=self.p.export();end=positions(after)
            self.assertEqual(len(initial),len(end))
            self.assertGreater(statistics.median(end),statistics.median(initial)+4,(m,initial,end))
            rows.append([m,len(initial),statistics.median(initial),statistics.median(end)])
        self.write_audit("submerged",rows)

    def test_wetted_earth_must_not_leave_an_overloaded_floating_board_suspended(self):
        # Count only unbroken columns of soil/mud touching the raft. Surrounding
        # lake water and sediment already resting on the floor are not cargo.
        pool=self.p.fresh_load_pool()
        records=[]
        for shape,id in (("wood",4),("wood",15),("wood",37),("raft",4)):
            fixture,x,top=self.p.surface_fixture(pool,shape)
            self.material(id,3);self.u.point(x,top-7)
            before=self.p.export()
            self.p.steps(250);end=self.checkpoint();g=matter(end)
            surface=self.p.reference_waterline(g)
            wood=[i for i,v in enumerate(g) if v in (5,128)]
            dry_and_mud={4,15} if id==4 else {id}
            self.assertEqual(sum(g.count(v) for v in dry_and_mud),sum(before.count(v) for v in dry_and_mud))
            if id==4:self.assertEqual(before.count(2)-g.count(2),g.count(15)-before.count(15))
            self.assertEqual(len(wood),before.count(5)+before.count(128))
            if g.count(128)>before.count(128):
                self.assertIn("buried-wood",end["discoveries"])
            net_load=0
            floor_contact=False
            density={4:9,15:8,37:9}
            for xx in {i%416 for i in wood}:
                column=[i for i in wood if i%416==xx]
                j=min(column)-416
                while j>=0 and g[j] in dry_and_mud:
                    net_load+=density[g[j]]-(6 if j//416>=surface else 0)
                    j-=416
                bottom=max(column)
                if bottom+416>=len(g) or g[bottom+416] not in (0,2):floor_contact=True
            # Timber has density 5, while the rotten-wood product has density 6.
            capacity=g.count(5)*(6-5)+g.count(128)*(6-6)
            rows=[i//416 for i in wood]
            entry={"raft":shape,"cargo":id,"wood":g.count(5),"rotted":g.count(128),"waterline":surface,
                   "raftY":statistics.median(rows),"submergedNetLoad":net_load,
                   "maximumBuoyantReserve":capacity,"bearingBelow":floor_contact}
            records.append(entry)
            self.assertTrue(floor_contact or net_load<=capacity,entry)
            if shape=="raft":
                self.assertLess(max(rows),230)
                self.assertLess(statistics.median(i//416 for i,v in enumerate(g) if v in dry_and_mud),surface+2)
        self.write_audit("mud-rafts",records)

    def test_true_tree_grass_and_wet_ground_remember_a_spill_across_cleanup_and_replay(self):
        self.u.new(preset="hanging",name="原生草岸溢油")
        self.material(11,5)
        for k in range(8):
            self.u.point(60,35)
            if k<7:self.p.steps(6)
        picked=None
        history=[]
        for n in (0,12,24,50,80):
            if n:self.p.steps(n)
            s=self.checkpoint();g=matter(s)
            canopy=self.deposits(s,(44,92,48,74))
            shore=self.deposits(s,(40,96,82,103))
            history.append({"tick":s["engine"]["tick"],"canopy":canopy,"bank":shore})
            if picked is None:
                native=harness.native_tissue(s["engine"])
                leaf=next((i for i,units in s["engine"]["vegetation"]["films"] if units>0
                           and g[i]==11 and native.get(i) in (8,38) and 45<=i%416<=89 and 49<=i//416<=74),None)
                if leaf is not None and canopy["leaf"]>0:picked=(s,leaf)
        self.write_audit("native",history)
        self.assertGreater(max(v["canopy"]["leaf"] for v in history),0)
        self.assertGreater(max(v["bank"]["soil"] for v in history),0)
        self.assertGreater(max(v["bank"]["leaf"] for v in history),0)
        self.assertIsNotNone(picked)
        before,i=picked;x,y=i%416,i//416
        self.p.restore_player_seed(before)
        self.erase(1);self.u.point(x,y)
        cleaned=self.checkpoint();g=matter(cleaned)
        self.assertEqual(g[i],0)
        self.assertIn(harness.native_tissue(cleaned["engine"])[i],(8,38))
        residue=self.deposits(cleaned,(x,x,y,y))["leaf"]
        self.assertGreater(residue,0,"removing free oil must not wash the underlying leaf")
        self.u.click('[data-tool="probe"]');self.u.point(x,y)
        self.assertIn("油污残留",self.pg.locator("#dialog-content").inner_text());self.u.click("#dialog-close")
        self.u.click("#undo")
        self.assertEqual(self.checkpoint()["engine"],before["engine"])
        self.p.steps(35);forward=self.checkpoint()
        self.p.restore_player_seed(before);self.p.steps(35)
        replay=self.checkpoint()
        self.assertEqual(forward["engine"],replay["engine"])
        self.assertEqual(forward["systems"],replay["systems"])

    def fish_tanks(self):
        self.u.new(name="隔墙双鱼池")
        self.material(19,2)
        for x in (166,204,242):self.p.stroke(x,231,x,186)
        self.material(2,3);self.p.stroke(172,228,198,228);self.p.stroke(210,228,236,228)
        self.p.steps(40)
        water=self.p.export()
        self.u.click('[data-library="devices"]');self.u.click('[data-item="fish"]')
        for x in (185,223):
            surface=min(y for y in range(190,232) if water[y*416+x]==2)
            self.u.point(x,min(231,surface+1))
        return self.checkpoint()

    def test_contaminated_soil_carries_its_coating_after_a_support_cut(self):
        self.u.new(name="油土坠落")
        self.material(19,2)
        for x in (153,225):self.p.stroke(x,231,x,168)
        self.p.stroke(153,168,225,168)
        self.material(37,2);self.p.stroke(175,160,204,160);self.p.steps(25)
        self.material(11,4)
        for k in range(6):self.u.point(191,154);self.p.steps(5)
        self.p.steps(40)
        sustained=self.checkpoint()
        upper=self.deposits(sustained,(159,219,145,167))
        self.assertGreater(upper["soil"],0)
        self.erase(2);self.p.stroke(161,168,217,168)
        removed=self.checkpoint()
        self.p.steps(110);landed=self.checkpoint()
        self.assertEqual(matter(removed).count(37),matter(landed).count(37))
        lower=self.deposits(landed,(155,223,205,231))
        self.assertGreater(lower["soil"],0,"the falling soil lost its coating")
        self.assertLessEqual(self.deposits(landed,(159,219,145,167))["soilCells"],2)
        before=self.deposits(removed)
        self.assertEqual(before["total"]+before["weathered"],lower["total"]+lower["weathered"])
        self.write_audit("compound",{"upper":upper,"lower":lower})

    def test_oil_exposure_is_local_to_the_contacted_fish_tank(self):
        pool=self.fish_tanks()
        ids=[a["id"] for a in pool["systems"]["agents"] if a["type"]=="fish"]
        self.assertEqual(len(ids),2)
        self.material(11,4)
        records=[]
        for j in range(8):
            self.u.point(185,213);self.p.steps(6)
        for n in (0,8,12,20,30,45,60,90,260,300,320,280,260):
            if n:self.p.steps(n)
            s=self.checkpoint();fish={a["id"]:a for a in s["systems"]["agents"]}
            clean=fish[ids[1]]
            self.assertEqual(clean["health"],100)
            self.assertEqual(clean.get("oilStress",0),0)
            self.assertEqual(clean.get("saltStress",0),0)
            polluted=fish.get(ids[0])
            records.append({"tick":s["engine"]["tick"],"health":polluted and polluted["health"],
                "oilStress":polluted and polluted.get("oilStress",0),"cleanHealth":clean["health"],
                "exposure":polluted and polluted.get("oilExposure",0),"salt":polluted and polluted.get("saltStress",0),
                "leftWaterDose":self.deposits(s,(169,201,211,231))["water"],
                "rightWaterDose":self.deposits(s,(207,239,211,231))["water"],
                "oilDeaths":s["systems"]["counters"].get("oilDeaths",0)})
            if not polluted:break
        self.write_audit("fish",records)
        self.assertGreater(max(v["leftWaterDose"] for v in records),0)
        self.assertEqual(max(v["rightWaterDose"] for v in records),0)
        self.assertTrue(all(v["health"]==100 for v in records[:3]),"a weak early exposure should not kill")
        self.assertGreater(max(v["exposure"] or 0 for v in records),15)
        self.assertTrue(any((v["oilStress"] or 0)>0 or v["oilDeaths"] for v in records),records)
        self.assertTrue(any(v["oilDeaths"] or v["health"]<90 for v in records),records)

    def test_deer_body_oil_contact_is_distinct_from_watering_or_heat(self):
        self.u.new(name="林地鹿常温覆油")
        self.material(19,1)
        for segment in [(198,231,198,194),(202,231,202,194),(198,201,202,201),(198,194,202,194)]:
            self.p.stroke(*segment)
        self.u.click('[data-library="devices"]');self.u.click('[data-item="grazer"]');self.u.point(200,199)
        plain=self.checkpoint();deer=plain["systems"]["agents"][0]
        tests={}
        for id in (2,11):
            self.p.restore_player_seed(plain)
            self.material(id,5);data=[];target=deer
            for n in range(20):
                if n%2==0:self.u.point(target["x"]+3*target["heading"],target["y"]-14)
                self.p.steps(4)
                s=self.checkpoint();cs=matter(s);a=s["systems"]["agents"]
                self.assertEqual(cs[199*416+200],0,"the hoof coordinate remains behind glass")
                self.assertEqual(s["systems"]["counters"]["heatDeaths"],0)
                data.append({"step":4*(n+1),"health":a and a[0]["health"],
                    "oilStress":a[0].get("oilStress",0) if a else None,
                    "x":a and a[0]["x"],"y":a and a[0]["y"],"face":a and a[0]["heading"],
                    "contactDose":a and a[0].get("oilExposure",0),"parcels":cs.count(id),
                    "oilDeaths":s["systems"]["counters"].get("oilDeaths",0)})
                if not a:break
                target=a[0]
            tests[id]=data
        self.write_audit("deer",tests)
        self.assertTrue(all(r["oilStress"]==0 and r["health"]==100 for r in tests[2]))
        self.assertTrue(any((r["oilStress"] or 0)>0 or r["oilDeaths"] for r in tests[11]),tests[11])
        self.assertTrue(any(r["oilDeaths"] or r["health"]<100 for r in tests[11]),tests[11])

    @staticmethod
    def write_audit(name,data):
        root=os.environ.get("MATTERSEED_POLLUTION_AUDIT")
        if root:
            path=Path(root);path.mkdir(parents=True,exist_ok=True)
            (path/(name+".json")).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf8")
