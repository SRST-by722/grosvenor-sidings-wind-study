import * as T from 'three';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';

const $=id=>document.getElementById(id);
const lng=n=>Math.round(n).toLocaleString('en-GB');
const material=(color,flatShading=false)=>new T.MeshStandardMaterial({color,roughness:.9,flatShading,side:T.DoubleSide});
const mat={
  soil:material(0x654634),stone:material(0xd0bd9d),bark:material(0x70523b),leaf:material(0xffffff,true),
  roof:material(0x83ab42),lawn:material(0x98bd53),park:material(0x4c987a),frame:material(0x646751)
};
const proposedColors=[0x84a52f,0xa0bb47,0x659331,0x729931,0xa3bd4f];
const mappedColors=[0x376e59,0x448165,0x2d7056,0x539675,0x477561];
const obj=new T.Object3D();
function attach(parent,node,name,cast=true){
  node.name=name;
  node.castShadow=cast;
  node.receiveShadow=true;
  parent.add(node);
  return node;
}
function group(parent,name){
  const g=new T.Group();g.name=name;parent.add(g);return g;
}
function transform(node,i,x,y,n,sx,sy,sz,angle=0){
  obj.position.set(x,y,-n);obj.rotation.set(0,angle,0);obj.scale.set(sx,sy,sz);obj.updateMatrix();
  node.setMatrixAt(i,obj.matrix);
}
function surfaces(parent,rings,base,depth,finish,name){
  if(!rings.length)return;
  const geo=rings.map(([outer,...holes])=>{
    const points=a=>a.map(p=>new T.Vector2(p[0],p[1]));
    const path=new T.Shape(points(outer));
    path.holes=holes.map(h=>new T.Path(points(h)));
    const g=depth?new T.ExtrudeGeometry(path,{depth,bevelEnabled:false,steps:1}):new T.ShapeGeometry(path).toNonIndexed();
    return g.rotateX(-Math.PI/2).translate(0,base,0);
  });
  const combined=mergeGeometries(geo);
  geo.forEach(g=>g.dispose());
  return attach(parent,new T.Mesh(combined,finish),name,false);
}
function instances(parent,shape,finish,n,name,cast=true){
  return attach(parent,new T.InstancedMesh(shape,finish,n),name,cast);
}
function grove(parent,trees,base,mapped=false,planter=false){
  if(!trees.length)return;
  const colors=mapped?mappedColors:proposedColors;
  const n=trees.length;
  const trunks=instances(parent,new T.CylinderGeometry(.74,1,1,7),mat.bark,n,'stems');
  const crowns=instances(parent,new T.IcosahedronGeometry(1,1),mat.leaf,n,'crowns');
  const pot=planter&&instances(parent,new T.CylinderGeometry(.74,.6,.34,16),mat.stone,n,'planters');
  const top=planter&&instances(parent,new T.CylinderGeometry(.645,.645,.025,16),mat.soil,n,'soil');
  trees.forEach(({at:[x,y],height:h,radius:r},i)=>{
    const surface=base+(planter?.35:0);
    if(planter){
      transform(pot,i,x,base+.17,y,1,1,1);
      transform(top,i,x,base+.34,y,1,1,1);
    }
    const half=Math.min(h*.35,Math.max(h*.26,1.12*r));
    const width=Math.max(.044,Math.min(.34,h*.022,r*.15));
    const stem=h-half;
    transform(trunks,i,x,surface+stem/2,y,width,stem,width);
    transform(crowns,i,x,surface+h-half,y,r,half,mapped?r:r*(.91+.085*Math.sin(5*i)),i*2.4);
    crowns.setColorAt(i,new T.Color(colors[(i*7+2)%colors.length]));
  });
}
function screens(parent,strips){
  const nodes=strips.flat();
  const stems=instances(parent,new T.CylinderGeometry(.022,.03,1,6),mat.frame,nodes.length,'climbing supports');
  const layers=16,count=nodes.length*layers;
  const creeper=instances(parent,new T.IcosahedronGeometry(1,0),mat.leaf,count,'vine clusters');
  const boxes=instances(parent,new T.CylinderGeometry(.16,.135,.27,8),mat.stone,nodes.length,'vine beds');
  nodes.forEach(([x,y],i)=>{
    const ht=6.8+.77*Math.cos(i*.49)+.25*Math.cos(i*.21);
    transform(boxes,i,x,.105,y,1,1,1);
    transform(stems,i,x,3.97,y,1,8,1);
    for(let k=0;k<layers;k++){
      const j=i*layers+k,a=.13+.072*(1+Math.sin(42*j));
      transform(creeper,j,x+.055*Math.cos(j),.34+(ht-.34)*k/(layers-1),y+.052*Math.sin(j),a,.26+.085*Math.cos(27*j),a,i);
      creeper.setColorAt(j,new T.Color([0x3c7038,0x608631,0x719e4b,0x9eaf4c,0x598632][(i+3*k)%5]));
    }
  });
}

async function data(name){
  const response=await fetch(name);
  if(!response.ok)throw Error(name+' is not available.');
  return response.json();
}
export async function installGreenery(scene){
  const master=$('greenery'),mapped=$('mapped'),proposed=$('proposed');
  const [plan,existing]=await Promise.all([
    data('proposed-green.json'), data('existing-greenery.json')
  ]);
  const groups=[],original=[];
  for(const [key,bed] of Object.entries(plan.roofs)){
    const cap=scene.towers.root.getObjectByName(key+'-terrace');
    // The slab datum is expressed in the existing, floor-driven roof frame.
    original.push(...cap.children.filter(m=>m.isInstancedMesh));
    const g=group(cap,'proposed-'+key);
    groups.push(g);
    surfaces(g,bed.polygons,bed.slab,.105,mat.roof,'roof bed');
    grove(g,bed.trees,bed.slab+.105,false,true);
  }
  const landscape=group(scene.towers.root,'proposed-site');
  groups.push(landscape);
  surfaces(landscape,plan.ground,-.03,.052,mat.lawn,'planted ground');
  grove(landscape,plan.rows,-.14);
  screens(landscape,plan.screens);
  const context=group(scene.world,'mapped-greenery');
  $('greenRoof').textContent=lng(plan.roof_m2)+' m²';
  $('greenGround').textContent=lng(plan.ground_m2)+' m²';
  $('greenStreet').textContent=lng(plan.street_tree_count);
  {
    const stats=existing.within_150m;
    if(stats.mapped_trees+stats.row_crowns!==stats.total_crowns)throw Error('Green space counts do not match.');
    // Above plain ground and below the road ribbons, with polygon holes kept.
    surfaces(context,existing.polygons,-.111,0,mat.park,'mapped land');
    grove(context,existing.trees,-.14,true);
    $('greenMappedArea').textContent=lng(stats.green_m2)+' m²';
    $('greenMappedTrees').textContent=lng(stats.mapped_trees);
    $('greenMappedRows').textContent=lng(stats.row_crowns);
  }
  const garden=scene.towers.root.getObjectByName('tower-terrace').children.filter(o=>o.isInstancedMesh);
  let empty=false,section=false;
  function render(){
    const show=master.checked,plant=show&&proposed.checked&&!empty;
    context.visible=show&&mapped.checked;
    for(const g of groups)g.visible=plant;
    // The original scattered plantings are replaced at these four levels.
    // Keep the original main tower garden under the proposed planting switch.
    for(const item of original)item.visible=false;
    for(const item of garden)item.visible=plant;
    $('greenControls').hidden=!show;
    proposed.disabled=empty;
    $('greenArea').hidden=empty||!plant;
    $('greenSummary').hidden=!context.visible;
    $('greenSpace').hidden=!context.visible&&!plant;
    $('greenProposalNote').hidden=!plant;
    $('greenStatus').textContent=section?'Greenery is visible in the model and plan.':empty?'Empty site · no proposed planting.':'';
  }
  for(const el of [master,mapped,proposed])el.addEventListener('change',()=>{render();scene.refresh()});
  return {
    sync(isEmpty,isSection){empty=isEmpty;section=isSection;render()},
    reset(){master.checked=true;proposed.checked=true;mapped.checked=true}
  };
}
