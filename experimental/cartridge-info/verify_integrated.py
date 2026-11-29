#!/usr/bin/env python3
"""Rebuild twice and verify both GAS head inputs fail closed on modification."""
import hashlib,json,pathlib,subprocess,sys,tempfile
EXPECTED={'Game.html':'e4955f168bff9484e72a748c1dd34ce58b63c237e334a08088dd532a6ca1f910',
          'Code.gs':'b8a2f96095752cced2eb14a52d7e74f6a7bb2dd3a0565aaf1a445c76c25824b6',
          'QuestionTypeSummary.gs':'d5479fac2560b3898bf20a78d26a5c808cc22a6faf98ca116af7ea0031319160'}

def audit(candidate):
    for name,expected in EXPECTED.items():
        if hashlib.sha256((candidate/name).read_bytes()).hexdigest()!=expected:raise ValueError('CANDIDATE_SHA_MISMATCH '+name)

if len(sys.argv)!=3:raise SystemExit('usage: verify_integrated.py BASE_GAME BASE_CODE')
base=pathlib.Path(sys.argv[1]);code=pathlib.Path(sys.argv[2]);builder=pathlib.Path(__file__).with_name('build_integrated.py')
with tempfile.TemporaryDirectory() as td:
    d=pathlib.Path(td);outputs=[]
    for n in ('first','second'):
        p=subprocess.run([sys.executable,str(builder),str(base),str(code),str(d/n)],capture_output=True,text=True,check=True)
        outputs.append(json.loads(p.stdout))
    assert outputs[0]==outputs[1], 'NONDETERMINISTIC_BUILD'
    audit(d/'first');audit(d/'second')
    bad_game=d/'first'/'Game.html';bad_game.write_bytes(bad_game.read_bytes()+b' ')
    try:audit(d/'first')
    except ValueError:pass
    else:raise AssertionError('TAMPERED_CANDIDATE_ACCEPTED')
    altered_game=d/'altered-game';altered_game.write_bytes(base.read_bytes()+b' ')
    altered_code=d/'altered-code';altered_code.write_bytes(code.read_bytes()+b' ')
    for i,g,c in [(1,altered_game,code),(2,base,altered_code)]:
        p=subprocess.run([sys.executable,str(builder),str(g),str(c),str(d/('bad'+str(i)))],capture_output=True,text=True)
        assert p.returncode!=0,'TAMPERED_BASE_ACCEPTED'
    print(json.dumps({'status':'PASS','files':outputs[0],'tamperedInputsRejected':True,'tamperedCandidateRejected':True},indent=2))
