"""Verify the four player-selectable canvas views with actual brushes and probes."""
import unittest
import test_browser as base


class FieldDisplay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.BrowserAcceptance.setUpClass()

    @classmethod
    def tearDownClass(cls):
        base.BrowserAcceptance.tearDownClass()

    def setUp(self):
        self.ui = base.BrowserAcceptance()
        self.ui.setUp()
        self.pg = self.ui.pg
        self.ui.new(name="Field samples")

    def tearDown(self):
        self.ui.tearDown()

    def radius(self, size):
        self.pg.eval_on_selector("#brush-size", "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}));}",size)

    def material(self, number):
        self.ui.click(f'[data-material="{number}"]')

    def stroke(self,x1,y1,x2,y2):
        canvas=self.pg.locator('#world')
        canvas.scroll_into_view_if_needed()
        r=canvas.bounding_box()
        point=lambda x,y:(r['x']+(x+.5)*r['width']/416,r['y']+(y+.5)*r['height']/232)
        self.pg.mouse.move(*point(x1,y1));self.pg.mouse.down()
        self.pg.mouse.move(*point(x2,y2),steps=12);self.pg.mouse.up()

    def probe(self,x,y):
        self.ui.click('[data-tool="probe"]')
        self.ui.point(x,y)
        dlg=self.pg.locator('#dialog')
        data=dlg.locator('.probe-stat').evaluate_all("(els)=>Object.fromEntries(els.map(e=>[e.querySelector('span').textContent,e.querySelector('strong').textContent]))")
        title=self.pg.locator('#dialog-title').inner_text()
        self.pg.keyboard.press('Escape')
        return title, int(data['温度'].split()[0]),int(data['局部光圈'].rstrip('%'))

    def mode(self, mode):
        self.pg.select_option('#field-mode',mode)

    def pixels(self, points):
        return self.pg.eval_on_selector('#world',
            "(c,points)=>points.map(([x,y])=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data))",points)

    def advance(self,n):
        self.pg.evaluate("(n)=>{for(let k=0;k<n;k++)document.getElementById('step').click();}", n)

    def oil_chamber(self):
        # Four glass rows (115..118), two air rows, oil immediately above
        # the sheet and the r20 fire circle centred on the reported grid point.
        self.radius(1);self.material(201)
        for x in [109,182]:self.stroke(x,120,x,127)
        self.material(19)
        for y in [116,117]:self.stroke(108,y,183,y)
        for x in [109,182]:self.stroke(x,106,x,115)
        self.radius(3);self.material(11);self.stroke(124,110,167,110)
        self.advance(85)
        self.radius(20);self.material(6);self.ui.point(145,141)

    def test_modes_match_cold_heat_and_cold_light_at_desktop_and_narrow_widths(self):
        self.radius(1)
        points=[[108,90],[150,90],[193,90]]
        for id,(x,y) in zip([10,183,32],points):
            self.material(id);self.ui.point(x,y)
        self.ui.click('[data-tool="heat"]');self.ui.point(*points[2])
        self.ui.click('[data-tool="brush"]')
        views={}
        for mode in ['material','heat','light','both']:
            self.mode(mode);views[mode]=self.pixels(points)
            self.assertEqual(self.pg.locator('#heat-scale').is_visible(), mode in ['heat','both'])
        self.assertNotEqual(views['heat'][0],views['material'][0]);self.assertEqual(views['light'][0],views['material'][0])
        self.assertEqual(views['heat'][1],views['material'][1]);self.assertNotEqual(views['light'][1],views['material'][1])
        self.assertNotEqual(views['heat'][2],views['material'][2]);self.assertEqual(views['light'][2],views['material'][2])
        for width in [1280,390,320]:
            self.pg.set_viewport_size({'width':width,'height':850})
            self.mode('heat')
            self.assertEqual(self.pg.locator('#heat-scale span').all_text_contents(),['−30','20','100','235','600','1200+ °C'])
            for selector in ['#field-mode','#heat-scale']:
                self.assertTrue(self.pg.locator(selector).is_visible())
                fits=self.pg.eval_on_selector(selector,"e=>{const a=e.getBoundingClientRect(),b=document.querySelector('#viewport').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right+1&&a.bottom<=b.bottom+1;}")
                self.assertTrue(fits,(width,selector))
            self.mode('light');self.assertFalse(self.pg.locator('#heat-scale').is_visible())

    def test_glass_oil_fire_case_uses_visible_temperature_and_light_fields(self):
        self.oil_chamber()
        oil,temp,light=self.probe(145,114)
        self.assertIn('油',oil);self.assertEqual(temp,20);self.assertGreater(light,0)
        glass,temp,_=self.probe(145,117);self.assertIn('玻璃',glass);self.assertEqual(temp,20)
        self.advance(18)
        _,oil_temp,_=self.probe(145,114);_,glass_temp,_=self.probe(145,117)
        self.assertGreater(glass_temp,oil_temp)
        self.assertGreater(glass_temp,20)
        self.ui.click('[data-tool="brush"]')
        self.mode('material');base_pixels=self.pixels([[145,114],[145,117]])
        self.mode('heat');heated=self.pixels([[145,114],[145,117]])
        self.assertNotEqual(base_pixels[1],heated[1])

    def test_glow_reaches_the_wall_face_but_not_its_shadow_and_clears_on_erase(self):
        self.radius(1);self.material(201);self.stroke(162,78,162,106)
        self.material(183);self.ui.point(157,92)
        wall,_,face=self.probe(161,92)
        _,_,behind=self.probe(164,92)
        self.assertIn('墙',wall);self.assertGreater(face,0);self.assertEqual(behind,0)
        self.material(32);self.ui.point(153,92)
        self.ui.click('[data-tool="heat"]');self.ui.point(153,92)
        # The copper is opaque. Its exposed right face can receive the source
        # while a pixel one cell deeper in the same sample is shadowed.
        _,before,lit=self.probe(154,92)
        self.assertGreater(before,100);self.assertGreater(lit,0)
        self.ui.click('[data-tool="erase"]');self.ui.point(157,92)
        _,after,off=self.probe(154,92)
        self.assertEqual(after,before);self.assertEqual(off,0)
