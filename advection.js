// Local metres: x follows columns, y follows rows, z increases up through slices.
// For a vertical slice x follows the wind, y increases down the screen.
export const STEP=1.25;   // simulated seconds
export const RATE=32;     // simulated seconds per second of animation
const CELL=4;
const bound=(n,size)=>Math.min(size-1,Math.max(0,n));

export function grid(data, nx, ny, nz, scale, offset=0){
  const stride=nz===1?3:4, row=nx*stride, sheet=row*ny, factor=scale/127;
  const index=(i,j,k)=>offset+i*stride+j*row+k*sheet;
  function open(i,j,k){
    return i>=0&&j>=0&&k>=0&&i<nx&&j<ny&&k<nz&&data[index(i,j,k)+stride-1]===0;
  }
  function sample(x,y,z,out){
    const i=x/CELL,j=y/CELL,k=z/CELL;
    if(!open(Math.floor(i),Math.floor(j),Math.floor(k)))return false;
    const ix=Math.floor(i-.5),iy=Math.floor(j-.5),iz=Math.floor(k-.5);
    const a=i-.5-ix,b=j-.5-iy,c=k-.5-iz;
    let u=0,v=0,w=0,s=0;
    for(let dz=0;dz<(nz>1?2:1);dz++){
      const wz=nz===1?1:dz?c:1-c;
      for(let dy=0;dy<2;dy++){
        const wy=wz*(dy?b:1-b);
        for(let dx=0;dx<2;dx++){
          const t=index(bound(ix+dx,nx),bound(iy+dy,ny),bound(iz+dz,nz));
          if(data[t+stride-1]!==0)continue;
          const weight=wy*(dx?a:1-a);
          s+=weight;u+=weight*(data[t]-128);v+=weight*(128-data[t+1]);
          if(nz>1)w+=weight*(data[t+2]-128);
        }
      }
    }
    if(s<1e-8)return false;
    out[0]=u*factor/s;out[1]=v*factor/s;out[2]=w*factor/s;
    return true;
  }
  // Walk the crossed voxels, including short clips of a blocked corner.
  function free(x,y,z,X,Y,Z){
    let i=Math.floor(x/CELL),j=Math.floor(y/CELL),k=Math.floor(z/CELL);
    const I=Math.floor(X/CELL),J=Math.floor(Y/CELL),K=Math.floor(Z/CELL);
    const dx=X-x,dy=Y-y,dz=Z-z;
    const sx=Math.sign(dx),sy=Math.sign(dy),sz=Math.sign(dz);
    if(!open(i,j,k)||!open(I,J,K))return false;
    while(i!==I||j!==J||k!==K){
      const a=i===I?Infinity:((i+(sx>0?1:0))*CELL-x)/dx;
      const b=j===J?Infinity:((j+(sy>0?1:0))*CELL-y)/dy;
      const c=k===K?Infinity:((k+(sz>0?1:0))*CELL-z)/dz;
      const m=Math.min(a,b,c);
      if(a===m)i+=sx;
      if(b===m)j+=sy;
      if(c===m)k+=sz;
      if(!open(i,j,k))return false;
    }
    return true;
  }
  const v0=new Float64Array(3),vm=new Float64Array(3);
  function advance(p,dt=STEP){
    const x=p[0],y=p[1],z=p[2];
    if(!sample(x,y,z,v0))return false;
    const a=x+v0[0]*dt*.5,b=y+v0[1]*dt*.5,c=z+v0[2]*dt*.5;
    if(!sample(a,b,c,vm))return false;
    const X=x+vm[0]*dt,Y=y+vm[1]*dt,Z=z+vm[2]*dt;
    if(!free(x,y,z,X,Y,Z))return false;
    p[0]=X;p[1]=Y;p[2]=Z;
    return true;
  }
  return {nx,ny,nz,sample,free,advance};
}

function random(seed){
  let v=seed>>>0;
  return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296};
}

// Short, regularly spaced emission intervals on a streamline. Interpolate in
// travel time (not by path length) to preserve the local variation in speed.
export function streamPaths(volume, wind, narrow){
  const rng=random(20261212),paths=[],bands=narrow?13:21;
  const levels=narrow?[3,12,26,45,63,87,108,131,151]:[2.5,7,14,23,34,46,59,73,87,102,117,132,144,155];
  const [ex,ny]=wind.section.along_enu;
  const ref=wind.reference.section_rows.slice().reverse();
  const p=new Float64Array(3),v=new Float64Array(3);
  const velocity=(x,y,z)=>{
    const zf=Math.max(0,(z-2)/4),k=Math.floor(zf),f=zf-k;
    volume.sample(x,y,z,v);
    return Math.hypot(v[0],v[1],v[2])/(ref[k]+f*(ref[k+1]-ref[k]));
  };
  // -3, -15 is the tower axis. Seed a curtain normal to the incident wind.
  for(const z of levels) for(let b=0;b<bands;b++){
    const cross=(((b+.5)/bands)-.5)*141+(rng()-.5)*3;
    const dz=z+(rng()-.5)*Math.min(5,z*.6);
    let placed=false;
    for(let up=128;up>=76;up-=4){
      p[0]=161-up*ex-cross*ny;p[1]=159+up*ny-cross*ex;p[2]=dz;
      if(volume.sample(...p,v)&&v[0]*ex-v[1]*ny>.04){placed=true;break}
    }
    if(!placed)continue;
    const points=[];
    for(let i=0;i<630;i++){
      const [x,y,h]=p;
      points.push(x-164,h,y-144,velocity(x,y,h));
      if(!volume.advance(p))break;
      if(i>8&&Math.abs(x-p[0])+Math.abs(y-p[1])+Math.abs(h-p[2])<.006)break;
    }
    const size=points.length/4;
    if(size<12)continue;
    // Longer wakes nearest the wind axis reveal both branches of the flow.
    const central=Math.abs(cross)<29&&z>=22&&z<100;
    const trail=central?62:(z>=115?14:19);
    const period=(central?102:z>=115?190:128)*(1+rng()*.43);
    paths.push({points:new Float32Array(points),size,phase:rng()*period,period,level:z,cross,trail});
  }
  return paths;
}

// Sample by fractional integration step. At the head and tail, stop exactly
// at the end of the valid samples. A path never wraps to its own seed.
export function sweep(paths,elapsed,write){
  for(const {points:q,size,phase,period,trail} of paths){
    for(let head=(elapsed+phase)%period;head<size-1+trail;head+=period){
      const start=Math.max(0,head-trail),end=Math.min(size-1,head);
      let prev=start;
      const fade=Math.min(1,(end-start)/5);
      for(let i=Math.floor(start);i<end;i++){
        const t=Math.min(i+1,end),k=i*4,a=prev-i,b=t-i;
        const x=q[k],y=q[k+1],z=q[k+2],dx=q[k+4]-x,dy=q[k+5]-y,dz=q[k+6]-z;
        write(x+dx*a,y+dy*a,z+dz*a,x+dx*b,y+dy*b,z+dz*b,q[k+3],(prev-head+trail)/trail,(t-head+trail)/trail,fade);
        prev=t;
      }
    }
  }
}

// Recycle short wakes everywhere on a slice, also sampling sheltered regions.
export function sheetPaths(field, count, trail=12){
  const rng=random(66051);
  const life=108;
  const particles=[],p=new Float64Array(3),v=new Float64Array(3);
  function restart(t,initial){
    const q=t.q;
    for(let i=0;i<12;i++){
      p[0]=rng()*field.nx*CELL;p[1]=rng()*field.ny*CELL;p[2]=2;
      if(!field.sample(...p,v)||v[0]**2+v[1]**2<.0005)continue;
      q[0]=p[0];q[1]=p[1];t.length=1;t.age=initial?Math.floor(rng()*(life-trail)):0;
      return true;
    }
    t.length=0;return false;
  }
  function tick(t){
    if(!t.length||t.age++>life){restart(t,false);return}
    const q=t.q;
    p[0]=q[0];p[1]=q[1];p[2]=2;
    if(!field.advance(p)){restart(t,false);return}
    q.copyWithin(2,0,q.length-2);
    q[0]=p[0];q[1]=p[1];t.length=Math.min(t.length+1,trail+2);
  }
  for(let i=0;i<count;i++){
    const t={q:new Float32Array(2*(trail+2)),length:0,age:0};
    restart(t,true);
    for(let j=0;j<=trail;j++)tick(t);
    particles.push(t);
  }
  let phase=0;
  return function step(delta,write){
    phase+=delta;
    while(phase>=1){for(const t of particles)tick(t);phase--}
    for(const t of particles){
      const q=t.q;
      const m=Math.min(t.length-2,trail-1);
      if(m<0)continue;
      const fade=Math.min(1,(life+1-t.age)/10,(m+phase)/5);
      const last=t.length<trail+2?m:m+1;
      for(let k=0;k<=last;k++){
        const i=2*k,j=i+2;
        const a=k===m+1?phase:0,b=k===0?phase:1;
        const x=q[j],y=q[j+1],dx=q[i]-x,dy=q[i+1]-y;
        write(x+dx*a,y+dy*a,x+dx*b,y+dy*b,
          Math.max(0,1-(k+phase)/trail),Math.min(1,1-(k+phase-b)/trail),fade,k===0,k===last);
      }
    }
  };
}
