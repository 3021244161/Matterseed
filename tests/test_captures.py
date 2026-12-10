"""Manual camera records: actual browser clicks, durable receipt, search and replay."""
import functools
import json
import os
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError

from playwright.sync_api import sync_playwright,expect
from tools.local_server import CaptureStore,server

BASE=Path(os.environ.get('MATTERSEED_WEB_ROOT',Path(__file__).resolve().parents[1]))

class CameraTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start()
        exe=os.environ.get('MATTERSEED_BROWSER') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
        cls.b=cls.p.chromium.launch(executable_path=exe if Path(exe).exists() else None)
    @classmethod
    def tearDownClass(cls):
        cls.b.close();cls.p.stop()

    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.records=Path(self.tmp.name)/'captures'
        self.srv=server(BASE,self.records,0)
        self.thread=threading.Thread(target=self.srv.serve_forever,daemon=True);self.thread.start()
        self.url='http://127.0.0.1:'+str(self.srv.server_port)+'/'
        self.ctx=self.b.new_context(viewport={'width':960,'height':720},accept_downloads=True)
        self.pg=self.ctx.new_page()
        self.errors=[];self.pg.on('pageerror',lambda err:self.errors.append(str(err)))

    def tearDown(self):
        self.ctx.close();self.srv.shutdown();self.srv.server_close();self.tmp.cleanup()
        self.assertEqual([],self.errors)

    def test_exact_screen_camera_current_state_replay_and_search(self):
        p=self.pg;p.goto(self.url)
        p.locator('#play').click()
        p.locator('[data-material="6"]').click()
        p.locator('#world').click(position={'x':142,'y':50})
        p.locator('#field-mode').select_option('heat')
        p.locator('#capture-scene').click()
        expect(p.locator('#toast')).to_contain_text('已保存到本机后台',timeout=20000)
        store=CaptureStore(self.records);items=store.list();self.assertEqual(len(items),1)
        m=items[0];key=m['id'];folder=self.records/key
        self.assertEqual(m['ui']['fieldMode'],'heat')
        self.assertEqual(m['ui']['imageScope'],'game-viewport')
        self.assertEqual(m['ui']['material'],6)
        self.assertTrue(m['ui']['focus']);self.assertFalse(m['ui']['playing'])
        self.assertTrue(any(a['kind']=='apply' for a in m['ui']['actions']))
        self.assertEqual(m['ui']['inputColumns'],['tick','x','y','tool','materialOrItem','radius'])
        self.assertTrue(any(s[3]=='brush' and s[4]==6 for s in m['ui']['brushSamples']))
        self.assertIsInstance(m['ui']['phaseEvents'],list)
        self.assertGreater(m['screenSize'][0],416)
        self.assertNotEqual((folder/'screen.png').read_bytes(),(folder/'world.png').read_bytes())
        state=json.loads((folder/'state.matterseed.json').read_bytes())
        self.assertEqual(state['engine']['tick'],m['tick'])
        self.assertEqual(store.list(key[-8:])[0]['id'],key)
        self.assertEqual(store.list(state['name'])[0]['id'],key)
        inspector=Path(__file__).resolve().parents[1]/'tools'/'inspect_capture.cjs'
        report=json.loads(subprocess.check_output(['node',str(inspector),key,'--records',str(self.records),'--steps','2']))
        self.assertEqual(report['savedTick'],m['tick']);self.assertEqual(report['inspectedTick'],m['tick']+2)
        self.assertEqual(report['analyzedBuild'],m['build'])
        self.assertEqual(report['brushSamples'][-1],m['ui']['brushSamples'][-1])
        self.assertEqual(report['fields'],'heat')
        p.goto(self.url+'?capture='+key)
        expect(p.locator('#toast')).to_contain_text('现场已恢复')
        expect(p.locator('#field-mode')).to_have_value('heat')
        expect(p.locator('#play')).to_have_attribute('aria-label','继续模拟')
        p.locator('.main-nav [data-nav="worlds"]').click()
        with p.expect_download() as dl:p.locator('#export-current').click()
        replay=json.loads(Path(dl.value.path()).read_bytes())
        self.assertEqual(state['engine'],replay['engine']);self.assertEqual(state['systems'],replay['systems'])

    def test_offline_scene_file_and_no_unsolicited_capture(self):
        p=self.pg;p.goto((BASE/'index.html').as_uri());p.locator('#world').wait_for()
        self.assertEqual(CaptureStore(self.records).list(),[])
        with p.expect_download(timeout=20000) as dl:p.locator('#capture-scene').click()
        saved=json.loads(Path(dl.value.path()).read_bytes())
        self.assertEqual(saved['format'],'matterseed.capture')
        self.assertEqual(saved['seed']['engine']['tick'],saved['ui']['tick'])
        p.locator('.main-nav [data-nav="worlds"]').click()
        p.set_input_files('#import-file',str(dl.value.path()))
        expect(p.locator('.world-card')).to_have_count(1)

    def test_foreign_origin_and_incomplete_requests_do_not_create_records(self):
        for origin,status in [('https://elsewhere.invalid',403),(self.url.rstrip('/'),400)]:
            req=Request(self.url+'api/captures',data=b'{}',headers={'Content-Type':'application/json','Origin':origin})
            with self.assertRaises(HTTPError) as err:urlopen(req,timeout=5)
            self.assertEqual(err.exception.code,status)
        self.assertEqual(CaptureStore(self.records).list(),[])
    def test_receiver_outage_retries_the_same_manual_capture(self):
        p=self.pg;p.goto(self.url);p.locator('#play').click()
        p.route('**/api/captures',lambda route: route.fulfill(status=503,content_type='application/json',body='{}'))
        p.locator('#capture-scene').click()
        expect(p.locator('#toast')).to_contain_text('自动补传',timeout=20000)
        self.assertEqual(CaptureStore(self.records).list(),[])
        p.unroute('**/api/captures');p.reload()
        import time
        end=time.monotonic()+12;store=CaptureStore(self.records)
        while not store.list() and time.monotonic()<end:p.wait_for_timeout(150)
        self.assertEqual(len(store.list()),1)
        p.wait_for_timeout(400)
        self.assertEqual(len(store.list()),1)

    def test_two_running_captures_keep_their_own_frame_and_context(self):
        p=self.pg;p.goto(self.url);p.wait_for_selector('#capture-scene')
        p.click('#capture-scene');p.wait_for_timeout(180)
        p.locator('#field-mode').select_option('light');p.click('#capture-scene')
        import time
        until=time.monotonic()+18;store=CaptureStore(self.records)
        while len(store.list())<2 and time.monotonic()<until:p.wait_for_timeout(120)
        records=store.list()
        self.assertEqual(len(records),2)
        first,second=sorted(records,key=lambda m:m['capturedAt'])
        self.assertLess(first['tick'],second['tick'])
        self.assertEqual([first['ui']['fieldMode'],second['ui']['fieldMode']],['material','light'])
        for m in records:
            self.assertTrue(m['ui']['playing'])
            seed=json.loads((self.records/m['id']/'state.matterseed.json').read_bytes())
            self.assertEqual(seed['engine']['tick'],m['tick'])
            self.assertEqual(seed['systems']['tick'],m['tick'])
