"""Actual brush inputs on the shipping canvas, including the time before impact."""
import unittest
import test_browser as base
import test_world_behavior as gameplay


class SnowLoadUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gameplay.WorldBehavior.setUpClass()

    @classmethod
    def tearDownClass(cls):
        gameplay.WorldBehavior.tearDownClass()

    def setUp(self):
        self.play=gameplay.WorldBehavior()
        self.play.setUp()
        self.ui=self.play.ui
        self.pg=self.ui.pg

    def tearDown(self):
        self.play.tearDown()

    def test_high_snow_then_a_real_rock_load_on_the_lower_pile(self):
        self.ui.new(name="粉雪的接触与塌落")
        self.assertEqual(self.pg.input_value("#field-mode"),"material")
        self.ui.click("#rules")
        self.pg.select_option("#ambient-temperature","-30")
        self.ui.click("#apply-rules")
        self.ui.click('[data-material="17"]')
        self.pg.locator("#brush-size").fill("12")
        for x in (191,208,225,208):
            self.ui.point(x,192)
            self.play.steps(23)
        self.play.steps(180)
        bed=self.play.actual_seed()
        self.play.steps(24)
        control=self.play.actual_seed()
        self.play.restore_player_seed(bed)
        self.ui.click('[data-material="17"]')
        self.pg.locator("#brush-size").fill("4")
        self.ui.point(208,20)
        self.play.steps(24)
        falling=self.play.actual_seed()
        low=180*416
        self.assertEqual(base.decode_cells(falling["engine"])[low:],base.decode_cells(control["engine"])[low:])
        self.assertFalse(falling["engine"]["ripples"])
        self.play.restore_player_seed(bed)
        self.ui.click('[data-material="3"]')
        self.pg.locator("#brush-size").fill("6")
        self.ui.point(208,175)
        start=self.play.actual_seed()
        self.play.steps(105)
        end=self.play.actual_seed()
        snow=base.decode_cells(bed["engine"])
        initial=base.decode_cells(start["engine"])
        result=base.decode_cells(end["engine"])
        self.assertGreater(initial.count(3),80)
        self.assertEqual(result.count(3),initial.count(3))
        self.assertGreater(sum(id==3 and snow[i]==17 for i,id in enumerate(result)),40)
        self.assertEqual(result.count(17),initial.count(17))
