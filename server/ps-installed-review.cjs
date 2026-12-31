'use strict';

// On a small luminance plane look for a grid of repeated star strips.
// A single HUD, title text or a row of lives is not a review grid.
function ratingGrid(gray, w=576, h=324) {
  if (gray.length !== w*h) throw Error('incomplete preview');
  const marks=[], queue=new Int32Array(w*h);
  for (const dark of [true,false]) {
    marks.length=0;
    const mask=Uint8Array.from(gray,v=>Number(dark ? v<144 : v>184));
    for(let i=0;i<mask.length;i++){
      if(!mask[i]) continue;
      let x0=w,x1=0,y0=h,y1=0,end=1;
      mask[i]=0;
      queue[0]=i;
      for(let j=0;j<end;j++){
        const p=queue[j],x=p%w,y=(p-x)/w;
        x0=Math.min(x0,x);x1=Math.max(x1,x);
        y0=Math.min(y0,y);y1=Math.max(y1,y);
        for(const n of [p-w,p+w,x?p-1:-1,x+1<w?p+1:-1]){
          if(mask[n]) { mask[n]=0;queue[end++]=n; }
        }
      }
      const width=x1-x0+1,height=y1-y0+1,fill=end/(width*height);
      if(width<7||width>28||height<7||width<height*.8||width>height*1.35||fill<.28||fill>.69)continue;
      const lines=new Uint8Array(height);
      for(let j=0;j<end;j++) lines[Math.floor(queue[j]/w)-y0]++;
      const band=(start,stop)=>Math.max(...lines.subarray(Math.floor(start*height),Math.ceil(stop*height)));
      if(band(0,.17)>.58*width||band(.22,.51)<.8*width||band(.68,.86)>.83*width) continue;
      marks.push({x:x0,y:y0,width,height});
    }
    const strips=[];
    for(const m of marks){
      const line=marks.filter(n=>n.x>=m.x && n.x<m.x+m.width*5 &&
        Math.abs(m.y-n.y)<=1 && Math.abs(m.width-n.width)<=2 && Math.abs(m.height-n.height)<=2)
        .sort((a,b)=>a.x-b.x);
      if(line.length<4)continue;
      const step=line[1].x-m.x;
      if(step<m.width||step>m.width*1.6||line.slice(2,4).some((n,i)=>Math.abs(n.x-m.x-step*(i+2))>2))continue;
      if(!strips.some(s=>Math.abs(s.y-m.y)<3&&Math.abs(s.x-m.x)<step*4))strips.push(m);
    }
    for(const s of strips){
      const peers=strips.filter(t=>Math.abs(s.width-t.width)<=2);
      if(peers.length>=3 && peers.some(t=>Math.abs(s.y-t.y)>s.height*2) &&
          peers.some(t=>Math.abs(s.x-t.x)>s.width*4))return true;
    }
  }
  return false;
}
module.exports={ratingGrid};
