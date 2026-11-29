#!/usr/bin/env python3
"""Build an isolated animation candidate from the independently retrieved GAS head.

The 60-Hz reference is provisional pending confirmation of the historical version.
This script never pushes or deploys a GAS project.
"""
import hashlib
import json
import pathlib
import sys

BASE_SHA256 = 'e0fa5382da58ea5ef8fb86e2a5544109549f39a381bf2a4f8df2db0516eebfb1'

# Replace only sprite presentation expressions; e.step continues to drive AI and motion.
VISUAL_EXPRESSIONS = [
    ('Math.floor(e.step/18)%2', 2), ('Math.floor(e.step/5)%3', 1),
    ('Math.floor(e.step/13)%2', 1), ('Math.floor(e.step/6)%2', 1),
    ('Math.floor(e.step/10)%4', 1), ('Math.floor(e.step/3)%4', 1),
    ('Math.floor(e.step/9)%4', 1), ('Math.floor(e.step/14)%2', 1),
    ('Math.floor(e.step/4)%2', 1), ('Math.floor(e.step/8)%4', 1),
    ('Math.floor(e.step/16)%2', 2),
    ('Math.floor(e.step/(Math.abs(vx)>120?4:7))%3', 1),
    ('Math.floor(e.step/10)%2', 1), ('Math.floor(e.step/2)%2', 1),
]

def js_string(value):
    return json.dumps(value, ensure_ascii=True)

def injection():
    lines = [' // Isolated candidate: animation clock only; AI and physics keep e.step.']
    def once(old, new):
        lines.append(' s=substituteOnce(s,%s,%s);' % (js_string(old), js_string(new)))
    once('      const b=e.bodyObj.body;e.step++;',
         '      const b=e.bodyObj.body;e.step++;\n'
         '      e.hojaVisualStep=(Number.isFinite(e.hojaVisualStep)?e.hojaVisualStep:e.step-1)+hojaArcadeClockDelta(delta,this.game.loop,document.visibilityState)*0.06;')
    once('    e.timer=700;e.shellTimer=0;e.step=0;e.dashStart=0;e.riseTarget=0;',
         '    e.timer=700;e.shellTimer=0;e.step=0;e.hojaVisualStep=0;e.dashStart=0;e.riseTarget=0;')
    for old, count in VISUAL_EXPRESSIONS:
        new = old.replace('e.step', 'e.hojaVisualStep')
        # Multiple identical expressions must all be present, and only these counts.
        lines.append(' if(s.split(%s).length-1!==%d)throw Error(%s);' %
                     (js_string(old), count, js_string('ARCADE_VISUAL_ANCHOR_COUNT:' + old)))
        lines.append(' s=s.split(%s).join(%s);' % (js_string(old), js_string(new)))
    return '\n'.join(lines) + '\n'

def build(data):
    if hashlib.sha256(data).hexdigest() != BASE_SHA256:
        raise ValueError('Unexpected GAS head; independently audit and pin a new base first')
    source = data.decode('utf-8')
    anchor = "function patchApprovedArcadeInnerHTML(html){\n if(typeof html!=="
    if source.count(anchor) != 1:
        raise ValueError('runtime entry is missing or ambiguous')
    pos = source.index(' let s=html;\n', source.index(anchor)) + len(' let s=html;\n')
    return (source[:pos] + injection() + source[pos:]).encode('utf-8')

if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('usage: build_candidate.py INPUT_Game.html OUTPUT_Game.html')
    out = build(pathlib.Path(sys.argv[1]).read_bytes())
    pathlib.Path(sys.argv[2]).write_bytes(out)
    print(hashlib.sha256(out).hexdigest())
