#!/usr/bin/env python3
"""Render English publisher cards from exact LIST metadata, without changing selection keys."""
import hashlib,pathlib,sys
BASE='e4955f168bff9484e72a748c1dd34ce58b63c237e334a08088dd532a6ca1f910'
def once(s,old,new):
    if s.count(old)!=1:raise ValueError('anchor mismatch: '+old[:70])
    return s.replace(old,new,1)
def build(data):
    if hashlib.sha256(data).hexdigest()!=BASE:raise ValueError('OPERATING_GAME_CHANGED')
    s=data.decode('utf8')
    old="window.HOJA15_CARTRIDGE_INFO=Object.freeze({open:openCartridgeInfo,reset:resetCartridgeInfo,idForName:name=>infoByName.get(name)?.cartridgeId||''});"
    new="""function publisherParts(names,fallback){
 const metas=names.map(name=>infoByName.get(name)?.metadata);
 if(!metas.length||metas.some(m=>!m||m.subject!=='english'||typeof m.publisher!=='string'||!m.publisher.trim()))return {name:fallback,author:''};
 const name=metas[0].publisher.trim(),author=typeof metas[0].author==='string'?metas[0].author.trim():'';
 if(metas.some(m=>m.publisher.trim()!==name||(typeof m.author==='string'?m.author.trim():'')!==author))return {name:fallback,author:''};
 return {name,author};
}
window.HOJA15_CARTRIDGE_INFO=Object.freeze({open:openCartridgeInfo,reset:resetCartridgeInfo,idForName:name=>infoByName.get(name)?.cartridgeId||'',publisherParts});"""
    s=once(s,old,new)
    s=once(s,"  btn.setAttribute('aria-label',label+' '+sub);btn.title=label;", "  btn.setAttribute('aria-label',label+' '+sub);btn.title=label;\n  if(opts.publisherCard)btn.classList.add('isPublisher');")
    s=once(s,"  const strong=document.createElement('strong');strong.textContent=label;", "  const strong=document.createElement('strong');strong.textContent=opts.publisherCard?.name||label;")
    s=once(s,"  face.appendChild(strong);\n  if(!opts.grade&&sub){", "  face.appendChild(strong);\n  if(opts.publisherCard?.author){const author=document.createElement('span');author.className='hcPublisherAuthor';author.textContent='('+opts.publisherCard.author+')';face.appendChild(author);}\n  if(!opts.grade&&sub){")
    s=once(s,"    const n=rows().filter(x=>x.grade===grade&&x.publisher===p).length;\n    rail.appendChild(item(p,n+'개 카트리지','영어',()=>{publisher=p;chosen=[];multiSelect=false;changeStage('cartridge')}));", "    const matches=rows().filter(x=>x.grade===grade&&x.publisher===p),n=matches.length;\n    const publisherCard=window.HOJA15_CARTRIDGE_INFO?.publisherParts(matches.map(x=>x.sheetName),p)||{name:p,author:''};\n    rail.appendChild(item(p,n+'개 카트리지','영어',()=>{publisher=p;chosen=[];multiSelect=false;changeStage('cartridge')},false,{publisherCard}));")
    s=once(s,"  requestAnimationFrame(fitUnitNames);\n }\n window.addEventListener('resize',()=>{if(!root().hidden)requestAnimationFrame(fitUnitNames);},{passive:true});", "  requestAnimationFrame(()=>{fitUnitNames();fitPublisherCards()});\n }\n function fitPublisherCards(){\n  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)return;\n  root().querySelectorAll('.hcPak.isPublisher').forEach(card=>{\n   const face=card.querySelector('.hcFace'),title=face?.querySelector('strong'),author=face?.querySelector('.hcPublisherAuthor');if(!face||!title)return;\n   title.style.removeProperty('font-size');if(author)author.style.removeProperty('font-size');\n   const css=getComputedStyle(title),base=parseFloat(css.fontSize),width=Math.max(1,face.clientWidth-16);\n   ctx.font=css.fontWeight+' '+base+'px '+css.fontFamily;const a=ctx.measureText(title.textContent).width;\n   ctx.font=css.fontWeight+' '+(base*.8)+'px '+css.fontFamily;const b=author?ctx.measureText(author.textContent).width:0;\n   const size=base*Math.min(1,width/Math.max(1,a,b));title.style.setProperty('font-size',size+'px','important');if(author)author.style.setProperty('font-size',(size*.8)+'px','important');\n  });\n }\n window.addEventListener('resize',()=>{if(!root().hidden)requestAnimationFrame(()=>{fitUnitNames();fitPublisherCards()});},{passive:true});")
    s=once(s," if(document.fonts?.ready)document.fonts.ready.then(()=>{if(!root().hidden)fitUnitNames();});",
      " if(document.fonts?.ready)document.fonts.ready.then(()=>{if(!root().hidden){fitUnitNames();fitPublisherCards()}});")
    css="""<style id="hojaPublisherCardLayout">
#hojaCatalog .hcPak.isPublisher .hcFace{display:grid;grid-template-rows:43px 27px 23px 19px;gap:2px;align-content:center;justify-items:center;padding:4px 6px}
#hojaCatalog .hcPak.isPublisher .hcEmblem{grid-row:1;align-self:center;width:43px;height:43px;box-sizing:border-box}
#hojaCatalog .hcPak.isPublisher .hcFace strong:not(.hcUnitName){grid-row:2;align-self:center;font-size:clamp(14px,1.55vw,20px)!important;line-height:1.15;white-space:nowrap;overflow-wrap:normal;max-width:100%}
#hojaCatalog .hcPublisherAuthor{grid-row:3;align-self:center;font-size:clamp(11.2px,1.24vw,16px);font-weight:900;line-height:1.15;white-space:nowrap;color:#fff2cc;max-width:100%}
#hojaCatalog .hcPak.isPublisher small{grid-row:4;align-self:center;white-space:nowrap;font-size:clamp(9px,1.15vw,12px)!important}
@media(max-width:680px){#hojaCatalog .hcPak.isPublisher .hcFace{grid-template-rows:34px 22px 19px 15px;gap:2px}#hojaCatalog .hcPak.isPublisher .hcEmblem{width:34px;height:34px}}
</style>\n"""
    i=s.find('</head>')
    if i<0 or s.find('<body')<i:raise ValueError('HEAD_ANCHOR')
    s=s[:i]+css+s[i:]
    return s.encode()
if __name__=='__main__':
    if len(sys.argv)!=3:raise SystemExit('usage: build_candidate.py BASE_Game.html OUTPUT_Game.html')
    out=build(pathlib.Path(sys.argv[1]).read_bytes());pathlib.Path(sys.argv[2]).write_bytes(out)
    print(hashlib.sha256(out).hexdigest())
