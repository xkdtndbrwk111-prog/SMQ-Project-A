#!/usr/bin/env python3
"""Verify exact base, deterministic output, anchor counts and visual-only inner diff."""
import hashlib
import json
import pathlib
import subprocess
import sys
import build_candidate as b

if len(sys.argv) != 3:
    raise SystemExit('usage: verify_candidate.py BASE_Game.html EXTRACTED_ARCADE.html')
base=pathlib.Path(sys.argv[1]).read_bytes()
inner=pathlib.Path(sys.argv[2]).read_text()
a=b.build(base)
assert a == b.build(base)
try:
    b.build(base+b' ')
except ValueError:
    pass
else:
    raise AssertionError('modified base was accepted')
program=r'''let data='';process.stdin.on('data',d=>data+=d);process.stdin.on('end',()=>{
 const {source,inject}=JSON.parse(data);
 const substituteOnce=(s,a,b)=>{if(s.split(a).length!==2)throw Error('ambiguous');return s.replace(a,b)};
 const patched=new Function('s','substituteOnce',inject+'\nreturn s;')(source,substituteOnce);
 process.stdout.write(JSON.stringify({patched}));
});'''
r=subprocess.run(['node','-e',program],input=json.dumps({'source':inner,'inject':b.injection()}),text=True,capture_output=True,check=True)
patched=json.loads(r.stdout)['patched']
for old,_ in b.VISUAL_EXPRESSIONS:
    patched=patched.replace(old.replace('e.step','e.hojaVisualStep'),old)
patched=patched.replace('      e.hojaVisualStep=(Number.isFinite(e.hojaVisualStep)?e.hojaVisualStep:e.step-1)+hojaArcadeClockDelta(delta,this.game.loop,document.visibilityState)*0.06;\n','')
patched=patched.replace('e.step=0;e.hojaVisualStep=0;e.dashStart=0;', 'e.step=0;e.dashStart=0;')
assert patched == inner, 'Nonvisual inner source changed'
print('PASS: deterministic candidate, tampered base rejected, actual inner anchors, exact reverse diff')
print('candidate SHA256',hashlib.sha256(a).hexdigest())
