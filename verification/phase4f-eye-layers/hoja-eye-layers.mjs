// HOJA 2.0 pure-eye-layer candidate. No DOM, GPU allocations, or runtime mutation.
export function splitHojaEyeFrame(frame, patterns) {
  const rows = frame.gridRows || String(frame.ascii || '').split('\n');
  if(rows.length !== 64 || rows.some(row=>row.length!==64)) throw Error('64x64 frame required');
  const pixels = [];
  for(let y=0;y<45;y++) for(let x=8;x<32;x++)
    if('EOK'.includes(rows[y][x])) pixels.push([x,y,rows[y][x]]);
  const body = rows.map(row=>Array.from(row));
  for(const [x,y] of pixels) body[y][x]='.';
  const anchor = pixels.length ? [Math.min(...pixels.map(p=>p[0])),Math.min(...pixels.map(p=>p[1]))] : null;
  const expressions = Object.fromEntries(Object.entries(patterns).map(([name,pattern])=>[name,anchor?pattern.map(([x,y,key])=>[anchor[0]+x,anchor[1]+y,key]).filter(([x,y])=>x>=0&&x<64&&y>=0&&y<64):[]]));
  if(Object.values(expressions).flat().some(([, ,key])=>!['E','O','K','R'].includes(key))) throw Error('Eye layer contains non-eye color');
  return {bodyRows:body.map(r=>r.join('')),anchor,defaultEyes:pixels,expressions};
}
export function eyePixels(layer,expression,flipX=false,flipY=false){
  const list=expression?layer.expressions[expression]:layer.defaultEyes;
  if(!list) throw Error('Unknown expression: '+expression);
  return list.map(([x,y,k])=>[flipX?63-x:x,flipY?63-y:y,k]);
}
export function composeSymbols(layer,expression,flipX=false,flipY=false){
  const body=(flipY?[...layer.bodyRows].reverse():layer.bodyRows).map(row=>Array.from(flipX?[...row].reverse().join(''):row));
  for(const [x,y,k] of eyePixels(layer,expression,flipX,flipY)) body[y][x]=k;
  return body.map(r=>r.join(''));
}
export function paletteAndLamp(rgb, shade, band, theme, lightStep){
  if(!rgb)return null;
  const shaded=band?shade(rgb[0],rgb[1],rgb[2],band,'foreground',theme):rgb;
  const t=Math.max(0,Math.min(255,lightStep))/255;
  return shaded.map((v,i)=>Math.round(v+(rgb[i]-v)*t));
}
