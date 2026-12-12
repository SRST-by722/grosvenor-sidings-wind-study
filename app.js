import {createScene} from './scene.js';
import {makeLayers,palette,changes,bearing} from './wind.js';
import {installGreenery} from './greenery.js';
import {sunAt} from './solar.js';

const $=id=>document.getElementById(id);
const labels={SW:'Southwest',S:'South',W:'West',E:'East',NW:'Northwest',N:'North',NE:'Northeast',SE:'Southeast'};
const int=n=>n.toLocaleString('en-GB');
const timestring=t=>[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':');
const ui={wing:'reference',date:'2026-03-21',mode:'wind',plane:'volume',scale:'speed',view:'orbit'};
const defaults={...ui};
function active(attr){
  for(const b of document.querySelectorAll('button[data-'+attr+']'))
    b.setAttribute('aria-pressed',b.dataset[attr]===ui[attr]);
}
function legend(delta) {
  $('legendTitle').textContent=delta?'Change in speed':'Relative wind speed';
  $('unit').textContent=delta?'ΔK':'K';
  $('ramp').style.background='linear-gradient(90deg,'+(delta?changes:palette).join(',')+')';
  $('ticks').innerHTML=(delta?['≤−0.5','−0.25','0','+0.25','≥+0.5']:['0','0.5','1','1.5','≥2'])
    .map(s=>'<span>'+s+'</span>').join('');
  $('legend').querySelector('p').textContent=delta?'Blue slower · Red faster':'1 = upstream wind at this height';
}
function findings(w){
  const area=id=>w.cases[id].stats.above_m2[1];
  const ref=area('25-reference'),empty=area('baseline-empty');
  const round=n=>int(Math.round(n/100)*100);
  const wings=['low','reference','high'].map(wing=>area('25-'+wing));
  const sur=area('20-reference'),end=area('30-reference');
  $('findingTitle').textContent=labels[bearing(w.wind_from_deg)]+' wind';
  $('emptyResult').textContent='With 25 floors and reference wings, wind exceeds 1.2 times the upstream speed over about '+round(ref)+' m², up from about '+round(empty)+' m² on the empty site.';
  $('wingResult').textContent=wings[0]<wings[1]&&wings[1]<wings[2]?
    'At 25 floors, taller wings increase this area.':'At 25 floors, the area varies with the height of the wings.';
  $('wingChart').innerHTML=wings.map((v,i)=>'<div class="area"><span>'+['Lower','Reference','Higher'][i]+'</span><strong>'+int(v)+' m²</strong><div class="bar"><i style="width:'+(100*v/Math.max(...wings))+'%"></i></div></div>').join('');
  $('towerResult').textContent='With reference wings, moving from 20 to 30 floors '+(end<sur?'reduces':'increases')+' the area from '+int(sur)+' to '+int(end)+' m². '+
    (w.wind_from_deg===225?'Most differences between adjacent floors fall within the variation in this simulation.':'The area does not increase with every extra floor. The overall change is the opposite of the southwest case.');
}
function statistics(wind,c,against){
  const design=wind.cases[c.id].stats,base=wind.cases[against].stats;
  $('comparisonName').textContent=against==='baseline-empty'?'Empty site':against.replace('-reference',' Ref.').replace('-low',' Low').replace('-high',' High');
  const rows=[['Mean K',s=>s.mean_k.toFixed(2)],['95th percentile',s=>s.p95_k.toFixed(2)],['Maximum K',s=>s.max_k.toFixed(2)],
    ...wind.statistics.thresholds_k.map((v,i)=>['K > '+v.toFixed(1),s=>int(s.above_m2[i])+' m²'])];
  $('figures').innerHTML=rows.map(([name,fn])=>'<tr><td>'+name+'</td><td>'+fn(design)+'</td><td>'+(base?fn(base):'—')+'</td></tr>').join('');
  $('scope').textContent='2 m above open land within 150 m · '+int(design.open_m2)+' m²';
}
async function main(){
  const [s,bytes]=await Promise.all([createScene($('city')),fetch('vectors.bin').then(r=>{
    if(!r.ok)throw Error('The wind planes could not be loaded.');
    return r.arrayBuffer();
  })]);
  const {controls,camera,design}=s;
  const fixedLook=s.world.fog.density;
  const layers=await makeLayers(s,bytes,$('profile'));
  const greenery=await installGreenery(s);
  const configs=new Map(design.configs.map(c=>[c.id,c]));
  const windList=design.winds;
  for(const c of design.configs)$('against').add(new Option(c.floors+' · '+({low:'Lower',reference:'Reference',high:'Higher'})[c.variant],c.id));
  windList.forEach((wind,i)=>{
    const a=wind.wind_from_deg;
    $('windFrom').add(new Option(labels[bearing(a)]+' · '+a+'°',i));
  });
  const single=configs.size===1;
  $('floors').disabled=single;
  document.querySelectorAll('[data-wing]').forEach(b=>b.disabled=single&&b.dataset.wing!=='reference');
  $('comparison').hidden=!windList[0].cases['baseline-empty'];
  document.querySelector('[data-scale=delta]').disabled=$('comparison').hidden;
  function cameraPose(){
    const narrow=$('city').clientWidth<620;
    if(ui.view==='orbit'&&ui.mode==='wind'&&ui.plane==='volume')s.pose(narrow?[58,336,224]:[57,292,172],[-3,52,15],36);
    else if(ui.view==='orbit')s.pose(narrow?[-97,191,356]:[-99,175,298],[-3,narrow?56:50,15],35);
    else s.pose([-3,narrow?655:627,15.01],[-3,0,15],37);
    s.world.fog.density=ui.view==='plan'?.00042:fixedLook;
    s.draw();active('view');
  }
  function compass(){
    const v=controls.getAzimuthalAngle();
    $('north').style.transform='rotate('+v+'rad)';
  }
  controls.addEventListener('change',compass);
  function update(){
    const designCase=configs.get($('floors').value+'-'+ui.wing);
    const volume=ui.mode==='wind'&&ui.plane==='volume';
    const empty=volume&&$('empty').checked;
    const config=empty?{...designCase,id:'baseline-empty'}:designCase;
    $('emptyLabel').hidden=!volume;
    $('comparison').hidden=volume||!windList[0].cases['baseline-empty'];
    $('compareRow').hidden=volume;
    s.towers.root.visible=!empty;
    const wind=windList[Number($('windFrom').value)];
    const solar=ui.mode==='sun',profile=!solar&&ui.plane==='section',delta=!volume&&ui.scale==='delta';
    $('wind').hidden=solar;$('sun').hidden=!solar;
    $('legend').hidden=solar;$('tools').hidden=profile;
    $('views').hidden=profile;
    $('map').dataset.case=config.id;
    $('map').dataset.wind=String(wind.wind_from_deg);
    $('level').value=config.floors;
    $('roof').textContent=config.roof_m+' m';
    $('wingLevels').textContent=config.residential.west+' & '+config.residential.east+' floors';
    s.towers.update(config);
    greenery.sync(empty,profile);
    s.world.fog.density=ui.view==='plan'?.00042:fixedLook;
    layers.show(wind,config,solar?null:ui.plane,delta,$('against').value,$('streaks').checked);
    statistics(wind,designCase,volume?'baseline-empty':$('against').value);legend(delta);
    if(volume){
      $('legend').querySelector('p').textContent=$('streaks').checked?'3D streaks · 2 m ground map':'2 m ground map';
      $('figures').closest('table').querySelector('th:nth-child(2)').textContent=empty?'Selected design':'Design';
    }else $('figures').closest('table').querySelector('th:nth-child(2)').textContent='Design';
    const axis=bearing(wind.wind_from_deg)+'–'+bearing(wind.wind_from_deg+180);
    $('planeNote').textContent=volume?
      (empty?'Empty site shown. ':'')+'Streaks follow the time-averaged simulated wind. Real gusts are unsteady.':
      (profile?axis+' section. ':'')+(delta?'Grey cells are not compared.':'')+
      (delta&&$('streaks').checked?' Streaks show the selected design.':'');
    const t=Number($('time').value),p=sunAt(ui.date,t,design.grid.originWGS84);
    $('clock').textContent=timestring(t)+' '+p.zone;
    $('az').textContent=p.azimuth.toFixed(1)+'°';$('el').textContent=p.elevation.toFixed(1)+'°';
    $('shadowNote').textContent=p.elevation<=0?'Sun below the horizon. No direct sunlight.':
      'Shadows point '+Math.round((p.azimuth+180)%360)+'° from north. On level ground the tower alone would cast a shadow about '+
        int(Math.round(config.roof_m/Math.tan(p.elevation*Math.PI/180)))+' m long.';
    if(solar){
      s.sun.position.fromArray(p.direction).multiplyScalar(600);
      s.sun.intensity=p.elevation<=0?0:3.2;
      s.sky.intensity=p.elevation<=0?.66:1.27;
    }else{
      s.sun.position.set(-150,245,200);s.sun.intensity=2.3;s.sky.intensity=1.72;
    }
    s.sun.visible=s.sun.intensity>0;
    s.refresh();
    $('city').dataset.state=[config.id,wind.wind_from_deg,solar?'sun':ui.plane,solar?ui.date:volume?'speed':ui.scale].join('/');
    $('city').dataset.roof=String(s.towers.root.getObjectByName('tower-terrace').position.y+config.podium_m);
  }
  for(const key of Object.keys(ui)){
    document.querySelectorAll('button[data-'+key+']').forEach(b=>b.addEventListener('click',()=>{
      ui[key]=b.dataset[key];active(key);
      if(key==='wing'||(key==='plane'&&ui.plane!=='volume'))$('empty').checked=false;
      if(key==='plane'&&ui.plane==='volume'){ui.view='orbit';cameraPose()}
      if(key==='view')cameraPose();else update();
    }));
    active(key);
  }
  $('floors').oninput=()=>{$('empty').checked=false;update()};
  $('streaks').onchange=update;$('empty').onchange=update;$('time').oninput=update;
  $('windFrom').onchange=update;
  $('against').onchange=()=>{ui.scale='delta';active('scale');update()};
  $('info').onclick=()=>$('about').showModal();
  $('insights').onclick=()=>{findings(windList[Number($('windFrom').value)]);$('findings').showModal()};
  $('collapse').onclick=()=>{
    const shut=$('sidebar').classList.toggle('closed');
    $('collapse').textContent=shut?'Show':'Hide';$('collapse').setAttribute('aria-expanded',!shut);
  };
  $('home').onclick=()=>{ui.view='orbit';cameraPose()};
  $('north').onclick=()=>{
    const d=camera.position.sub(controls.target);
    d.set(0,d.y,Math.hypot(d.x,d.z)).add(controls.target);
    controls.update();
  };
  function zoom(multiplier){
    camera.position.sub(controls.target).multiplyScalar(multiplier).add(controls.target);
    controls.update();
  }
  $('plus').onclick=()=>zoom(.8);$('minus').onclick=()=>zoom(1.25);
  $('reset').onclick=()=>{
    greenery.reset();
    Object.assign(ui,defaults);for(const k of Object.keys(ui))active(k);
    $('streaks').checked=true;$('empty').checked=false;
    $('against').value='baseline-empty';$('floors').value=25;$('windFrom').value='0';$('time').value=540;
    $('sidebar').scrollTop=0;
    cameraPose();update();
  };
  cameraPose();compass();update();
  $('loading').hidden=true;
  document.body.dataset.ready='true';
}
main().catch(error=>{
  $('loading').textContent='Unable to display this study. '+error.message;
  console.error(error);
});
