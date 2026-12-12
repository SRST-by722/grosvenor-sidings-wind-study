import * as T from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {createCity,createTowers} from './model.js';

export async function createScene(canvas, file='geometry.json') {
  const [design,buildings,context]=await Promise.all([file,'buildings-enu.json','context-enu.json'].map(async path=>{
    const res=await fetch(path);
    if(!res.ok) throw Error(path+' unavailable');
    return res.json();
  }));
  const world=new T.Scene(), camera=new T.PerspectiveCamera(35,1,.45,3200);
  world.background=new T.Color('#e9f0f2');
  world.fog=new T.FogExp2(0xe5ebee,.00132);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  // OrbitControls can draw during the first pose, before refresh().
  renderer.shadowMap.needsUpdate=true;
  const sky=new T.HemisphereLight(0xfffaff,0xc2cfdf,1.72);
  const sun=new T.DirectionalLight(0xfff3da,2.3);
  sun.position.set(-150,245,200);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-242,right:242,top:242,bottom:-242,near:1,far:1300});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.bias=-.00014;sun.shadow.normalBias=.12;sun.shadow.radius=1.6;
  const towers=createTowers(design);
  const city=createCity(buildings,context);
  world.add(sun,sun.target,sky,towers.root,city);
  const controls=new OrbitControls(camera,canvas);
  controls.maxPolarAngle=Math.PI*.486;controls.minDistance=22;controls.maxDistance=1050;
  controls.enableDamping=false;controls.enablePan=true;controls.zoomToCursor=true;
  const draw=()=>{
    // Resolve adjacent road, rail and river surfaces in long plan views.
    const near=Math.min(14,Math.max(.25,camera.position.y*.018));
    if(camera.near!==near){
      camera.near=near;camera.updateProjectionMatrix();
    }
    renderer.render(world,camera);
  };
  function refresh(){renderer.shadowMap.needsUpdate=true;draw()}
  function pose(position,look,fov){
    camera.position.fromArray(position);controls.target.fromArray(look);camera.fov=fov;
    camera.updateProjectionMatrix();controls.update();draw();
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw();
  }
  controls.addEventListener('change',draw);
  new ResizeObserver(resize).observe(canvas);
  pose([-120,130,210],[0,38,2],35);resize();refresh();
  return {world,camera,sun,sky,towers,city,renderer,controls,pose,design,draw,refresh};
}

