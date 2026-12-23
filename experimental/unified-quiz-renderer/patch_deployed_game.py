#!/usr/bin/env python3
"""Patch only the audited old embedded renderer inside an existing GAS Game.html.
No in-place writes; unknown renderer versions fail closed. Does not deploy.
"""
import argparse, hashlib, json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OLD = 'd9e5547d8b41213ff6737d62dcb4119f36031e2794337330e51bfdc8e8bf2715'
NEW = '36190313df7412a32b352c7a866ad7396054f6501c37370ea0a9bff80239e452'
# The 2026-12-23 teacher-provided live file includes presentation-ID input protection.
SUPPORTED = {OLD: NEW,
    'dcbfc8950ab9ad75a1f7e739bfe24d931b6c486b515d685c4b721404abbad1ff': '26a466bd6a5c5349bea657e31deb2d5e2baa5c61b24e7555f8976cc27fdcb513'}
ANCHOR = 'window.HOJA_TRIAL_APPROVED_HTML='
GUARD = '<script id="hoja-ext-input-guard-v1">'
sha = lambda b: hashlib.sha256(b).hexdigest()

def patch(game_bytes):
    game = game_bytes.decode('utf-8')
    if game.count(ANCHOR) != 1:
        raise ValueError('GAME_RENDERER_ANCHOR_NOT_UNIQUE')
    start = game.index(ANCHOR) + len(ANCHOR)
    old, n = json.JSONDecoder().raw_decode(game[start:])
    old_sha = sha(old.encode('utf-8')) if isinstance(old, str) else None
    if old_sha not in SUPPORTED:
        raise ValueError('UNRECOGNIZED_OR_ALREADY_FIXED_RENDERER; inspect actual Game.html first')
    if old.count(GUARD) != 1:
        raise ValueError('INPUT_GUARD_NOT_UNIQUE')
    ext = (HERE / 'HOJA_RENDERER_CHOICE_ORDER.js').read_text(encoding='utf-8')
    block = '<script id="hoja-ext-choice-order-v1">\n' + ext + '</script>\n'
    new = old.replace(GUARD, block + GUARD, 1)
    if sha(new.encode('utf-8')) != SUPPORTED[old_sha]:
        raise ValueError('FIXED_RENDERER_SHA_MISMATCH')
    # Preserve even the JSON literal's original escaping outside the inserted block.
    encode = lambda s: json.dumps(s, ensure_ascii=False)[1:-1].replace('<', r'\u003c')
    old_literal = game[start:start+n]
    marker = encode(GUARD)
    if old_literal.count(marker) != 1:
        raise ValueError('ENCODED_GUARD_NOT_UNIQUE')
    new_literal = old_literal.replace(marker, encode(block) + marker, 1)
    if json.loads(new_literal) != new:
        raise ValueError('PATCH_ROUNDTRIP_MISMATCH')
    result = (game[:start] + new_literal + game[start+n:]).encode('utf-8')
    if result.replace(encode(block).encode('utf-8'), b'', 1) != game_bytes:
        raise ValueError('OUTSIDE_INSERTION_CHANGED')
    return result

if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('source', type=Path)
    ap.add_argument('output', type=Path)
    args = ap.parse_args()
    original = args.source.read_bytes()
    fixed = patch(original)
    with args.output.open('xb') as f:
        f.write(fixed)
    print(json.dumps({'sourceSha256': sha(original), 'fixedSha256': sha(fixed),
                      'originalBytes': len(original), 'fixedBytes': len(fixed),
                      'onlyInsertion': True, 'deployed': False}))
