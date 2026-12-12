import * as T from 'three';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';

const V = (p,y) => new T.Vector3(p[0], y, -p[1]);
const matrix = new T.Matrix4();
function shape(ring) {
  return new T.Shape(ring.map(([e,n]) => new T.Vector2(e,n)));
}

function solid(ring, height, base=0, holes=[]) {
  const path = shape(ring);
  path.holes = holes.map(shape);
  return new T.ExtrudeGeometry(path, {depth:height, bevelEnabled:false, steps:1})
    .rotateX(-Math.PI / 2).translate(0,base,0);
}

function put(group, geometry, color, cast=true, receive=true) {
  const mat = color.isMaterial ? color : new T.MeshStandardMaterial({color,roughness:.83});
  const mesh = new T.Mesh(geometry,mat);
  mesh.castShadow=cast;
  mesh.receiveShadow=receive;
  group.add(mesh);
  return mesh;
}

function repeat(group, geo, mat, max, rise=4) {
  const mesh = new T.InstancedMesh(geo,mat,max);
  for(let i=0;i<max;i++) mesh.setMatrixAt(i,matrix.makeTranslation(0,rise*i,0));
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  group.add(mesh);
  return mesh;
}

// Parameterise a closed edge by distance so mullions continue around the bends.
function edge(ring) {
  const path = new T.CurvePath();
  ring.forEach((p,i)=>path.add(new T.LineCurve3(V(p,0),V(ring[(i+1)%ring.length],0))));
  return path;
}

function facade(ring, height, moduleWidth, seed) {
  const path=edge(ring), count=Math.ceil(path.getLength()/moduleWidth);
  const positions=[], colours=[];
  function panel(p,q,b,t,tint) {
    const colour=new T.Color(tint);
    for(const [point,y] of [[p,b],[q,b],[p,t],[p,t],[q,b],[q,t]]){
      positions.push(point.x,y,point.z);
      colours.push(colour.r,colour.g,colour.b);
    }
  }
  const tones=[0x395569,0x648297,0x547583,0x405e72,0x8ba2ac,0x94b0b8,0xdfae76,0xecc79b];
  for (let i=0;i<count;i++) {
    const a=path.getPoint(i/count), b=path.getPoint((i+1)/count);
    const post=a.clone().lerp(b,.066);
    const tone=(i*13+seed*5+(i*i)%17)%19;
    panel(a,post,0,height,0x243b47);
    panel(post,b,0,height*.26,0x49636f);
    panel(post,b,height*.26,height-.44,tones[tone<3 ? 6+tone%2 : tone%6]);
    panel(post,b,height-.44,height,0x2a424d);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  g.computeVertexNormals();
  return g;
}

function plant(group, points, scale=1) {
  if (!points.length) return;
  const foliage=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({flatShading:true}),points.length);
  const stems=new T.InstancedMesh(new T.CylinderGeometry(.07,.11,1,6),new T.MeshStandardMaterial({color:0x7b684b}),points.length);
  const dummy=new T.Object3D();
  points.forEach((p,i)=>{
    const size=(.55+.5*Math.abs(Math.sin(i*371.57)))*scale;
    dummy.position.copy(p);dummy.position.y+=size*1.47;
    dummy.scale.set(size*.88,size,size*.83);
    dummy.rotation.set(.25,i*1.21,.22);
    dummy.updateMatrix();
    foliage.setMatrixAt(i,dummy.matrix);
    foliage.setColorAt(i,new T.Color([0x718447,0x8b9b53,0x486845,0x617938,0x9da95e][i%5]));
    dummy.position.copy(p);dummy.position.y+=size*.56;
    dummy.scale.set(scale,size*1.12,scale);dummy.rotation.set(0,0,0);dummy.updateMatrix();
    stems.setMatrixAt(i,dummy.matrix);
  });
  group.add(foliage,stems);
  foliage.castShadow=foliage.receiveShadow=stems.castShadow=true;
}

export function createTowers(profiles) {
  const root=new T.Group(), levels={},caps={};
  const porcelain=new T.MeshStandardMaterial({color:0xfff7e6,roughness:.48});
  const glass=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.37});
  const rail=new T.MeshStandardMaterial({color:0x92aeb6,side:T.DoubleSide,transparent:true,opacity:.42,depthWrite:false});
  for(const [key,p] of Object.entries(profiles.parts)){
    const part=new T.Group();part.name=key;root.add(part);
    const podium=key==='podium', h=profiles.storey;
    part.position.y=podium?0:profiles.configs[0].podium_m;
    const slab=solid(p.outline,podium?.40:.32,h-(podium?.40:.32));
    levels[key]=[repeat(part,slab,porcelain,podium?2:30,h)];
    for(let i=0;i<(podium?2:3);i++){
      const stride=podium?2:3;
      const windows=repeat(part,facade(p.glass,h-.27,podium?2.3:1.68,i+1),glass,Math.ceil(30/stride),stride*h);
      windows.position.y=i*h;
      windows.userData={stride,i};
      levels[key].push(windows);
    }
    if(podium){
      const pierEdge=edge(p.roof),n=Math.round(pierEdge.getLength()/5.5);
      const piers=new T.InstancedMesh(new T.CylinderGeometry(.28,.35,8,12),porcelain,n);
      for(let i=0;i<n;i++){
        const q=pierEdge.getPoint(i/n);piers.setMatrixAt(i,matrix.makeTranslation(q.x,4,q.z));
      }
      piers.castShadow=piers.receiveShadow=true;
      part.add(piers);
    } else {
      const wall=solid(p.outline,.91,.04,[p.roof]);
      const balustrade=repeat(part,wall,rail,30,h);
      balustrade.castShadow=false;
      const rim=repeat(part,solid(p.outline,.063,.95,[p.roof]),porcelain,30,h);
      levels[key].push(balustrade,rim);
    }
    const cap=new T.Group();cap.name=key+'-terrace';part.add(cap);caps[key]=cap;
    put(cap,solid(p.roof,.07),0xb8b79a,false);
    if(!podium)put(cap,solid(p.glass,.075,.035),0x94a175,false);
    const border=edge(p.glass),trees=[];
    for(let i=0;i<border.getLength()/2.85;i++){
      const q=border.getPoint((i+.1)*2.85/border.getLength());
      if(!q)continue;
      if(i%7<5)trees.push(q);
    }
    plant(cap,trees,podium?1.46:1.05);
    if(key==='tower'){
      const crown=p.glass.map(([x,y])=>[p.centre[0]+(x-p.centre[0])*.75,p.centre[1]+(y-p.centre[1])*.69]);
      const inner=crown.map(([x,y])=>[p.centre[0]+(x-p.centre[0])*.94,p.centre[1]+(y-p.centre[1])*.94]);
      const ring=put(cap,solid(crown,.22,1.74,[inner]),porcelain);
      const path=edge(inner);
      for(let j=0;j<9;j++){
        const at=path.getPoint(j/9);
        const column=put(cap,new T.CylinderGeometry(.11,.11,1.8,8),porcelain);
        column.position.set(at.x,.9,at.z);
      }
      ring.name='pergola';
    }
  }
  function update(config){
    for(const [key,meshes] of Object.entries(levels)){
      const n=key==='podium'?2:config.residential[key];
      for(const mesh of meshes){
        const {stride=1,i=0}=mesh.userData;
        mesh.count=Math.max(0,Math.ceil((n-i)/stride));
        mesh.boundingSphere=null;
      }
      caps[key].position.y=n*profiles.storey;
    }
  }
  update(profiles.configs[0]);
  return {root,update};
}

function pavement(coords,width,y) {
  const pos=[];
  for(let i=1;i<coords.length;i++){
    const a=V(coords[i-1],y), b=V(coords[i],y), d=b.clone().sub(a);
    const n=new T.Vector3(-d.z,0,d.x).normalize().multiplyScalar(width/2);
    const p=a.clone().add(n),q=b.clone().add(n),r=a.clone().sub(n),s=b.clone().sub(n);
    for(const v of [p,q,r,q,s,r])pos.push(...v.toArray());
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();
  return g;
}

export function createCity(buildings,context) {
  const city=new T.Group();
  const batches=new Map();
  function batch(id,g) {
    if(!batches.has(id))batches.set(id,[]);
    batches.get(id).push(g);
  }
  const base=put(city,new T.PlaneGeometry(1024,1024),0xe0e0d3,false);
  base.rotation.x=-Math.PI/2;base.position.set(-48,-.14,48);
  for(const f of buildings.features){
    const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
    for(const [ring,...holes] of polys){
      batch('blocks',solid(ring,f.properties.height_m,0,holes));
    }
  }
  const palette={blocks:0xe7e5dd,road:0xbbbebc,rail:0x8b9190,bridge:0xb6bfbc,river:0x86afba,site:0xd7d0bb};
  for(const {geometry:g,properties:p} of context.features){
    if(g.type==='Polygon'){
      const [outer,...holes]=g.coordinates;
      batch(p.kind,solid(outer,.05,{river:-.155,bridge:-.095,site:-.08}[p.kind],holes));
      continue;
    }
    const lines=g.type==='LineString'?[g.coordinates]:g.coordinates;
    const width=p.kind==='rail'?1.3:({primary:10,secondary:8,residential:5,tertiary:7,service:3}[p.roadClass]??1.9);
    for(const line of lines)batch(p.kind,pavement(line,width,p.kind==='rail'?-.012:-.073));
  }
  for(const [name,list] of batches){
    if(!list.length)continue;
    const mat=new T.MeshStandardMaterial({color:palette[name],roughness:.92,side:T.DoubleSide});
    const mesh=put(city,mergeGeometries(list),mat,name==='blocks');
    mesh.name=name;
    list.forEach(o=>o.dispose());
  }
  return city;
}

