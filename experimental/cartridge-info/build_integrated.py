#!/usr/bin/env python3
"""Build a review-only three-file candidate from an independently retrieved GAS head.

No GAS operations or network requests are performed. Fails closed on source drift.
"""
import hashlib,importlib.util,json,pathlib,sys
ROOT=pathlib.Path(__file__).resolve().parents[2]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
if len(sys.argv)!=4:raise SystemExit('usage: build_integrated.py BASE_Game.html BASE_Code.gs EMPTY_OUTPUT_DIR')
base_game=pathlib.Path(sys.argv[1]).read_bytes();base_code=pathlib.Path(sys.argv[2]).read_bytes();out=pathlib.Path(sys.argv[3])
if hashlib.sha256(base_code).hexdigest()!='d9297e5fd1fa8bfee572fbf795f03ef39d068b94c8267a2696162c7d44bf6965':raise SystemExit('CODE_HEAD_CHANGED')
if out.exists() and any(out.iterdir()):raise SystemExit('OUTPUT_MUST_BE_EMPTY')
out.mkdir(parents=True,exist_ok=True)
a=module('arcade_candidate',ROOT/'experimental/arcade-animation/build_candidate.py')
b=module('information_candidate',ROOT/'experimental/cartridge-info/build_candidate.py')
game=b.build(a.build(base_game));gas=ROOT/'experimental/usage-v4-unified/gas'
files={'Game.html':game,'Code.gs':(gas/'Code.gs').read_bytes(),'QuestionTypeSummary.gs':(gas/'QuestionTypeSummary.gs').read_bytes()}
for name,data in files.items():(out/name).write_bytes(data)
print(json.dumps({name:hashlib.sha256(data).hexdigest() for name,data in files.items()},indent=2))
