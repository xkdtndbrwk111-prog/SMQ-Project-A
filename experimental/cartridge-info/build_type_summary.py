#!/usr/bin/env python3
"""Create compact, hash-keyed counts from locally verified package bytes; never deploys."""
import hashlib,json,pathlib,re,sys
if len(sys.argv)!=4:raise SystemExit('usage: build_type_summary.py catalog.json package-root output.gs')
catalog=json.loads(pathlib.Path(sys.argv[1]).read_bytes());root=pathlib.Path(sys.argv[2]);out={}
for entry in catalog['entries']:
    package_id=entry['cartridgeId'];rel=entry['contentPath']
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{2,63}',package_id) or rel!='game-runtime/approved-packages/v1/'+package_id+'.json':raise ValueError('bad path')
    data=(root/rel).read_bytes();sha=hashlib.sha256(data).hexdigest()
    if sha!=entry['packageSha256']:raise ValueError('package SHA mismatch '+package_id)
    pkg=json.loads(data)
    if pkg.get('cartridgeId')!=package_id or len(pkg['questions'])!=entry['questionCount']:raise ValueError('package identity/count mismatch')
    counts={k:0 for k in ('MULTIPLE','SUBJECTIVE','OX')}
    for q in pkg['questions']:
        t=q.get('type')
        if t not in counts:raise ValueError('unsupported type '+str(t))
        counts[t]+=1
    families={}
    for q in pkg['questions']:
        family=q.get('familyId')
        if not isinstance(family,str) or not family.strip():raise ValueError('missing familyId '+package_id)
        family=family.strip()
        families[family]=families.get(family,0)+1
    out[package_id]={'sha256':sha,'questionCount':entry['questionCount'],'counts':counts,
        'familySummary':{'totalFamilies':len(families),'playableFamilies':len({q['familyId'].strip() for q in pkg['questions'] if q['type'] in ('MULTIPLE','OX')}),'linkedFamilies':sum(n>1 for n in families.values()),
                         'linkedQuestions':sum(n for n in families.values() if n>1)}}
blob=json.dumps(out,ensure_ascii=False,separators=(',',':'),sort_keys=True)
pathlib.Path(sys.argv[3]).write_text('/* Generated from hash-verified packages; metadata only. */\nconst HOJA_QUESTION_TYPE_COUNTS_=Object.freeze('+blob+');\n')
print(json.dumps({'units':len(out),'questions':sum(x['questionCount'] for x in out.values())}))
