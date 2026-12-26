"""VIP-001 research-only local generative try-on adapter. No network downloads."""
from __future__ import annotations
import argparse, hashlib, importlib.util, json, os, re, socket
from pathlib import Path

REQUIRED=('model.safetensors','dwpose/yolox_l.onnx','dwpose/dw-ll_ucoco_384.onnx')
OFFLINE={'HF_HUB_OFFLINE':'1','TRANSFORMERS_OFFLINE':'1','HF_DATASETS_OFFLINE':'1','HF_HUB_DISABLE_TELEMETRY':'1','DO_NOT_TRACK':'1'}
PACKAGES=('torch','fashn_vton','fashn_human_parser','PIL','onnxruntime')
HOLD={'PRODUCT_IMPLEMENT_HOLD':True,'EDUCATION':'HOLD','EXECUTED':0}

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def checked_file(root,relative,wanted):
    if not isinstance(relative,str) or not isinstance(wanted,str) or not re.fullmatch('[a-f0-9]{64}',wanted):
        return False
    try:
        root=root.resolve(); p=(root/relative).resolve()
        return p.is_relative_to(root) and p.is_file() and p.stat().st_size>0 and digest(p)==wanted
    except (OSError,ValueError):
        return False

def read_manifest(path):
    try:
        if path.stat().st_size>512_000:return {}
        v=json.loads(path.read_text(encoding='utf-8'))
        return v if isinstance(v,dict) else {}
    except (OSError,ValueError):return {}

def readiness(weights,cache,manifest,package_check=None,file_check=checked_file):
    package_check=package_check or (lambda module: importlib.util.find_spec(module) is not None)
    required=manifest.get('weights',{}); parser=manifest.get('parser_cache',{})
    checks={
        'schema':manifest.get('schema')=='vip.fitting-model-lock/1',
        'packages':all(package_check(x) for x in PACKAGES),
        'weights':isinstance(required,dict) and all(k in required and file_check(weights,k,required[k]) for k in REQUIRED),
        'parser_cache':isinstance(parser,dict) and bool(parser) and all(
            isinstance(k,str) and k.startswith('hub/models--fashn-ai--fashn-human-parser/') and file_check(cache,k,v)
            for k,v in parser.items()
        ) and any(k.endswith(('model.safetensors','pytorch_model.bin')) for k in parser),
        'research_only':manifest.get('commercial_use_approved') is False,
    }
    return {'status':'PREFLIGHT_READY_FOR_ISOLATED_RESEARCH' if all(checks.values()) else 'BLOCKED', 'checks':checks,'INFERENCE_EXECUTED':0, **HOLD}

def enforce_python_offline(cache):
    # Additional Python-layer guard, not a replacement for OS-level network isolation.
    os.environ.update(OFFLINE);os.environ['HF_HOME']=str(cache.resolve())
    real_socket=socket.socket
    class LocalOnlySocket(real_socket):
        def connect(self,address):
            if self.family in (socket.AF_INET,socket.AF_INET6):raise OSError('NETWORK_BLOCKED')
            return super().connect(address)
        def connect_ex(self,address):
            if self.family in (socket.AF_INET,socket.AF_INET6):raise OSError('NETWORK_BLOCKED')
            return super().connect_ex(address)
        def sendto(self,*args):
            if self.family in (socket.AF_INET,socket.AF_INET6):raise OSError('NETWORK_BLOCKED')
            return super().sendto(*args)
    def blocked(*args,**kwargs):raise OSError('NETWORK_BLOCKED')
    socket.socket=LocalOnlySocket;socket.create_connection=blocked;socket.getaddrinfo=blocked

def load_image(path):
    from PIL import Image,ImageOps
    if not path.is_file() or not 0<path.stat().st_size<=15*1024*1024:raise ValueError('BAD_IMAGE_BYTES')
    with Image.open(path) as im:
        if im.format not in {'JPEG','PNG','WEBP'} or min(im.size)<64 or im.width*im.height>40_000_000:raise ValueError('BAD_IMAGE_FORMAT')
        rgb=ImageOps.exif_transpose(im).convert('RGB')
        rgb.thumbnail((1536,1536))
        # Rebuild an RGB image with no EXIF or source metadata.
        return Image.frombytes('RGB',rgb.size,rgb.tobytes())

def infer(weights,cache,person,garment,output,category,photo_type,seed):
    enforce_python_offline(cache)
    import torch
    if not torch.cuda.is_available() or torch.cuda.get_device_properties(0).total_memory<7.5*1024**3:
        raise RuntimeError('LOCAL_GPU_NOT_READY')
    from fashn_vton import TryOnPipeline
    person_image=load_image(person);garment_image=load_image(garment)
    pipeline=TryOnPipeline(weights_dir=str(weights.resolve()))
    result=pipeline(person_image=person_image,garment_image=garment_image,category=category,
        garment_photo_type=photo_type,num_samples=1,num_timesteps=30,seed=seed,segmentation_free=True)
    from PIL import Image
    result_image=result.images[0].convert('RGB')
    clean=Image.frombytes('RGB',result_image.size,result_image.tobytes())
    # Exclusive creation: never overwrite a person's original or earlier output.
    with output.open('xb') as f:clean.save(f,format='PNG')
    return {'status':'LOCAL_RESEARCH_IMAGE_CREATED','width':clean.width,'height':clean.height,'model':'fashn-vton-1.5',
        'research_only':True,'INFERENCE_EXECUTED':1,**HOLD}

def main(argv=None):
    p=argparse.ArgumentParser()
    p.add_argument('--weights',type=Path,default=Path('weights'));p.add_argument('--hf-home',type=Path,default=Path('hf-cache'))
    p.add_argument('--manifest',type=Path,default=Path('model-lock.json'))
    p.add_argument('--run-lab',action='store_true');p.add_argument('--offline-isolation-confirmed',action='store_true')
    p.add_argument('--research-synthetic-only',action='store_true');p.add_argument('--research-license-reviewed',action='store_true')
    p.add_argument('--person',type=Path);p.add_argument('--garment',type=Path);p.add_argument('--output',type=Path)
    p.add_argument('--category',choices=('tops','bottoms','one-pieces'),default='tops')
    p.add_argument('--photo-type',choices=('flat-lay','model'),default='flat-lay');p.add_argument('--seed',type=int,default=42)
    a=p.parse_args(argv)
    report=readiness(a.weights,a.hf_home,read_manifest(a.manifest))
    if not a.run_lab:print(json.dumps(report,ensure_ascii=False));return 0 if report['status'].startswith('PREFLIGHT_READY') else 2
    # Fail closed prior to reading any image. No commercial/customer inference while rights and HOLD unresolved.
    conditions=report['status'].startswith('PREFLIGHT_READY') and a.offline_isolation_confirmed and a.research_synthetic_only and a.research_license_reviewed
    if not conditions or not all((a.person,a.garment,a.output)):
        print(json.dumps({'status':'RESEARCH_RUN_BLOCKED','preflight':report['checks'],**HOLD}));return 2
    if a.output.suffix.lower()!='.png' or a.output.exists() or not a.output.parent.is_dir():
        print(json.dumps({'status':'OUTPUT_PATH_BLOCKED',**HOLD}));return 2
    try:
        print(json.dumps(infer(a.weights,a.hf_home,a.person,a.garment,a.output,a.category,a.photo_type,a.seed),ensure_ascii=False));return 0
    except Exception:
        # Do not log local photo paths, model internals or image content.
        print(json.dumps({'status':'LOCAL_RESEARCH_INFERENCE_FAILED','detail':'Check GPU, pinned dependencies and offline cache locally.',**HOLD}));return 3

if __name__=='__main__':raise SystemExit(main())
