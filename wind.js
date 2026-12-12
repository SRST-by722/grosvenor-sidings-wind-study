import * as T from 'three';

// Equal intervals in relative speed. The centre stop is the upstream reference.
export const palette=['#34366e','#275b9e','#2586b1','#41b0ae','#a6d9ae','#efd57a','#ec9b4c','#d6643c','#a62c40'];
export const changes=['#155499','#4286be','#90bddd','#ccdfed','#ffffff','#f8d5bd','#ec9372','#c6513d','#8f1b22'];
export function bearing(degrees){return ['N','NE','E','SE','S','SW','W','NW'][Math.round(degrees/45)%8]}
function rgb(v,palette){
  const u=Math.min(1,v/2)*(palette.length-1),i=Math.min(palette.length-2,Math.floor(u)),f=u-i;
  return [1,3,5].map(k=>Math.round(parseInt(palette[i].slice(k,k+2),16)*(1-f)+parseInt(palette[i+1].slice(k,k+2),16)*f));
}
const table=Array.from({length:2049},(_,i)=>rgb(i/1024,palette));
const deltaTable=Array.from({length:2049},(_,i)=>rgb(i/1024,changes));

export async function makeLayers(scene,buffer,profile){
  const {world,design}=scene;
  const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
  if(sum!==design.digest||buffer.byteLength!==design.bytes)throw Error('The wind data do not match this model.');
  const bytes=new Uint8Array(buffer);
  const maps=new Map();
  for(const wind of design.winds){
    for(const [id,item] of Object.entries(wind.cases)){
      for(const [plane,offset] of Object.entries(item.offsets)){
        const section=plane==='section',dims=section?wind.section:wind.horizontal;
        const {width:w,height:h}=dims;
        const image=new ImageData(w,h);
        const speed=new Float32Array(w*h);speed.fill(-1);
        for(let j=0;j<h;j++){
          const ref=section?wind.reference.section_rows[j]:wind.reference[plane];
          for(let i=0;i<w;i++){
            const k=j*w+i,t=offset+3*k;
            if(bytes[t+2]===255){
              if(section)image.data.set([30,43,50,255],4*k);
              continue;
            }
            const v=Math.hypot(bytes[t]-128,bytes[t+1]-128)*wind.scale/(127*ref);
            speed[k]=v;
            const col=table[Math.min(2048,Math.round(v*1024))];
            image.data.set(col,4*k);image.data[4*k+3]=255;
          }
        }
        const bitmap=document.createElement('canvas');
        bitmap.width=w;bitmap.height=h;
        bitmap.getContext('2d').putImageData(image,0,0);
        maps.set(offset,{bitmap,speed,dims,offset});
      }
    }
  }

  const change=document.createElement('canvas');
  function compare(field,base){
    const {width:w,height:h}=field.dims;
    change.width=w;change.height=h;
    const delta=new ImageData(w,h);
    for(let i=0;i<w*h;i++){
      const a=field.speed[i],b=base.speed[i];
      if(a<0||b<0)delta.data.set([48,64,74,255],4*i);
      else{
        const tint=deltaTable[Math.max(0,Math.min(2048,Math.round(1024+(a-b)*2048)))];
        delta.data.set(tint,4*i);delta.data[4*i+3]=255;
      }
    }
    change.getContext('2d').putImageData(delta,0,0);
    field.change=change;field.against=base.speed;
  }
  function vectors(ctx,field,dx,dy,width,height,stride,len) {
    if(field.isDelta)return;
    const {offset,dims:{width:w,height:h}}=field;
    ctx.save();
    ctx.beginPath();
    for(let j=2;j<h;j+=stride)for(let i=2;i<w;i+=stride){
      const t=offset+3*(j*w+i);
      if(bytes[t+2]!==0)continue;
      const a=bytes[t]-128,b=128-bytes[t+1],l=Math.hypot(a,b);
      if(l<2)continue;
      const x=dx+(i+.5)/w*width,y=dy+(j+.5)/h*height;
      const p=len*a/l,q=len*b/l;
      ctx.moveTo(x-p*.5,y-q*.5);ctx.lineTo(x+p*.5,y+q*.5);
      ctx.lineTo(x+.21*p+.2*q,y+.21*q-.2*p);
      ctx.moveTo(x+.5*p,y+.5*q);ctx.lineTo(x+.21*p-.2*q,y+.21*q+.2*p);
    }
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.lineWidth=Math.max(1.7,.155*len);ctx.strokeStyle='#0f354453';ctx.stroke();
    ctx.lineWidth=Math.max(1,.078*len);ctx.strokeStyle='#ffffffed';ctx.stroke();
    ctx.restore();
  }
  const surface=document.createElement('canvas');
  surface.width=surface.height=1536;
  const ctx=surface.getContext('2d'), texture=new T.CanvasTexture(surface);
  texture.colorSpace=T.SRGBColorSpace;
  const [e0,n0,e1,n1]=design.winds[0].horizontal.edge_enu_m;
  const layer=new T.Mesh(new T.PlaneGeometry(e1-e0,n1-n0),new T.MeshBasicMaterial({
    map:texture,opacity:.84,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    fog:false,toneMapped:false
  }));
  layer.rotation.x=-Math.PI/2;
  layer.position.set((e0+e1)/2,2,-(n0+n1)/2);world.add(layer);
  let current;
  function crossSection(){
    if(!current||profile.hidden)return;
    const {field,wind,config}=current;
    const w=profile.clientWidth,h=profile.clientHeight,dpr=Math.min(2,devicePixelRatio);
    profile.width=w*dpr;profile.height=h*dpr;
    const c=profile.getContext('2d');
    const small=w<650;
    c.scale(dpr,dpr);c.fillStyle='#eff2f0';c.fillRect(0,0,w,h);
    const dw=Math.min(w-(small?64:110),(h-228)*640/252);
    if(dw<30)return;
    const dh=dw*252/640,x=(w-dw)/2+12,y=(h-dh)/2;
    const left=bearing(wind.wind_from_deg), right=bearing(wind.wind_from_deg+180);
    c.fillStyle='#193943';c.font='600 '+(small?15:21)+'px -apple-system, sans-serif';
    c.fillText('Tower section  ·  '+left+' to '+right,x-10,y-40);
    c.font='12px -apple-system, sans-serif';c.fillStyle='#516b71';
    c.fillText('Height above ground (m)',x-10,y-16);
    c.drawImage(field.isDelta?field.change:field.bitmap,x,y,dw,dh);
    // Keep the section through solid cells sharp at any pixel ratio.
    c.fillStyle='#253744';
    const rows=field.dims.height,cols=field.dims.width;
    for(let k=0;k<field.speed.length;k++){
      if(field.speed[k]<0||(field.isDelta&&field.against[k]<0)){
        const xx=x+dw*(k%cols)/cols,yy=y+dh*Math.floor(k/cols)/rows;
        c.fillRect(Math.round(xx),Math.round(yy),Math.round(xx+dw/cols)-Math.round(xx),Math.round(yy+dh/rows)-Math.round(yy));
      }
    }
    vectors(c,field,x,y,dw,dh,small?10:7,small?8:13);
    c.textAlign='right';
    for(let z=0;z<=250;z+=small?100:50){
      const t=y+dh-z*dh/252;
      c.fillStyle='#536d71';c.fillText(z,x-7,t+4);
      c.fillStyle='#ffffff42';c.fillRect(x,t,dw,1);
    }
    c.textAlign='center';c.fillStyle='#50656b';
    for(const s of [-300,-150,0,150,300]){
      c.fillText(s,x+dw*(.5+s/640),y+dh+17);
    }
    c.fillText('Distance from the tower (m)',x+dw/2,y+dh+37);
    const roofY=y+dh-config.roof_m*dh/252,mid=x+dw/2;
    c.fillStyle='#193943';c.fillRect(mid-.7,roofY-24,1.4,23);
    c.fillStyle='#ffffff';c.beginPath();c.roundRect(mid-35,roofY-42,70,22,6);c.fill();
    c.fillStyle='#193943';c.font='600 13px -apple-system, sans-serif';
    c.fillText(config.roof_m+' m',mid,roofY-27);
  }
  new ResizeObserver(crossSection).observe(profile);
  function show(wind,config,plane,isDelta,against){
    const offset=wind.cases[config.id].offsets[plane],field=maps.get(offset);
    profile.hidden=plane!=='section';
    layer.visible=plane==='near'||plane==='upper';
    if(!field){current=null;profile.removeAttribute('data-plane');return}
    field.isDelta=isDelta;
    if(isDelta)compare(field,maps.get(wind.cases[against].offsets[plane]));
    current={wind,config,field};
    profile.dataset.plane=String(offset);
    if(!profile.hidden){crossSection();return}
    ctx.clearRect(0,0,1536,1536);
    ctx.drawImage(isDelta?field.change:field.bitmap,0,0,1536,1536);
    layer.material.opacity=isDelta?.93:.84;
    vectors(ctx,field,0,0,1536,1536,5,23);
    layer.position.y=wind.horizontal.z_m[plane==='near'?0:1];
    texture.needsUpdate=true;
  }
  return {show};
}
