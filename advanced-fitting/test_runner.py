import tempfile, unittest, hashlib, json, subprocess, sys
from pathlib import Path
from runner import readiness, checked_file, REQUIRED, HOLD, read_manifest

class RunnerTests(unittest.TestCase):
    def fixture(self):
        return {'schema':'vip.fitting-model-lock/1','commercial_use_approved':False,
            'weights':dict.fromkeys(REQUIRED,'a'*64),
            'parser_cache':{'hub/models--fashn-ai--fashn-human-parser/blobs/model.safetensors':'b'*64}}
    def test_no_model_blocks(self):
        d=readiness(Path('.'),Path('.'),{},lambda _:False,lambda *a:False)
        self.assertEqual(d['status'],'BLOCKED');self.assertTrue(d['PRODUCT_IMPLEMENT_HOLD'])
    def test_valid_mock_only(self):
        self.assertEqual(readiness(Path('.'),Path('.'),self.fixture(),lambda _:True,lambda *a:True)['status'],'PREFLIGHT_READY_FOR_ISOLATED_RESEARCH')
    def test_missing_parser_blocks(self):
        v=self.fixture();v['parser_cache']={}
        self.assertEqual(readiness(Path('.'),Path('.'),v,lambda _:True,lambda *a:True)['status'],'BLOCKED')
    def test_commercial_switch_rejected(self):
        v=self.fixture();v['commercial_use_approved']=True
        self.assertEqual(readiness(Path('.'),Path('.'),v,lambda _:True,lambda *a:True)['status'],'BLOCKED')
    def test_checksum_and_path_escape(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/'weights';root.mkdir();(root/'x').write_bytes(b'fixture')
            h=hashlib.sha256(b'fixture').hexdigest()
            self.assertTrue(checked_file(root,'x',h));self.assertFalse(checked_file(root,'x','0'*64))
            (root.parent/'outside').write_bytes(b'fixture')
            self.assertFalse(checked_file(root,'../outside',h));self.assertFalse(checked_file(root,'x','bad'))
    def test_no_images_open_before_gate(self):
        cmd=[sys.executable,str(Path(__file__).with_name('runner.py')),'--run-lab','--person','NONEXISTENT_PRIVATE_PATH','--garment','missing','--output','blocked.png']
        r=subprocess.run(cmd,capture_output=True,text=True);self.assertEqual(r.returncode,2);self.assertNotIn('NONEXISTENT_PRIVATE_PATH',r.stdout)
        self.assertEqual(json.loads(r.stdout)['status'],'RESEARCH_RUN_BLOCKED')
    def test_manifest_invalid_fail_closed(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'lock.json';p.write_text('not json');self.assertEqual(read_manifest(p),{})
if __name__=='__main__':unittest.main()
