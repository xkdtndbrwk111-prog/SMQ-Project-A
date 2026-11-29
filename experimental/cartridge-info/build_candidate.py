#!/usr/bin/env python3
"""Build an isolated candidate from the exact current GAS head; no push/deploy."""
import hashlib
import pathlib
import sys

ROOT=pathlib.Path(__file__).resolve().parents[2]
BASE_SHA='e0fa5382da58ea5ef8fb86e2a5544109549f39a381bf2a4f8df2db0516eebfb1'
ANIMATION_SHA='333381776c832d26242a28ed757ff2a820b1fe9848a3d319a89fa71c41f38079'
MARK='<script id="hoja15-approved-cartridge-display-v1">'

def once(s,old,new):
    if s.count(old)!=1: raise ValueError('anchor mismatch: '+old[:80])
    return s.replace(old,new,1)

def build(data):
    if hashlib.sha256(data).hexdigest() not in (BASE_SHA,ANIMATION_SHA): raise ValueError('GAS head changed; review before rebasing')
    s=data.decode('utf-8')
    s=once(s,"window.HOJA_V051_FIT_INFO=()=>{",
      "window.HOJA_V051_FIT_INFO=()=>{\n if(document.getElementById('hcUnitInfoName')?.classList.contains('hoja15Details'))return;")
    s=once(s," function openInfo(name){\n  document.getElementById('hcUnitInfoName').textContent=String(name);",
      " function openInfo(name,sheetName,opener){\n  window.HOJA15_CARTRIDGE_INFO?.reset();\n  document.getElementById('hcUnitInfoName').textContent=String(name);\n  if(sheetName)window.HOJA15_CARTRIDGE_INFO?.open(name,sheetName,opener);")
    s=once(s,"    const wrap=document.createElement('div');wrap.className='hcPakWrap';",
      "    const wrap=document.createElement('div');wrap.className='hcPakWrap';wrap.dataset.cartridgeId=window.HOJA15_CARTRIDGE_INFO?.idForName(it.sheetName)||'';")
    s=once(s,"    if(it.label.length>17){\n     const full=document.createElement('button');full.type='button';full.className='hcInfoBtn';",
      "    {\n     const full=document.createElement('button');full.type='button';full.className='hcInfoBtn';")
    s=once(s,"     full.textContent='ⓘ';full.title='단원명 전체 보기';\n     full.setAttribute('aria-label',it.label+' · 단원명 전체 보기');\n     full.onclick=e=>{e.stopPropagation();openInfo(it.label)};",
      "     full.textContent='ⓘ';full.title='카트리지 정보';\n     full.setAttribute('aria-label',it.label+' · 카트리지 정보');\n     full.onclick=e=>{e.stopPropagation();openInfo(it.label,it.sheetName,full)};")
    if s.count(MARK)!=1:raise ValueError('display block missing or ambiguous')
    start=s.index(MARK);end=s.index('</script>',start)+len('</script>')
    display=(ROOT/'experimental/usage-v4-unified/gas/ApprovedCartridgeDisplayClient.html').read_text().strip()
    if not display.startswith(MARK) or not display.endswith('</script>'):raise ValueError('bad display block')
    return (s[:start]+display+s[end:]).encode()

if __name__=='__main__':
    if len(sys.argv)!=3:raise SystemExit('usage: build_candidate.py BASE_Game.html OUTPUT_Game.html')
    out=build(pathlib.Path(sys.argv[1]).read_bytes());pathlib.Path(sys.argv[2]).write_bytes(out)
    print(hashlib.sha256(out).hexdigest())
