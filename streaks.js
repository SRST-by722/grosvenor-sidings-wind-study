import * as T from 'three';
import {grid,sheetPaths,streamPaths,sweep,STEP,RATE} from './advection.js';

// Each span of a curved path is a tapered screen-width quad. Interpolate
// the centre in world space so solid geometry can occlude it at any zoom.
function ribbons(scene,table){
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,0,1,0,1,-1,0,1,1,0],3));
  geometry.setIndex([0,1,2,2,1,3]);
  const capacity=32768,arr=new Float32Array(capacity*12);
  const stream=new T.InstancedInterleavedBuffer(arr,12);
  stream.setUsage(T.DynamicDrawUsage);
  for(const [k,name] of ['startPos','endPos','extent','ink'].entries()){
    geometry.setAttribute(name,new T.InterleavedBufferAttribute(stream,3,k*3));
  }
  const uniforms={viewport:{value:new T.Vector2()},sizePx:{value:1.8},volume:{value:0}};
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:true,side:T.DoubleSide,forceSinglePass:true,
    uniforms,toneMapped:false,
    vertexShader:`
      attribute vec3 startPos, endPos, extent, ink;
      uniform vec2 viewport;
      uniform float sizePx;
      varying vec4 tint;
      varying float side;
      void main(){
        vec4 a=projectionMatrix*modelViewMatrix*vec4(startPos,1.);
        vec4 b=projectionMatrix*modelViewMatrix*vec4(endPos,1.);
        if(min(a.w,b.w)<=0.001){gl_Position=vec4(-3.,0.,0.,1.);return;}
        vec2 delta=(b.xy/b.w-a.xy/a.w)*viewport;
        vec2 d=delta/max(.0001,length(delta));
        float f=mix(extent.x,extent.y,position.x);
        float width=sizePx*(.25+.75*f);
        vec4 p=mix(a,b,position.x);
        p.xy+=2.*p.w/viewport*(vec2(-d.y,d.x)*position.y*width+d*(position.x-.5)*.65);
        gl_Position=p;
        side=position.y;
        tint=vec4(ink,extent.z*(.12+.88*f));
      }`,
    fragmentShader:`
      uniform float volume;
      varying vec4 tint;
      varying float side;
      void main(){
        float v=abs(side), a=1.-smoothstep(.73,1.,v);
        float outline=smoothstep(.48+.13*volume,.73+.11*volume,v);
        vec3 edge=mix(vec3(.055,.125,.15),tint.rgb*.56,volume);
        gl_FragColor=vec4(mix(tint.rgb,edge,outline),a*tint.a);
      }`
  });
  const mesh=new T.Mesh(geometry,mat);
  mesh.name='wind-streaks';mesh.frustumCulled=false;mesh.visible=false;
  mesh.renderOrder=12;geometry.instanceCount=0;scene.world.add(mesh);
  let length=0;
  function write(x,y,z,X,Y,Z,k,a,b,fade){
    if(length>=capacity||fade<=0)return;
    const i=12*length++;
    arr[i]=x;arr[i+1]=y;arr[i+2]=z;arr[i+3]=X;arr[i+4]=Y;arr[i+5]=Z;
    arr[i+6]=a;arr[i+7]=b;arr[i+8]=fade;
    if(k<0)arr[i+9]=arr[i+10]=arr[i+11]=1;
    else{
      const color=table[Math.min(2048,Math.round(1024*k))];
      arr[i+9]=color[0]/255;arr[i+10]=color[1]/255;arr[i+11]=color[2]/255;
    }
  }
  function finish(isVolume){
    const {clientWidth:w,clientHeight:h}=scene.renderer.domElement;
    uniforms.viewport.value.set(w,h);
    uniforms.sizePx.value=(w<620?.84:1)*(isVolume?2.70:3.20);
    uniforms.volume.value=isVolume?1:0;
    geometry.instanceCount=length;mesh.visible=length>0;
    stream.clearUpdateRanges();stream.addUpdateRange(0,length*12);stream.needsUpdate=true;
    length=0;
  }
  return {write,finish,hide(){length=0;mesh.visible=false;geometry.instanceCount=0}};
}

function profilePainter(overlay,rect){
  const c=overlay.getContext('2d');
  const {x,y,dw,dh,dpr,roofY,mid}=rect;
  const small=overlay.clientWidth<650;
  const px=dw/640,py=dh/252;
  // Close one outline per streak so segment boundaries stay invisible.
  const reverseEdge=new Float32Array(96);
  let n=0;
  function stroke(a,b,A,B,start,end,fade,first,last){
    a=x+a*px;b=y+b*py;A=x+A*px;B=y+B*py;
    const dx=A-a,dy=B-b,len=Math.hypot(dx,dy);
    if(first)n=0;
    if(len>.0001&&fade>0){
      const scale=(small?1.16:1.6)*Math.min(1,fade*1.5)/len;
      const nx=-dy*scale,ny=dx*scale,p=.20+.8*start,q=.20+.8*end;
      if(!n){
        c.moveTo(A+nx*q,B+ny*q);
        reverseEdge[n++]=A-nx*q;reverseEdge[n++]=B-ny*q;
      }
      c.lineTo(a+nx*p,b+ny*p);
      reverseEdge[n++]=a-nx*p;reverseEdge[n++]=b-ny*p;
    }
    if(last&&n){
      while(n>0){n-=2;c.lineTo(reverseEdge[n],reverseEdge[n+1])}
      c.closePath();
    }
  }
  return (step,dt)=>{
    c.clearRect(0,0,overlay.width,overlay.height);c.save();c.scale(dpr,dpr);
    c.beginPath();c.rect(x,y,dw,dh);c.rect(mid-36,roofY-43,72,24);
    c.clip('evenodd');
    c.beginPath();step(dt,stroke);
    c.lineJoin='round';c.lineWidth=small?1.15:1.6;
    c.strokeStyle='rgba(19,44,56,.56)';c.stroke();c.fillStyle='rgba(255,255,255,.96)';c.fill();
    c.restore();
  };
}

const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
export function makeStreaks(scene,bytes,table){
  const overlay=document.getElementById('sectionFlow');
  const status=document.getElementById('flowStatus');
  const map=document.getElementById('map');
  const ribbon=ribbons(scene,table);
  const cache=new Map();
  let token=0, request,scheduled,animation,last,rect,drawProfile;
  let source=null,index=null,job=null;
  const narrow=()=>scene.renderer.domElement.clientWidth<620;
  function sizeSection(box){
    rect=box;
    const origin=document.getElementById('profile');
    overlay.width=origin.width;overlay.height=origin.height;
    drawProfile=rect&&profilePainter(overlay,rect);
  }
  function stop(){
    token++;
    if(request)request.abort();
    clearTimeout(scheduled);cancelAnimationFrame(animation);
    ribbon.hide();overlay.hidden=true;
    map.dataset.flow='off';delete map.dataset.volume;
    status.hidden=true;job=null;
  }
  function play(owner,paint){
    let elapsed=0;
    last=performance.now();
    const run=now=>{
      if(owner!==token)return;
      const dt=Math.min(.065,Math.max(0,(now-last)/1000))*RATE/STEP;
      last=now;
      elapsed+=dt;
      if(!document.hidden)paint(dt,elapsed);
      animation=requestAnimationFrame(run);
    };
    run(last);
  }
  async function load(wind,id,owner){
    const key=wind.wind_from_deg+'-'+id;
    const abort=request=new AbortController();
    const fetchOK=async file=>{
      const r=await fetch('wind3d/'+file,{signal:abort.signal});
      if(!r.ok)throw Error('Missing wind field.');
      return r;
    };
    try{
      if(!index){
        const manifest=await (await fetchOK('index.json')).json();
        if(owner!==token)return;
        index=manifest;
      }
      const file=key+'.bin';
      if(!Object.hasOwn(index,file))throw Error('Unknown wind field.');
      let volume=cache.get(key);
      if(!volume){
        const data=await (await fetchOK(file)).arrayBuffer();
        if(owner!==token)return;
        if(data.byteLength!==1024000||await hash(data)!==index[file])throw Error('Wind field mismatch.');
        if(owner!==token)return;
        volume=grid(new Uint8Array(data),80,80,40,wind.scale);
        cache.set(key,volume);
        if(cache.size>4)cache.delete(cache.keys().next().value);
      }
      if(owner!==token)return;
      const paths=streamPaths(volume,wind,narrow());
      if(!paths.length)throw Error('No valid paths.');
      map.dataset.volume=key;map.dataset.flow='ready';status.hidden=true;
      play(owner,(dt,elapsed)=>{
        sweep(paths,elapsed,ribbon.write);ribbon.finish(true);scene.draw();
      });
    }catch(e){
      if(owner!==token||e.name==='AbortError')return;
      status.textContent='3D wind unavailable. Select 3D to retry.';
      status.hidden=false;map.dataset.flow='error';
    }
  }
  function start(view){
    stop();source=view;
    if(!view||!view.enabled)return;
    const {field,wind,plane,config}=view;
    const owner=token,small=narrow();
    job=small;
    if(plane==='volume'){
      status.textContent='Loading 3D wind…';status.hidden=false;map.dataset.flow='loading';
      scheduled=setTimeout(()=>load(wind,config.id,owner),85);
      return;
    }
    const section=plane==='section';
    const g=grid(bytes,field.dims.width,field.dims.height,1,wind.scale,field.offset);
    const count=section?(small?123:370):(small?515:1190);
    const step=sheetPaths(g,count,section?(small?17:12):(small?27:23));
    map.dataset.flow='ready';
    if(section){
      overlay.hidden=false;
      play(owner,dt=>{if(drawProfile)drawProfile(step,dt)});
    }else{
      const [west,,,north]=field.dims.edge_enu_m;
      const height=field.dims.z_m[plane==='near'?0:1]+.025;
      const put=(a,b,A,B,start,end,fade)=>ribbon.write(a+west,height,b-north,A+west,height,B-north,-1,start,end,fade);
      play(owner,dt=>{
        step(dt,put);ribbon.finish(false);scene.draw();
      });
    }
  }
  new ResizeObserver(()=>{
    if(job!==null&&job!==narrow())start(source);
  }).observe(scene.renderer.domElement);
  return {start,sizeSection};
}
