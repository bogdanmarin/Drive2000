import * as THREE from 'three';

/* ========================= UTIL ========================= */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const damp=(a,b,lambda,dt)=>lerp(a,b,1-Math.exp(-lambda*dt));
const TAU=Math.PI*2;
function mulberry32(a){return function(){let t=a+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
function pick(rng,arr){return arr[Math.floor(rng()*arr.length)];}
function fmtTime(s){if(!isFinite(s)||s>9999) return '--:--.--'; const m=Math.floor(s/60); const sec=s%60; return m+':'+sec.toFixed(2).padStart(5,'0');}
function fmtTimeShort(s){if(!isFinite(s)||s>9999) return '--.-s'; return s.toFixed(2)+'s';}
function safeStorageGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
function safeStorageSet(k,v){try{localStorage.setItem(k,v);}catch(e){}}

/* ========================= CONFIG ========================= */
const IS_MOBILE = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
const url = new URL(location.href);
const FORCE_LOW = url.searchParams.get('lowfx')==='1';
const FORCE_HQ = url.searchParams.get('hq')==='1';
const PR_PARAM = parseFloat(url.searchParams.get('pr')||'0');
let LOW_FX = FORCE_LOW || (IS_MOBILE && !FORCE_HQ);

const CARS = [
  {id:'alouette', name:'Alouette 62', year:'1962', era:'1960s Classic', color:0xd94a3a, accent:0xf2efe8,
    topSpeed:52, accel:7.2, grip:7.0, mass:980,
    desc:'A light, rounded coupé with a singing tail. Forgiving balance and joyful momentum through fast sweepers.',
    body:'coupe', length:4.05, width:1.68, height:1.22, wheelR:0.33, wheelW:0.22, wheelBase:2.35, cg:0.45},
  {id:'foudre', name:'Foudre Barchetta', year:'1957', era:'1950s Roadster', color:0x2d6fb6, accent:0xf5f0e0,
    topSpeed:49, accel:6.8, grip:6.5, mass:920,
    desc:'An open barchetta with wind in the cockpit. Narrow tyres demand respect but reward smooth hands.',
    body:'roadster', length:3.95, width:1.62, height:1.10, wheelR:0.32, wheelW:0.20, wheelBase:2.25, cg:0.43},
  {id:'sanglier', name:'Sanglier Rallye', year:'1984', era:'1980s Rally', color:0xe8c24a, accent:0x2e4a2a,
    topSpeed:50, accel:8.2, grip:7.8, mass:1120,
    desc:'A box-flared rally special built for broken tarmac. Punchy launch and stout grip on loose shoulders.',
    body:'rally', length:4.15, width:1.82, height:1.35, wheelR:0.34, wheelW:0.26, wheelBase:2.42, cg:0.5},
  {id:'montclair', name:'Montclair RS', year:'1973', era:'1970s Homologation', color:0xf0efe8, accent:0x2a7a4a,
    topSpeed:54, accel:7.6, grip:7.4, mass:1040,
    desc:'A ducktail homologation hero. Crisp turn-in and a long-legged top end for the valley straight.',
    body:'ducktail', length:4.22, width:1.74, height:1.26, wheelR:0.33, wheelW:0.25, wheelBase:2.30, cg:0.44},
  {id:'turbin', name:'Turbin 930S', year:'1988', era:'1980s Turbo', color:0x1f1f1f, accent:0xd8b04a,
    topSpeed:60, accel:8.8, grip:7.2, mass:1280,
    desc:'A whale-tail widebody with a wicked boost. Brutal speed, but the tail will dance if you lift.',
    body:'whaletail', length:4.28, width:1.86, height:1.28, wheelR:0.35, wheelW:0.30, wheelBase:2.32, cg:0.44},
  {id:'vantageur', name:'Vantageur GT', year:'1998', era:'1990s Modern', color:0x3a6a8a, accent:0xd8d8d0,
    topSpeed:58, accel:8.5, grip:8.2, mass:1360,
    desc:'A front-engine grand tourer with modern poise. Calm, quick and confidence-inspiring at the limit.',
    body:'gt', length:4.45, width:1.88, height:1.28, wheelR:0.35, wheelW:0.28, wheelBase:2.58, cg:0.47},
];

const DIFFS = {
  rookie: {name:'Rookie', aiSkill:0.78, aiAggro:0.3, label:'Relaxed rivals'},
  club:   {name:'Club',   aiSkill:0.90, aiAggro:0.55,label:'A proper contest'},
  pro:    {name:'Pro',    aiSkill:0.985,aiAggro:0.75,label:'No mercy'},
};

/* ========================= AUDIO ========================= */
class AudioEngine{
  constructor(){this.ctx=null; this.master=null; this.muted=false; this.started=false; this.engineOn=false; this.rng=mulberry32(99);
    this.carNodes=null; this.amb=null; this.lastShift=0;}
  ensure(){
    if(this.started) return;
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return;
    this.ctx=new AC();
    this.master=this.ctx.createGain();
    this.master.gain.value=0.72;
    this.master.connect(this.ctx.destination);
    this.started=true;
    this._buildAmbience();
  }
  resume(){ this.ensure(); if(this.ctx && this.ctx.state==='suspended') this.ctx.resume().catch(()=>{}); }
  setMuted(m){ this.muted=!!m; if(this.master) this.master.gain.setTargetAtTime(this.muted?0:0.72,this.ctx.currentTime,0.05); }
  toggle(){ this.setMuted(!this.muted); return this.muted; }

  _noiseBuffer(seconds=2){
    const sr=this.ctx.sampleRate, len=sr*seconds, buf=this.ctx.createBuffer(1,len,sr), d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
    return buf;
  }
  _loopNoise(filterType,freq,q,gainVal){
    const src=this.ctx.createBufferSource(); src.buffer=this._noiseBuffer(2); src.loop=true;
    const fil=this.ctx.createBiquadFilter(); fil.type=filterType; fil.frequency.value=freq; fil.Q.value=q||0.7;
    const g=this.ctx.createGain(); g.gain.value=gainVal;
    src.connect(fil); fil.connect(g); g.connect(this.master); src.start();
    return {src,fil,g};
  }

  _buildAmbience(){
    // wind bed
    this.amb={};
    this.amb.wind=this._loopNoise('bandpass',520,0.8,0.035);
    this.amb.wind2=this._loopNoise('lowpass',1200,0.2,0.018);
    // insects / cicada bed
    this.amb.insect=this._loopNoise('bandpass',4200,5,0.008);
    this.amb.insect2=this._loopNoise('highpass',6500,1,0.003);
    this.amb.t = 0;
  }

  startEngine(){
    if(this.engineOn || !this.ctx) return;
    this.ensure(); this.resume();
    const ctx=this.ctx;
    const out=this.ctx.createGain(); out.gain.value=0.0; out.connect(this.master);
    // body rumble / exhaust layers
    const mkOsc=(type,freq,gain)=>{
      const o=ctx.createOscillator(); o.type=type; o.frequency.value=freq;
      const g=ctx.createGain(); g.gain.value=gain; o.connect(g); g.connect(out); o.start(); return {o,g};
    };
    const low=mkOsc('sawtooth',70,0.12);
    const mid=mkOsc('triangle',140,0.08);
    const high=mkOsc('sawtooth',280,0.035);
    // add a subtle formant filter
    const form=ctx.createBiquadFilter(); form.type='peaking'; form.frequency.value=900; form.Q.value=1.2; form.gain.value=6;
    out.disconnect(); out.connect(form); form.connect(this.master);
    // noise/exhaust rasp
    const nsrc=ctx.createBufferSource(); nsrc.buffer=this._noiseBuffer(2); nsrc.loop=true;
    const nfil=ctx.createBiquadFilter(); nfil.type='bandpass'; nfil.frequency.value=900; nfil.Q.value=0.8;
    const ng=ctx.createGain(); ng.gain.value=0.02; nsrc.connect(nfil); nfil.connect(ng); ng.connect(this.master); nsrc.start();
    this.carNodes={out,low,mid,high,nsrc,nfil,ng,form};
    this.engineOn=true;
  }
  stopEngine(){ if(!this.carNodes) return; try{this.carNodes.out.gain.setTargetAtTime(0,this.ctx.currentTime,0.08);}catch(e){} }

  updateEngine(speedKmh, rpmNorm, throttle, onRoad){
    if(!this.ctx || !this.carNodes) return;
    const t=this.ctx.currentTime;
    const n=clamp(rpmNorm,0,1);
    const spd=clamp(speedKmh/220,0,1);
    const th=clamp(throttle,0,1);
    const base=65 + n*170 + spd*40;
    this.carNodes.low.o.frequency.setTargetAtTime(base, t, 0.06);
    this.carNodes.mid.o.frequency.setTargetAtTime(base*2.02, t, 0.06);
    this.carNodes.high.o.frequency.setTargetAtTime(base*3.01, t, 0.06);
    const vol = 0.06 + th*0.11 + n*0.06;
    this.carNodes.out.gain.setTargetAtTime(vol, t, 0.08);
    this.carNodes.ng.gain.setTargetAtTime(0.012 + th*0.035 + n*0.02, t, 0.08);
    this.carNodes.nfil.frequency.setTargetAtTime(600 + n*1800 + th*600, t, 0.08);
    this.carNodes.form.frequency.setTargetAtTime(700 + n*900, t, 0.1);
    // wind with speed
    if(this.amb && this.amb.wind){
      this.amb.wind.g.gain.setTargetAtTime(0.015 + spd*0.08, t, 0.2);
      this.amb.wind.fil.frequency.setTargetAtTime(350 + spd*1400, t, 0.2);
      this.amb.wind2.g.gain.setTargetAtTime(0.008 + spd*0.03, t, 0.2);
    }
  }

  triggerShift(){
    if(!this.ctx || this.muted) return;
    const now=this.ctx.currentTime; if(now-this.lastShift<0.12) return; this.lastShift=now;
    const o=this.ctx.createOscillator(); o.type='sawtooth'; o.frequency.setValueAtTime(180,now); o.frequency.exponentialRampToValueAtTime(90,now+0.12);
    const g=this.ctx.createGain(); g.gain.setValueAtTime(0.001,now); g.gain.linearRampToValueAtTime(0.12,now+0.01); g.gain.exponentialRampToValueAtTime(0.001,now+0.18);
    o.connect(g); g.connect(this.master); o.start(now); o.stop(now+0.2);
    this._noiseBurst(0.08,1200,0.05);
  }

  _noiseBurst(dur,freq,vol){
    if(!this.ctx) return; const now=this.ctx.currentTime;
    const s=this.ctx.createBufferSource(); s.buffer=this._noiseBuffer(1);
    const fil=this.ctx.createBiquadFilter(); fil.type='lowpass'; fil.frequency.value=freq;
    const g=this.ctx.createGain(); g.gain.setValueAtTime(0.0001,now); g.gain.linearRampToValueAtTime(vol,now+0.01); g.gain.exponentialRampToValueAtTime(0.0001,now+dur);
    s.connect(fil); fil.connect(g); g.connect(this.master); s.start(now); s.stop(now+dur+0.02);
  }
  skid(amount){
    if(!this.ctx || this.muted) return;
    amount=clamp(amount,0,1); if(amount<0.05) return;
    const now=this.ctx.currentTime;
    if(this._skidNode){
      this._skidNode.g.gain.setTargetAtTime(amount*0.08, now, 0.05);
      this._skidNode.fil.frequency.setTargetAtTime(1800+amount*1200, now, 0.05);
      return;
    }
    const n=this._loopNoise('bandpass',2200,1.2,amount*0.06);
    // reroute to master already done; store
    this._skidNode=n;
  }
  stopSkid(){ if(this._skidNode && this.ctx){ this._skidNode.g.gain.setTargetAtTime(0,this.ctx.currentTime,0.1); } }

  collision(intensity, type='solid'){
    if(!this.ctx || this.muted) return;
    const now=this.ctx.currentTime; const v=clamp(intensity,0.1,1);
    // thud
    const o=this.ctx.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(type==='foliage'?90:70,now);
    o.frequency.exponentialRampToValueAtTime(35,now+0.25);
    const g=this.ctx.createGain(); g.gain.setValueAtTime(0.0001,now); g.gain.linearRampToValueAtTime(v*0.5,now+0.01); g.gain.exponentialRampToValueAtTime(0.0001,now+0.35);
    o.connect(g); g.connect(this.master); o.start(now); o.stop(now+0.4);
    this._noiseBurst(type==='foliage'?0.25:0.18, type==='foliage'?2200:800, v*(type==='foliage'?0.18:0.25));
    if(type==='wood'){ this._noiseBurst(0.12,500, v*0.18); }
  }

  offRoad(amount){
    if(!this.ctx || this.muted || !this.amb) return;
    const t=this.ctx.currentTime;
    if(!this._gravel){
      this._gravel=this._loopNoise('lowpass',900,0.5,0.0);
    }
    this._gravel.g.gain.setTargetAtTime(clamp(amount,0,1)*0.12,t,0.08);
    this._gravel.fil.frequency.setTargetAtTime(400+amount*1200,t,0.08);
  }

  birdsTick(biome){
    if(!this.ctx || this.muted) return;
    const t=this.ctx.currentTime;
    // occasional chirp
    const count = biome==='forest'?2: biome==='village'?1: biome==='lake'?2: 1;
    for(let i=0;i<count;i++){
      if(this.rng()>0.45) continue;
      const start=t + this.rng()*1.5;
      const base= 1800 + this.rng()*1800 + (biome==='lake'? -200: biome==='forest'?400:0);
      const o=this.ctx.createOscillator(); o.type='sine';
      const g=this.ctx.createGain(); g.gain.setValueAtTime(0.0001,start);
      const n=2+Math.floor(this.rng()*4);
      let tt=start;
      for(let k=0;k<n;k++){
        const f=base + (this.rng()-0.5)*500;
        o.frequency.setValueAtTime(f,tt);
        o.frequency.linearRampToValueAtTime(f+(this.rng()-0.5)*300,tt+0.05);
        g.gain.linearRampToValueAtTime(0.012+this.rng()*0.01,tt+0.01);
        g.gain.linearRampToValueAtTime(0.0001,tt+0.07);
        tt+=0.08+this.rng()*0.08;
      }
      o.connect(g); g.connect(this.master); o.start(start); o.stop(tt+0.05);
    }
  }
  uiClick(){
    if(!this.ctx||this.muted) return; const t=this.ctx.currentTime;
    const o=this.ctx.createOscillator(); o.type='triangle'; o.frequency.setValueAtTime(440,t); o.frequency.exponentialRampToValueAtTime(220,t+0.06);
    const g=this.ctx.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(0.05,t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+0.08);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t+0.09);
  }
}

/* ========================= TRACK ========================= */
// Build a point-to-point route with Frenet frame
function buildTrack(){
  const pts=[
    new THREE.Vector3(0,0,0),
    new THREE.Vector3(60,0,-40),
    new THREE.Vector3(140,2,-30),
    new THREE.Vector3(220,4,-80),
    new THREE.Vector3(300,6,-60),
    new THREE.Vector3(360,8,-120),
    new THREE.Vector3(420,10,-100),
    new THREE.Vector3(500,12,-160),
    new THREE.Vector3(580,10,-140),
    new THREE.Vector3(650,8,-200),
    new THREE.Vector3(730,6,-170),
    new THREE.Vector3(800,8,-240),
    new THREE.Vector3(860,14,-260),
    new THREE.Vector3(930,18,-220),
    new THREE.Vector3(980,16,-280),
    new THREE.Vector3(1040,12,-320),
    new THREE.Vector3(1100,10,-280),
    new THREE.Vector3(1160,14,-340),
    new THREE.Vector3(1230,18,-360),
    new THREE.Vector3(1300,16,-300),
    new THREE.Vector3(1360,12,-340),
    new THREE.Vector3(1420,10,-400),
    new THREE.Vector3(1500,8,-420),
    new THREE.Vector3(1580,10,-380),
    new THREE.Vector3(1650,14,-430),
    new THREE.Vector3(1720,12,-480),
    new THREE.Vector3(1800,10,-460),
    new THREE.Vector3(1880,8,-500),
    new THREE.Vector3(1960,6,-520),
    new THREE.Vector3(2040,5,-480),
    new THREE.Vector3(2120,4,-500),
    new THREE.Vector3(2200,3,-520),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
  const samples = 900;
  const samplePoints=[]; const tangents=[]; const lengths=[0];
  let total=0;
  let prev=curve.getPointAt(0);
  samplePoints.push(prev.clone());
  tangents.push(curve.getTangentAt(0).normalize());
  for(let i=1;i<=samples;i++){
    const t=i/samples;
    const p=curve.getPointAt(t);
    const tan=curve.getTangentAt(t).normalize();
    total += p.distanceTo(prev);
    samplePoints.push(p.clone());
    tangents.push(tan);
    lengths.push(total);
    prev=p;
  }
  // frame (stable up)
  const rights=[]; const ups=[];
  let up = new THREE.Vector3(0,1,0);
  for(let i=0;i<samplePoints.length;i++){
    const tan=tangents[i];
    let right=new THREE.Vector3().crossVectors(tan,up).normalize();
    if(right.lengthSq()<0.0001) right=new THREE.Vector3(1,0,0);
    const realUp=new THREE.Vector3().crossVectors(right,tan).normalize();
    // gently pull up toward world up to avoid twist
    up.lerp(realUp,0.25).normalize();
    // recompute
    right=new THREE.Vector3().crossVectors(tan,up).normalize();
    const u=new THREE.Vector3().crossVectors(right,tan).normalize();
    rights.push(right); ups.push(u);
  }
  function pointAtT(t){ return curve.getPointAt(clamp(t,0,1)); }
  function frameAtT(t){
    t=clamp(t,0,1);
    const f=t*samples;
    const i=Math.floor(f);
    const j=Math.min(i+1,samples);
    const a=f-i;
    const p=samplePoints[i].clone().lerp(samplePoints[j],a);
    const tan=tangents[i].clone().lerp(tangents[j],a).normalize();
    const right=rights[i].clone().lerp(rights[j],a).normalize();
    const upv=ups[i].clone().lerp(ups[j],a).normalize();
    return {p,tan,right,up:upv};
  }
  function tFromDistance(d){
    d=clamp(d,0,total);
    // binary search
    let lo=0,hi=lengths.length-1;
    while(lo<hi){ const mid=(lo+hi)>>1; if(lengths[mid]<d) lo=mid+1; else hi=mid; }
    const i=Math.max(0,lo-1); const j=Math.min(lengths.length-1,i+1);
    const span=lengths[j]-lengths[i]||1;
    const a=(d-lengths[i])/span;
    return (i+a)/samples;
  }
  function distanceFromT(t){ return clamp(t,0,1)*total; }
  function projectToTrack(pos){
    // coarse search then refine
    let bestI=0, bestD=Infinity;
    const step=3;
    for(let i=0;i<samplePoints.length;i+=step){
      const dx=pos.x-samplePoints[i].x; const dz=pos.z-samplePoints[i].z;
      const d=dx*dx+dz*dz;
      if(d<bestD){bestD=d; bestI=i;}
    }
    // refine
    let from=Math.max(0,bestI-6), to=Math.min(samples,bestI+6);
    bestD=Infinity; bestI=from;
    for(let i=from;i<=to;i++){
      const dx=pos.x-samplePoints[i].x; const dy=pos.y-samplePoints[i].y; const dz=pos.z-samplePoints[i].z;
      const d=dx*dx+dy*dy+dz*dz;
      if(d<bestD){bestD=d; bestI=i;}
    }
    const t=bestI/samples;
    const fr=frameAtT(t);
    const rel=pos.clone().sub(fr.p);
    const lateral=rel.dot(fr.right);
    const vertical=rel.dot(fr.up);
    const forward=rel.dot(fr.tan);
    return {t,distance:t*total,lateral,vertical,forward,frame:fr,index:bestI};
  }
  return {curve,points:samplePoints,tangents,rights,ups,lengths,total,samples,frameAtT,tFromDistance,distanceFromT,projectToTrack};
}

const SECTION_NAMES = [
  {at:0.00,name:'Forest Gate'},
  {at:0.10,name:'Hayfield Straight'},
  {at:0.24,name:'Village des Tilleuls'},
  {at:0.40,name:'Orchard Climb'},
  {at:0.55,name:'Gorge des Roches'},
  {at:0.72,name:'Lac du Miroir'},
  {at:0.88,name:'Belvédère Run'},
  {at:0.98,name:'Finish Vista'},
];
function sectionNameForT(t){
  let name=SECTION_NAMES[0].name;
  for(const s of SECTION_NAMES) if(t>=s.at) name=s.name;
  return name;
}
function biomeForT(t){
  if(t<0.22) return 'forest';
  if(t<0.40) return 'village';
  if(t<0.58) return 'forest';
  if(t<0.72) return 'canyon';
  if(t<0.90) return 'lake';
  return 'vista';
}

/* ========================= GAME ========================= */
class Game{
  constructor(){
    this.app=document.getElementById('app');
    this.canvas=null;
    this.renderer=null; this.scene=null; this.camera=null;
    this.clock=new THREE.Clock();
    this.track=buildTrack();
    this.audio=new AudioEngine();
    this.state='menu'; // menu,countdown,racing,paused,finished
    this.mode='chase';
    this.lowFx=LOW_FX;
    this.difficulty='club';
    this.selectedCar=0;
    this.player=null;
    this.aiCars=[];
    this.colliders=[]; // {x,z,radius,solid,kind,mesh,active}
    this.props=[];
    this.particles=[];
    this.skidMarks=[];
    this.maxSkids=LOW_FX?300:900;
    this.keys={};
    this.touch={left:false,right:false,gas:false,brake:false,handbrake:false};
    this.raceTime=0;
    this.countdown=0;
    this.bestTimes=this._loadBest();
    this.finishT=0.985;
    this.cameraShake=0;
    this.cameraLook=new THREE.Vector3();
    this.cameraPos=new THREE.Vector3();
    this.camFov=58;
    this.lastHudUpdate=0;
    this.birdTimer=0;
    this.windTime=0;
    this.minimap=document.createElement('canvas');
    this.minimap.width=220; this.minimap.height=220;
    this._minimapCtx=this.minimap.getContext('2d');
    this._minimapStatic=null;
    this._boundAnimate=this.animate.bind(this);
    this._frame=0;
  }

  _loadBest(){
    try{
      const raw=safeStorageGet('route2000_best');
      if(!raw) return {};
      const d=JSON.parse(raw);
      return (d && typeof d==='object') ? d : {};
    }catch(e){ return {}; }
  }
  _saveBest(){
    safeStorageSet('route2000_best', JSON.stringify(this.bestTimes));
  }
  _loadSettings(){
    try{
      const raw=safeStorageGet('route2000_settings');
      if(!raw) return;
      const d=JSON.parse(raw);
      if(d && d.difficulty && DIFFS[d.difficulty]) this.difficulty=d.difficulty;
      if(d && typeof d.selectedCar==='number') this.selectedCar=clamp(d.selectedCar|0,0,CARS.length-1);
      if(typeof d.muted==='boolean') this.audio.muted=d.muted;
    }catch(e){}
  }
  _saveSettings(){
    safeStorageSet('route2000_settings', JSON.stringify({difficulty:this.difficulty,selectedCar:this.selectedCar,muted:this.audio.muted}));
  }

  async init(){
    this._buildUI();
    this._loadSettings();
    this._applySettingsToUI();
    this._bindEvents();
    this._initRenderer();
    if(!this.renderer){
      this.showError('WebGL could not start on this device. Try a different browser or enable hardware acceleration. The game needs WebGL to render the 3D world.');
      return;
    }
    this._buildScene();
    this._buildTrackMesh();
    this._buildScenery();
    // finish area built in _buildLakeArea/_buildScenery
    this._buildCars();
    this._setupRace(false);
    this._buildMinimapStatic();
    this.resize();
    this.state='menu';
    this.showScreen('menu');
    requestAnimationFrame(this._boundAnimate);
  }

  showError(msg){
    const el=document.getElementById('errorOverlay');
    el.querySelector('p').textContent=msg;
    this.showScreen('errorOverlay');
  }
  toast(msg){
    const t=document.getElementById('toast');
    t.textContent=msg; t.style.display='block';
    clearTimeout(this._toastT); this._toastT=setTimeout(()=>{t.style.display='none';}, 3200);
  }

  _initRenderer(){
    try{
      const canvas=document.createElement('canvas');
      canvas.id='game';
      this.canvas=canvas;
      let forceLow=this.lowFx;
      // probe software renderer with a throwaway context
      try{
        const probe=document.createElement('canvas');
        const gl = probe.getContext('webgl') || probe.getContext('experimental-webgl');
        if(gl){
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const rendererStr = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)||'') : '';
          const isSoftware = /swiftshader|llvmpipe|softpipe|software|mesa offscreen/i.test(rendererStr);
          if(isSoftware && !FORCE_HQ) { this.lowFx=true; forceLow=true; }
          this.isSoftware=isSoftware;
          const lose = gl.getExtension('WEBGL_lose_context');
          if(lose) lose.loseContext();
        }
      }catch(e){}

      this.renderer = new THREE.WebGLRenderer({canvas, antialias: !forceLow, alpha:false, powerPreference:'high-performance'});
      this.renderer.setPixelRatio(this._targetPR());
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.renderer.setClearColor(0x9fc7ea, 1);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      if(!forceLow){
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      } else {
        this.renderer.shadowMap.enabled = false;
      }
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
      this.app.insertBefore(canvas, this.app.firstChild);
      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0xb9d7ee, this.lowFx?0.0016:0.0012);
      this.camera = new THREE.PerspectiveCamera(58, window.innerWidth/window.innerHeight, 0.5, this.lowFx?420:700);
      this.camera.position.set(-20,12,20);
    }catch(e){
      console.error(e);
      this.renderer=null;
    }
  }
  _targetPR(){
    if(PR_PARAM>0) return clamp(PR_PARAM,0.5,2);
    const dpr = window.devicePixelRatio||1;
    if(this.lowFx) return Math.min(1.25,dpr,1.5);
    return Math.min(2,dpr);
  }

  _buildScene(){
    const scene=this.scene;
    // sky dome
    const skyGeo=new THREE.SphereGeometry(this.lowFx?260:420, 16, 12);
    const skyMat=new THREE.ShaderMaterial({
      side:THREE.BackSide,
      uniforms:{
        top:{value:new THREE.Color(0x5a9fe0)},
        mid:{value:new THREE.Color(0xbfe0f6)},
        hor:{value:new THREE.Color(0xf3e8cf)},
        sunDir:{value:new THREE.Vector3(0.4,0.7,0.2).normalize()}
      },
      vertexShader:`varying vec3 vW; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader:`uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; varying vec3 vW;
        void main(){ vec3 dir=normalize(vW); float y=clamp(dir.y*0.5+0.5,0.0,1.0);
        vec3 col=mix(hor, mix(mid, top, smoothstep(0.45,0.95,y)), smoothstep(0.0,0.6,y));
        float sun=max(dot(dir,normalize(sunDir)),0.0);
        col += vec3(1.0,0.92,0.75)*pow(sun,64.0)*0.9;
        col += vec3(1.0,0.85,0.6)*pow(sun,8.0)*0.15;
        gl_FragColor=vec4(col,1.0);
      }`
    });
    this.skyDome=new THREE.Mesh(skyGeo,skyMat);
    scene.add(this.skyDome);

    // lights
    const hemi=new THREE.HemisphereLight(0xcfe8ff, 0x7a8a55, 0.75);
    scene.add(hemi);
    this.sun=new THREE.DirectionalLight(0xfff1d6, 1.25);
    this.sun.position.set(120,180,80);
    this.sun.castShadow = !this.lowFx;
    if(!this.lowFx){
      this.sun.shadow.mapSize.set(1024,1024);
      const d=180;
      this.sun.shadow.camera.left=-d; this.sun.shadow.camera.right=d; this.sun.shadow.camera.top=d; this.sun.shadow.camera.bottom=-d;
      this.sun.shadow.camera.near=10; this.sun.shadow.camera.far=520;
      this.sun.shadow.bias=-0.0005;
    }
    scene.add(this.sun);
    scene.add(this.sun.target);
    const fill=new THREE.DirectionalLight(0x9dc0ff,0.25);
    fill.position.set(-100,60,-50);
    scene.add(fill);

    // distant hills / ground plane under everything
    const groundGeo=new THREE.PlaneGeometry(4000,4000,1,1);
    const groundMat=new THREE.MeshLambertMaterial({color:0x7c9660});
    const ground=new THREE.Mesh(groundGeo,groundMat);
    ground.rotation.x=-Math.PI/2; ground.position.y=-2.2;
    ground.receiveShadow=false;
    scene.add(ground);

    // lake (visual) near end
    const lakeGeo=new THREE.CircleGeometry(95, 48);
    const lakeMat=new THREE.MeshPhongMaterial({color:0x4e8fb8, shininess:90, transparent:true, opacity:0.86, specular:0xbfdfff, emissive:0x1a3a55, emissiveIntensity:0.15});
    this.lake=new THREE.Mesh(lakeGeo,lakeMat);
    this.lake.rotation.x=-Math.PI/2;
    this.lake.position.set(1965,0.35,-430);
    scene.add(this.lake);
    // lake shore ring
    const shoreGeo=new THREE.RingGeometry(95,108,48);
    const shoreMat=new THREE.MeshLambertMaterial({color:0xcabf98});
    const shore=new THREE.Mesh(shoreGeo,shoreMat);
    shore.rotation.x=-Math.PI/2; shore.position.set(1965,0.32,-430);
    scene.add(shore);

    // cloud billboards
    this.clouds=[];
    const cloudMat=new THREE.MeshLambertMaterial({color:0xffffff, transparent:true, opacity:0.78});
    const rng=mulberry32(7);
    for(let i=0;i<(this.lowFx?8:22);i++){
      const g=new THREE.Group();
      const n=3+Math.floor(rng()*4);
      for(let j=0;j<n;j++){
        const r=8+rng()*18;
        const puff=new THREE.Mesh(new THREE.SphereGeometry(r,7,6), cloudMat);
        puff.position.set((rng()-0.5)*28, (rng()-0.5)*4, (rng()-0.5)*16);
        puff.scale.y=0.45+rng()*0.2;
        g.add(puff);
      }
      g.position.set((rng()-0.5)*900, 70+rng()*50, (rng()-0.5)*900);
      g.userData.speed=0.6+rng()*0.8;
      this.clouds.push(g);
      scene.add(g);
    }
  }

  _buildTrackMesh(){
    const {points,rights,ups,total}=this.track;
    const roadHalf=6.2;
    const shoulder=1.4;
    const segs=points.length-1;
    // road surface
    const roadGeo=new THREE.BufferGeometry();
    const vCount=(segs+1)*2;
    const pos=new Float32Array(vCount*3);
    const uv=new Float32Array(vCount*2);
    const idx=[];
    for(let i=0;i<=segs;i++){
      const p=points[i], r=rights[i], u=ups[i];
      const left=p.clone().addScaledVector(r,-roadHalf).addScaledVector(u,0.03);
      const right=p.clone().addScaledVector(r,roadHalf).addScaledVector(u,0.03);
      pos.set([left.x,left.y,left.z,right.x,right.y,right.z], i*6);
      const v=(this.track.lengths[i]/18);
      uv.set([0,v,1,v], i*4);
      if(i<segs){
        const a=i*2,b=i*2+1,c=i*2+2,d=i*2+3;
        idx.push(a,b,c,b,d,c);
      }
    }
    roadGeo.setAttribute('position',new THREE.BufferAttribute(pos,3));
    roadGeo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    roadGeo.setIndex(idx);
    roadGeo.computeVertexNormals();
    const roadTex=this._makeRoadTexture();
    roadTex.wrapS=THREE.RepeatWrapping; roadTex.wrapT=THREE.RepeatWrapping;
    roadTex.repeat.set(1,1);
    const roadMat=new THREE.MeshLambertMaterial({map:roadTex, color:0xdedede});
    this.roadMesh=new THREE.Mesh(roadGeo,roadMat);
    this.roadMesh.receiveShadow=true;
    this.scene.add(this.roadMesh);

    // shoulders
    const buildStrip=(offsetInner,offsetOuter,color)=>{
      const g=new THREE.BufferGeometry();
      const pArr=new Float32Array((segs+1)*2*3);
      const uArr=new Float32Array((segs+1)*2*2);
      const id=[];
      for(let i=0;i<=segs;i++){
        const p=points[i], r=rights[i], u=ups[i];
        const a=p.clone().addScaledVector(r,offsetInner).addScaledVector(u,0.02);
        const b=p.clone().addScaledVector(r,offsetOuter).addScaledVector(u,0.01);
        pArr.set([a.x,a.y,a.z,b.x,b.y,b.z], i*6);
        const v=this.track.lengths[i]/10;
        uArr.set([0,v,1,v], i*4);
        if(i<segs){const a1=i*2,b1=i*2+1,c1=i*2+2,d1=i*2+3; id.push(a1,b1,c1,b1,d1,c1);}
      }
      g.setAttribute('position',new THREE.BufferAttribute(pArr,3));
      g.setAttribute('uv',new THREE.BufferAttribute(uArr,2));
      g.setIndex(id); g.computeVertexNormals();
      const m=new THREE.MeshLambertMaterial({color});
      const mesh=new THREE.Mesh(g,m); mesh.receiveShadow=true; this.scene.add(mesh);
    };
    buildStrip(-roadHalf,-roadHalf-shoulder,0xc9b98f);
    buildStrip(roadHalf,roadHalf+shoulder,0xc9b98f);
    // grass strips wider
    buildStrip(-roadHalf-shoulder,-roadHalf-shoulder-8,0x7e9a5d);
    buildStrip(roadHalf+shoulder,roadHalf+shoulder+8,0x7e9a5d);

    // terrain ribbon (wider ground following road)
    const terrainGeo=new THREE.BufferGeometry();
    const halfW=60;
    const tp=new Float32Array((segs+1)*2*3);
    const tu=new Float32Array((segs+1)*2*2);
    const tidx=[];
    for(let i=0;i<=segs;i++){
      const p=points[i], r=rights[i], u=ups[i];
      const l=p.clone().addScaledVector(r,-halfW);
      const rr=p.clone().addScaledVector(r,halfW);
      // sink slightly and blend to base
      l.y -= 0.6; rr.y -= 0.6;
      tp.set([l.x,l.y,l.z,rr.x,rr.y,rr.z], i*6);
      const v=this.track.lengths[i]/30;
      tu.set([0,v,1,v], i*4);
      if(i<segs){const a=i*2,b=i*2+1,c=i*2+2,d=i*2+3; tidx.push(a,b,c,b,d,c);}
    }
    terrainGeo.setAttribute('position',new THREE.BufferAttribute(tp,3));
    terrainGeo.setAttribute('uv',new THREE.BufferAttribute(tu,2));
    terrainGeo.setIndex(tidx); terrainGeo.computeVertexNormals();
    const grassTex=this._makeGrassTexture();
    grassTex.wrapS=grassTex.wrapT=THREE.RepeatWrapping; grassTex.repeat.set(10,40);
    const terrainMat=new THREE.MeshLambertMaterial({map:grassTex,color:0xcfe0a8});
    const terrain=new THREE.Mesh(terrainGeo,terrainMat);
    terrain.receiveShadow=true;
    this.scene.add(terrain);

    // start/finish line
    this._addStartFinishMarkers();
  }

  _makeRoadTexture(){
    const c=document.createElement('canvas'); c.width=256; c.height=256;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#6a6a66'; ctx.fillRect(0,0,256,256);
    // noise
    const img=ctx.getImageData(0,0,256,256); const d=img.data;
    const rng=mulberry32(123);
    for(let i=0;i<d.length;i+=4){
      const n=(rng()-0.5)*28;
      d[i]=clamp(d[i]+n,0,255); d[i+1]=clamp(d[i+1]+n,0,255); d[i+2]=clamp(d[i+2]+n-4,0,255);
    }
    ctx.putImageData(img,0,0);
    // edge lines
    ctx.fillStyle='#e8e2cf';
    ctx.fillRect(10,0,6,256);
    ctx.fillRect(240,0,6,256);
    // center dashed
    ctx.fillStyle='#e8d07a';
    for(let y=-20;y<280;y+=48){
      ctx.fillRect(124,y,8,28);
    }
    const tex=new THREE.CanvasTexture(c);
    tex.anisotropy = this.lowFx?1:4;
    tex.colorSpace=THREE.SRGBColorSpace;
    return tex;
  }
  _makeGrassTexture(){
    const c=document.createElement('canvas'); c.width=128; c.height=128;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#7a9258'; ctx.fillRect(0,0,128,128);
    const rng=mulberry32(55);
    for(let i=0;i<900;i++){
      const x=rng()*128,y=rng()*128;
      ctx.fillStyle = `rgba(${40+Math.floor(rng()*40)},${70+Math.floor(rng()*60)},${30+Math.floor(rng()*30)},${0.18+rng()*0.2})`;
      ctx.fillRect(x,y,2+rng()*3,2+rng()*3);
    }
    const tex=new THREE.CanvasTexture(c);
    tex.colorSpace=THREE.SRGBColorSpace;
    return tex;
  }

  _addStartFinishMarkers(){
    // start banner
    const startT=0.01;
    const s=this.track.frameAtT(startT);
    this._makeBanner(s, 'ROUTE 2000', '#f3e7c4');
    // finish banner
    const f=this.track.frameAtT(this.finishT);
    this._makeBanner(f, 'FINISH', '#f3e7c4');
    // checkered line
    const lineGeo=new THREE.PlaneGeometry(12.4,1.8,8,1);
    const c=document.createElement('canvas'); c.width=128; c.height=24; const ctx=c.getContext('2d');
    for(let x=0;x<16;x++){ for(let y=0;y<3;y++){ ctx.fillStyle=((x+y)%2)?'#f2efe8':'#1e1d18'; ctx.fillRect(x*8,y*8,8,8); } }
    const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
    const lineMat=new THREE.MeshBasicMaterial({map:tex, transparent:true});
    const line=new THREE.Mesh(lineGeo,lineMat);
    line.position.copy(f.p).addScaledVector(f.up,0.05);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1), f.tan.clone().setY(0).normalize());
    line.quaternion.copy(q);
    line.rotateX(-Math.PI/2);
    this.scene.add(line);
  }
  _makeBanner(frame, text, color){
    const group=new THREE.Group();
    const poleMat=new THREE.MeshLambertMaterial({color:0x8a7a66});
    const poleGeo=new THREE.CylinderGeometry(0.18,0.2,5.2,8);
    const leftPole=new THREE.Mesh(poleGeo,poleMat); leftPole.position.set(-7,2.6,0); leftPole.castShadow=true; group.add(leftPole);
    const rightPole=new THREE.Mesh(poleGeo,poleMat); rightPole.position.set(7,2.6,0); rightPole.castShadow=true; group.add(rightPole);
    // banner board
    const boardGeo=new THREE.BoxGeometry(14.2,1.2,0.18);
    const boardMat=new THREE.MeshLambertMaterial({color:0x2e3a2a});
    const board=new THREE.Mesh(boardGeo,boardMat); board.position.set(0,4.8,0); board.castShadow=true; group.add(board);
    // text canvas
    const cc=document.createElement('canvas'); cc.width=512; cc.height=96; const ctx=cc.getContext('2d');
    ctx.fillStyle='#2e3a2a'; ctx.fillRect(0,0,512,96);
    ctx.strokeStyle='#d9c48a'; ctx.lineWidth=6; ctx.strokeRect(8,8,496,80);
    ctx.fillStyle=color; ctx.font='bold 44px Georgia, serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(text,256,52);
    const tex=new THREE.CanvasTexture(cc); tex.colorSpace=THREE.SRGBColorSpace;
    const faceMat=new THREE.MeshBasicMaterial({map:tex});
    const face=new THREE.Mesh(new THREE.PlaneGeometry(13.4,1.0),faceMat);
    face.position.set(0,4.8,0.1); group.add(face);
    const face2=face.clone(); face2.position.set(0,4.8,-0.1); face2.rotation.y=Math.PI; group.add(face2);
    group.position.copy(frame.p);
    const yaw=Math.atan2(frame.tan.x, frame.tan.z);
    group.rotation.y=yaw;
    // lift by road height
    group.position.y = frame.p.y;
    this.scene.add(group);
  }

  /* ========================= SCENERY ========================= */
  _buildScenery(){
    const rng=mulberry32(2024);
    this.colliders=[];
    this.props=[];

    // add some big distant hills (visual only)
    this._buildDistantHills(rng);

    // place scenery along track
    const total=this.track.total;
    const step= this.lowFx ? 16 : 10;
    for(let d=10; d<total-20; d+=step){
      const t=d/total;
      const fr=this.track.frameAtT(t);
      const biome=biomeForT(t);
      // both sides
      for(const side of [-1,1]){
        const density = biome==='village'?0.45 : biome==='canyon'?0.5 : 0.75;
        if(rng()>density) continue;
        const offset = 9 + rng()*35;
        const pos = fr.p.clone().addScaledVector(fr.right, side*offset);
        pos.y = this._sampleGroundHeight(pos.x,pos.z,fr.p.y);
        const kindRoll=rng();
        if(biome==='village' && offset<18 && kindRoll<0.35){
          this._addHouse(pos, side, rng, t);
        } else if(biome==='canyon' && kindRoll<0.35){
          this._addRock(pos, rng, 1.0+ rng()*2.2, true);
        } else if(kindRoll<0.45){
          this._addTree(pos, rng, biome);
        } else if(kindRoll<0.7){
          this._addBush(pos, rng, biome);
        } else if(kindRoll<0.85){
          this._addGrassClump(pos, rng);
        } else {
          // small prop
          if(rng()<0.5) this._addFencePost(pos, fr, side, rng);
          else this._addRock(pos, rng, 0.5+rng()*0.9, rng()<0.3);
        }
      }

      // special placements per biome
      if(biome==='village' && Math.abs((d%60))<step){
        for(const side of [-1,1]){
          const pos=fr.p.clone().addScaledVector(fr.right, side*(7.5+rng()*1.5));
          pos.y=fr.p.y; this._addFence(pos, fr, side, rng);
        }
      }
      if(biome==='forest' && d%40<step){
        for(const side of [-1,1]){
          if(rng()<0.6){
            const pos=fr.p.clone().addScaledVector(fr.right, side*(8+rng()*6));
            pos.y=fr.p.y; this._addReflectorPost(pos, fr, side);
          }
        }
      }
      if(biome==='canyon' && d%25<step){
        const side=rng()<0.5?-1:1;
        const pos=fr.p.clone().addScaledVector(fr.right, side*(10+rng()*12));
        pos.y=this._sampleGroundHeight(pos.x,pos.z,fr.p.y);
        this._addRock(pos,rng,1.5+rng()*2.8,true);
      }
      if(biome==='lake' && d%30<step){
        for(const side of [-1,1]){
          if(rng()<0.5){
            const pos=fr.p.clone().addScaledVector(fr.right, side*(8+rng()*8));
            pos.y=this._sampleGroundHeight(pos.x,pos.z,fr.p.y);
            this._addReeds(pos,rng);
          }
        }
      }
    }

    // hay bales in farmland section
    for(let i=0;i<18;i++){
      const t=0.10 + rng()*0.12;
      const fr=this.track.frameAtT(t);
      const side=rng()<0.5?-1:1;
      const pos=fr.p.clone().addScaledVector(fr.right, side*(9+rng()*18)).addScaledVector(fr.tan,(rng()-0.5)*10);
      pos.y=this._sampleGroundHeight(pos.x,pos.z,fr.p.y);
      this._addHayBale(pos,rng);
    }

    // village cluster
    this._buildVillage(rng);

    // utility poles along some stretches
    for(let d=40; d<total-60; d+=55){
      const t=d/total;
      if(t>0.26 && t<0.38) continue; // skip dense village center
      const fr=this.track.frameAtT(t);
      const side=(Math.floor(d/55)%2===0)?1:-1;
      const pos=fr.p.clone().addScaledVector(fr.right, side*8.2);
      pos.y=this._sampleGroundHeight(pos.x,pos.z,fr.p.y);
      this._addUtilityPole(pos, fr, side);
    }

    // finish overlook and lakeside props
    this._buildLakeArea(rng);
  }

  _sampleGroundHeight(x,z,roadY){
    // gentle rolling hills away from road; roadY used as base bias
    const h = Math.sin(x*0.012)*1.6 + Math.cos(z*0.015)*1.4 + Math.sin((x+z)*0.008)*1.2;
    return roadY + h*0.5 - 0.3;
  }

  _addTree(pos, rng, biome){
    const group=new THREE.Group();
    const trunkH=1.6 + rng()*1.8;
    const trunkR=0.18 + rng()*0.12;
    const trunkGeo=new THREE.CylinderGeometry(trunkR*0.7,trunkR,trunkH,6);
    const trunkMat=new THREE.MeshLambertMaterial({color:0x6a4a2e});
    const trunk=new THREE.Mesh(trunkGeo,trunkMat);
    trunk.position.y=trunkH/2; trunk.castShadow=!this.lowFx; trunk.receiveShadow=true;
    group.add(trunk);
    const type = biome==='forest' ? (rng()<0.6?'conifer':'broad') : (rng()<0.35?'conifer':'broad');
    if(type==='conifer'){
      const layers=3;
      for(let i=0;i<layers;i++){
        const r=1.4 - i*0.28 + rng()*0.15;
        const h=1.4 - i*0.15;
        const cone=new THREE.Mesh(new THREE.ConeGeometry(r,h,7), new THREE.MeshLambertMaterial({color: i%2?0x365f35:0x2f5a2f}));
        cone.position.y=trunkH + 0.4 + i*0.85;
        cone.castShadow=!this.lowFx;
        group.add(cone);
      }
      this.colliders.push({x:pos.x,z:pos.z,radius:0.45,solid:true,kind:'tree',mesh:group,active:true});
    } else {
      const leafMat=new THREE.MeshLambertMaterial({color: pick(rng,[0x5f8a45,0x6d9a4a,0x4f7a3a,0x7a9a52])});
      for(let i=0;i<3;i++){
        const r=1.2+rng()*0.7;
        const blob=new THREE.Mesh(new THREE.SphereGeometry(r,7,6), leafMat);
        blob.position.set((rng()-0.5)*0.8, trunkH+1.2+rng()*1.0, (rng()-0.5)*0.8);
        blob.scale.y=0.8+rng()*0.25;
        blob.castShadow=!this.lowFx;
        group.add(blob);
      }
      this.colliders.push({x:pos.x,z:pos.z,radius:0.5,solid:true,kind:'tree',mesh:group,active:true});
    }
    group.position.copy(pos);
    group.rotation.y=rng()*Math.PI*2;
    const s=0.85+rng()*0.5; group.scale.setScalar(s);
    this.scene.add(group);
    this.props.push({type:'tree',group,sway:0.02+rng()*0.03,phase:rng()*TAU,baseRot:group.rotation.z});
  }

  _addBush(pos,rng,biome){
    const group=new THREE.Group();
    const n=2+Math.floor(rng()*3);
    const mat=new THREE.MeshLambertMaterial({color: pick(rng,[0x5a7a3e,0x6a8d4a,0x4f7038,0x7a8a4e])});
    for(let i=0;i<n;i++){
      const r=0.5+rng()*0.6;
      const m=new THREE.Mesh(new THREE.SphereGeometry(r,7,6), mat);
      m.position.set((rng()-0.5)*0.9,r*0.55,(rng()-0.5)*0.9);
      m.scale.y=0.7+rng()*0.2;
      m.castShadow=!this.lowFx;
      group.add(m);
    }
    group.position.copy(pos);
    this.scene.add(group);
    this.props.push({type:'bush',group,sway:0.06+rng()*0.05,phase:rng()*TAU,baseRot:0});
    this.colliders.push({x:pos.x,z:pos.z,radius:0.9,solid:false,kind:'bush',mesh:group,active:true,drag:0.55});
  }

  _addGrassClump(pos,rng){
    const group=new THREE.Group();
    const count=6+Math.floor(rng()*6);
    const mat=new THREE.MeshLambertMaterial({color:pick(rng,[0x7ea056,0x90b060,0x6f8f4d]), side:THREE.DoubleSide});
    for(let i=0;i<count;i++){
      const h=0.5+rng()*0.7;
      const w=0.08+rng()*0.06;
      const blade=new THREE.Mesh(new THREE.PlaneGeometry(w,h,1,2),mat);
      blade.position.set((rng()-0.5)*0.6,h/2,(rng()-0.5)*0.6);
      blade.rotation.y=rng()*Math.PI;
      blade.rotation.z=(rng()-0.5)*0.4;
      group.add(blade);
    }
    group.position.copy(pos);
    this.scene.add(group);
    this.props.push({type:'grass',group,sway:0.18+rng()*0.15,phase:rng()*TAU,baseRot:0});
  }

  _addRock(pos,rng,scale=1,solid=true){
    const geo=new THREE.DodecahedronGeometry(0.7*scale, 0);
    const mat=new THREE.MeshLambertMaterial({color:pick(rng,[0x8a8680,0x7a7770,0x968f86,0x6f6f6a])});
    const m=new THREE.Mesh(geo,mat);
    m.position.copy(pos);
    m.position.y += 0.35*scale;
    m.scale.set(1+rng()*0.6,0.6+rng()*0.5,1+rng()*0.5);
    m.rotation.set(rng()*2,rng()*2,rng()*2);
    m.castShadow=!this.lowFx; m.receiveShadow=true;
    this.scene.add(m);
    if(solid) this.colliders.push({x:pos.x,z:pos.z,radius:0.8*scale,solid:true,kind:'rock',mesh:m,active:true});
  }

  _addHayBale(pos,rng){
    const geo=new THREE.CylinderGeometry(0.7,0.7,1.5,10);
    const mat=new THREE.MeshLambertMaterial({color:0xd8bf6a});
    const m=new THREE.Mesh(geo,mat);
    m.rotation.z=Math.PI/2;
    m.position.copy(pos); m.position.y+=0.7;
    m.rotation.y=rng()*Math.PI;
    m.castShadow=!this.lowFx; m.receiveShadow=true;
    this.scene.add(m);
    this.colliders.push({x:pos.x,z:pos.z,radius:1.0,solid:false,kind:'hay',mesh:m,active:true,drag:0.4,movable:true,moveAmt:0});
  }

  _addFencePost(pos, fr, side, rng){
    const group=new THREE.Group();
    const post=new THREE.Mesh(new THREE.BoxGeometry(0.16,1.0,0.16), new THREE.MeshLambertMaterial({color:0x8a6a42}));
    post.position.y=0.5; post.castShadow=!this.lowFx; group.add(post);
    group.position.copy(pos); group.position.y=fr.p.y;
    this.scene.add(group);
    this.colliders.push({x:pos.x,z:pos.z,radius:0.25,solid:false,kind:'post',mesh:group,active:true,drag:0.2,movable:true,moveAmt:0});
  }
  _addFence(pos, fr, side, rng){
    // small fence segment along road
    const group=new THREE.Group();
    const mat=new THREE.MeshLambertMaterial({color:0xa8895a});
    for(let i=0;i<2;i++){
      const post=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.9,0.14), mat);
      post.position.set(i*1.2-0.6,0.45,0); group.add(post);
    }
    for(let y of [0.55,0.78]){
      const rail=new THREE.Mesh(new THREE.BoxGeometry(1.4,0.08,0.08), mat);
      rail.position.set(0,y,0); group.add(rail);
    }
    group.position.copy(pos); group.position.y=fr.p.y;
    const yaw=Math.atan2(fr.tan.x,fr.tan.z); group.rotation.y=yaw;
    this.scene.add(group);
    this.colliders.push({x:pos.x,z:pos.z,radius:0.8,solid:false,kind:'fence',mesh:group,active:true,drag:0.35,movable:true,moveAmt:0});
  }
  _addReflectorPost(pos, fr, side){
    const group=new THREE.Group();
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.9,6), new THREE.MeshLambertMaterial({color:0xd8d8d0}));
    post.position.y=0.45; group.add(post);
    const ref=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.2,0.06), new THREE.MeshLambertMaterial({color:side>0?0xff5a4a:0xffffff}));
    ref.position.y=0.85; group.add(ref);
    group.position.copy(pos); group.position.y=fr.p.y;
    this.scene.add(group);
    this.colliders.push({x:pos.x,z:pos.z,radius:0.2,solid:false,kind:'post',mesh:group,active:true,drag:0.1,movable:true,moveAmt:0});
  }

  _addUtilityPole(pos, fr, side){
    const group=new THREE.Group();
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.16,6.2,8), new THREE.MeshLambertMaterial({color:0x7a6a55}));
    pole.position.y=3.1; pole.castShadow=!this.lowFx; group.add(pole);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(2.4,0.14,0.14), new THREE.MeshLambertMaterial({color:0x6a5a48}));
    arm.position.y=5.5; group.add(arm);
    for(const x of [-1,0,1]){
      const ins=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,0.2,6), new THREE.MeshLambertMaterial({color:0x98a0a0}));
      ins.position.set(x*0.9,5.75,0); group.add(ins);
    }
    group.position.copy(pos); group.position.y=fr.p.y-0.1;
    const yaw=Math.atan2(fr.tan.x,fr.tan.z); group.rotation.y=yaw;
    this.scene.add(group);
    this.colliders.push({x:pos.x,z:pos.z,radius:0.28,solid:true,kind:'pole',mesh:group,active:true});
    // wire to next pole is visual-only added later (skip for simplicity/perf)
  }

  _addHouse(pos, side, rng, t){
    const group=new THREE.Group();
    const w=4.5+rng()*2.5;
    const d=3.8+rng()*2.0;
    const h=2.6+rng()*1.0;
    const wallMat=new THREE.MeshLambertMaterial({color:pick(rng,[0xefe6cf,0xf2e8d2,0xe9dcc2])});
    const trimMat=new THREE.MeshLambertMaterial({color:0x6a4a32});
    const roofMat=new THREE.MeshLambertMaterial({color:pick(rng,[0xa45a3a,0x8a4a32,0x7a5a4a])});
    const walls=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), wallMat);
    walls.position.y=h/2; walls.castShadow=!this.lowFx; walls.receiveShadow=true; group.add(walls);
    // roof
    const roofShape=new THREE.Shape();
    roofShape.moveTo(-w/2-0.2,0); roofShape.lineTo(0,h*0.65); roofShape.lineTo(w/2+0.2,0); roofShape.closePath();
    const roofGeo=new THREE.ExtrudeGeometry(roofShape,{depth:d+0.4,bevelEnabled:false});
    const roof=new THREE.Mesh(roofGeo,roofMat);
    roof.rotation.x=Math.PI/2;
    roof.position.set(0,h, (d+0.4)/2);
    roof.castShadow=!this.lowFx; group.add(roof);
    // timber beams
    for(const z of [-d/2+0.05,d/2-0.05]){
      const beamV=new THREE.Mesh(new THREE.BoxGeometry(0.18,h,0.1),trimMat); beamV.position.set(-w/4,h/2,z); group.add(beamV);
      const beamV2=beamV.clone(); beamV2.position.set(w/4,h/2,z); group.add(beamV2);
      const beamH=new THREE.Mesh(new THREE.BoxGeometry(w,0.16,0.1),trimMat); beamH.position.set(0,h*0.55,z); group.add(beamH);
      const beamD=new THREE.Mesh(new THREE.BoxGeometry(w*0.7,0.14,0.1),trimMat);
      beamD.position.set(0,h*0.78,z); beamD.rotation.z=(z>0?0.45:-0.45); group.add(beamD);
    }
    // door
    const door=new THREE.Mesh(new THREE.BoxGeometry(0.7,1.4,0.1), new THREE.MeshLambertMaterial({color:0x5a3f2a}));
    door.position.set(0,0.7,d/2+0.02); group.add(door);
    // windows
    const winMat=new THREE.MeshLambertMaterial({color:0x9fc4e8, emissive:0x445566, emissiveIntensity:0.1});
    for(const wx of [-w*0.25,w*0.25]){
      const win=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.7,0.1), winMat);
      win.position.set(wx,1.4,d/2+0.02); group.add(win);
      const win2=win.clone(); win2.position.z=-d/2-0.02; group.add(win2);
    }
    // chimney
    const chim=new THREE.Mesh(new THREE.BoxGeometry(0.7,1.5,0.7), new THREE.MeshLambertMaterial({color:0xb8a89a}));
    chim.position.set(w*0.2,h+0.8,-d*0.1); chim.castShadow=!this.lowFx; group.add(chim);

    group.position.copy(pos);
    // face roughly toward road
    const fr=this.track.frameAtT(t);
    const yaw=Math.atan2(fr.tan.x,fr.tan.z) + (side>0?Math.PI/2:-Math.PI/2);
    group.rotation.y=yaw;
    this.scene.add(group);
    this.colliders.push({x:pos.x,z:pos.z,radius:Math.max(w,d)*0.55,solid:true,kind:'building',mesh:group,active:true});
  }

  _buildVillage(rng){
    // church near village
    const t=0.30;
    const fr=this.track.frameAtT(t);
    const side=1;
    const pos=fr.p.clone().addScaledVector(fr.right, side*26).addScaledVector(fr.tan, 10);
    pos.y=this._sampleGroundHeight(pos.x,pos.z,fr.p.y);
    const g=new THREE.Group();
    const base=new THREE.Mesh(new THREE.BoxGeometry(5,5,7), new THREE.MeshLambertMaterial({color:0xeadfca}));
    base.position.y=2.5; base.castShadow=!this.lowFx; g.add(base);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(4.2,3.2,4), new THREE.MeshLambertMaterial({color:0x7a5a48}));
    roof.position.y=6.6; roof.rotation.y=Math.PI/4; roof.castShadow=!this.lowFx; g.add(roof);
    const tower=new THREE.Mesh(new THREE.BoxGeometry(2.2,8.5,2.2), new THREE.MeshLambertMaterial({color:0xe6dcc5}));
    tower.position.set(0,4.25,2.8); tower.castShadow=!this.lowFx; g.add(tower);
    const spire=new THREE.Mesh(new THREE.ConeGeometry(1.7,4.2,8), new THREE.MeshLambertMaterial({color:0x6a6a6a}));
    spire.position.set(0,10.6,2.8); spire.castShadow=!this.lowFx; g.add(spire);
    // door/window
    const door=new THREE.Mesh(new THREE.BoxGeometry(1.0,2.0,0.1), new THREE.MeshLambertMaterial({color:0x5a3f2a}));
    door.position.set(0,1.0,-3.52); g.add(door);
    g.position.copy(pos);
    const yaw=Math.atan2(fr.tan.x,fr.tan.z)+Math.PI/2;
    g.rotation.y=yaw;
    this.scene.add(g);
    this.colliders.push({x:pos.x,z:pos.z,radius:4.2,solid:true,kind:'building',mesh:g,active:true});

    // a few extra houses
    for(let i=0;i<6;i++){
      const tt=0.25 + rng()*0.12;
      const fr2=this.track.frameAtT(tt);
      const s = (i%2===0)?-1:1;
      const p=fr2.p.clone().addScaledVector(fr2.right, s*(16+rng()*16)).addScaledVector(fr2.tan,(rng()-0.5)*25);
      p.y=this._sampleGroundHeight(p.x,p.z,fr2.p.y);
      this._addHouse(p,s,rng,tt);
    }
    // barn/silo
    const t2=0.14; const fr3=this.track.frameAtT(t2);
    const barnPos=fr3.p.clone().addScaledVector(fr3.right, -28).addScaledVector(fr3.tan,5);
    barnPos.y=this._sampleGroundHeight(barnPos.x,barnPos.z,fr3.p.y);
    this._addBarn(barnPos,fr3,rng);
  }

  _addBarn(pos,fr,rng){
    const g=new THREE.Group();
    const barn=new THREE.Mesh(new THREE.BoxGeometry(7,4.2,5.5), new THREE.MeshLambertMaterial({color:0xa44a3a}));
    barn.position.y=2.1; barn.castShadow=!this.lowFx; g.add(barn);
    const roofShape=new THREE.Shape();
    roofShape.moveTo(-3.8,0); roofShape.lineTo(0,2.2); roofShape.lineTo(3.8,0); roofShape.closePath();
    const roofGeo=new THREE.ExtrudeGeometry(roofShape,{depth:5.8,bevelEnabled:false});
    const roof=new THREE.Mesh(roofGeo,new THREE.MeshLambertMaterial({color:0x6a4a3a}));
    roof.rotation.x=Math.PI/2; roof.position.set(0,4.2,2.9); roof.castShadow=!this.lowFx; g.add(roof);
    const silo=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,5.5,10), new THREE.MeshLambertMaterial({color:0xc8c2b8}));
    silo.position.set(4.8,2.75,0); silo.castShadow=!this.lowFx; g.add(silo);
    const siloTop=new THREE.Mesh(new THREE.SphereGeometry(1.2,10,8,0,Math.PI*2,0,Math.PI/2), new THREE.MeshLambertMaterial({color:0xb0aaa0}));
    siloTop.position.set(4.8,5.5,0); g.add(siloTop);
    g.position.copy(pos); g.rotation.y=Math.atan2(fr.tan.x,fr.tan.z)+Math.PI/2;
    this.scene.add(g);
    this.colliders.push({x:pos.x,z:pos.z,radius:5.0,solid:true,kind:'building',mesh:g,active:true});
  }

  _buildDistantHills(rng){
    const mat1=new THREE.MeshLambertMaterial({color:0x8aa07a});
    const mat2=new THREE.MeshLambertMaterial({color:0x9ab08a});
    const mat3=new THREE.MeshLambertMaterial({color:0x748a6a});
    for(let i=0;i<14;i++){
      const r=70+rng()*120;
      const h=25+rng()*45;
      const geo=new THREE.ConeGeometry(r, h, 7);
      const m=new THREE.Mesh(geo, i%3===0?mat1:i%3===1?mat2:mat3);
      const a=rng()*Math.PI*2;
      const dist=260+rng()*260;
      m.position.set(Math.cos(a)*dist + 900, h/2 - 8, Math.sin(a)*dist - 250);
      m.scale.x=1+rng()*0.8;
      this.scene.add(m);
    }
  }

  _addReeds(pos,rng){
    const group=new THREE.Group();
    const mat=new THREE.MeshLambertMaterial({color:0x7f9a5a, side:THREE.DoubleSide});
    for(let i=0;i<10;i++){
      const h=0.9+rng()*0.9;
      const blade=new THREE.Mesh(new THREE.PlaneGeometry(0.07,h,1,2),mat);
      blade.position.set((rng()-0.5)*0.8,h/2,(rng()-0.5)*0.8);
      blade.rotation.y=rng()*Math.PI;
      group.add(blade);
      if(rng()<0.4){
        const top=new THREE.Mesh(new THREE.CylinderGeometry(0.04,0.04,0.18,5), new THREE.MeshLambertMaterial({color:0x7a5a3a}));
        top.position.set(blade.position.x,h+0.05,blade.position.z);
        group.add(top);
      }
    }
    group.position.copy(pos);
    this.scene.add(group);
    this.props.push({type:'reeds',group,sway:0.22+rng()*0.18,phase:rng()*TAU,baseRot:0});
  }

  _buildLakeArea(rng){
    // jetty near lake
    const t=0.84;
    const fr=this.track.frameAtT(t);
    const jettyPos=fr.p.clone().addScaledVector(fr.right, 28).addScaledVector(fr.tan, 10);
    jettyPos.y=0.35;
    const g=new THREE.Group();
    const deck=new THREE.Mesh(new THREE.BoxGeometry(2.4,0.2,6), new THREE.MeshLambertMaterial({color:0x8a6a4a}));
    deck.position.y=0.5; deck.castShadow=!this.lowFx; g.add(deck);
    for(const x of [-0.9,0.9]){
      for(const z of [-2.5,0,2.5]){
        const p=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.08,1.2,6), new THREE.MeshLambertMaterial({color:0x6a5238}));
        p.position.set(x, -0.1, z); g.add(p);
      }
    }
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,1.6,6), new THREE.MeshLambertMaterial({color:0x7a6248}));
    post.position.set(0.8,1.1,-2.6); g.add(post);
    g.position.copy(jettyPos);
    g.rotation.y = Math.atan2(fr.tan.x,fr.tan.z) + Math.PI/2;
    this.scene.add(g);

    // small boat
    const boat=new THREE.Group();
    const hull=new THREE.Mesh(new THREE.BoxGeometry(1.4,0.5,3.2), new THREE.MeshLambertMaterial({color:0xc45a3a}));
    hull.position.y=0.35; hull.scale.y=0.7; boat.add(hull);
    const inner=new THREE.Mesh(new THREE.BoxGeometry(1.0,0.35,2.5), new THREE.MeshLambertMaterial({color:0xd8c9a3}));
    inner.position.y=0.48; boat.add(inner);
    boat.position.set(jettyPos.x+4,0.35,jettyPos.z+2);
    boat.rotation.y=0.4;
    this.scene.add(boat);

    // overlook at finish
    const tf=0.992;
    const ff=this.track.frameAtT(tf);
    const viewPos=ff.p.clone().addScaledVector(ff.right, 12).addScaledVector(ff.tan, 18);
    viewPos.y=this._sampleGroundHeight(viewPos.x,viewPos.z,ff.p.y);
    const ov=new THREE.Group();
    const platform=new THREE.Mesh(new THREE.BoxGeometry(6,0.4,4), new THREE.MeshLambertMaterial({color:0xb8a88a}));
    platform.position.y=0.2; platform.receiveShadow=true; platform.castShadow=!this.lowFx; ov.add(platform);
    for(const [x,z] of [[-2.6,-1.7],[2.6,-1.7],[-2.6,1.7],[2.6,1.7]]){
      const rail=new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,1.1,6), new THREE.MeshLambertMaterial({color:0x8a6a4a}));
      rail.position.set(x,0.75,z); ov.add(rail);
    }
    for(const z of [-1.7,1.7]){
      const bar=new THREE.Mesh(new THREE.BoxGeometry(5.3,0.08,0.08), new THREE.MeshLambertMaterial({color:0x8a6a4a}));
      bar.position.set(0,1.1,z); ov.add(bar);
    }
    const sign=new THREE.Mesh(new THREE.BoxGeometry(1.8,0.9,0.1), new THREE.MeshLambertMaterial({color:0x5a6a42}));
    sign.position.set(0,1.4,1.9); ov.add(sign);
    // sign text
    const sc=document.createElement('canvas'); sc.width=256; sc.height=128; const sctx=sc.getContext('2d');
    sctx.fillStyle='#5a6a42'; sctx.fillRect(0,0,256,128);
    sctx.strokeStyle='#f2e6c8'; sctx.lineWidth=6; sctx.strokeRect(10,10,236,108);
    sctx.fillStyle='#f6ecd0'; sctx.font='bold 28px Georgia'; sctx.textAlign='center'; sctx.textBaseline='middle';
    sctx.fillText('BELVÉDÈRE',128,48); sctx.font='18px Georgia'; sctx.fillText('Lac du Miroir',128,82);
    const stex=new THREE.CanvasTexture(sc); stex.colorSpace=THREE.SRGBColorSpace;
    const sface=new THREE.Mesh(new THREE.PlaneGeometry(1.7,0.8), new THREE.MeshBasicMaterial({map:stex}));
    sface.position.set(0,1.4,1.96); ov.add(sface);
    ov.position.copy(viewPos);
    ov.rotation.y=Math.atan2(ff.tan.x,ff.tan.z) + Math.PI*0.8;
    this.scene.add(ov);
    // add a few trees behind overlook
    for(let i=0;i<8;i++){
      const p=viewPos.clone().add(new THREE.Vector3((rng()-0.5)*20,0,(rng()-0.5)*20));
      p.y=this._sampleGroundHeight(p.x,p.z,ff.p.y);
      this._addTree(p,rng,'lake');
    }
  }

  /* ========================= CARS ========================= */
  _buildCars(){
    // create player car and AI cars
    this.carGroup = new THREE.Group();
    this.scene.add(this.carGroup);
  }

  _makeCarMesh(spec, liveryColor){
    const group=new THREE.Group();
    group.name=spec.id;
    const color=new THREE.Color(liveryColor||spec.color);
    const accent=new THREE.Color(spec.accent);
    const paintMat=new THREE.MeshPhysicalMaterial({color, metalness:0.45, roughness:0.35, clearcoat:0.25, clearcoatRoughness:0.4});
    const paintDark=new THREE.MeshPhysicalMaterial({color:color.clone().multiplyScalar(0.72), metalness:0.35, roughness:0.42});
    const glassMat=new THREE.MeshPhysicalMaterial({color:0x9fd3ea, metalness:0.1, roughness:0.05, transparent:true, opacity:0.45, side:THREE.DoubleSide});
    const chromeMat=new THREE.MeshStandardMaterial({color:0xd8d8d0, metalness:0.9, roughness:0.18});
    const blackMat=new THREE.MeshStandardMaterial({color:0x1a1a1a, metalness:0.2, roughness:0.7});
    const rubberMat=new THREE.MeshStandardMaterial({color:0x1b1b1b, metalness:0.05, roughness:0.95});
    const lightMat=new THREE.MeshStandardMaterial({color:0xfff6c8, emissive:0xfff2b0, emissiveIntensity:0.7});
    const tailMat=new THREE.MeshStandardMaterial({color:0xd83a2a, emissive:0xd02010, emissiveIntensity:0.6});
    const interiorMat=new THREE.MeshLambertMaterial({color:0x3a2e24});

    const L=spec.length, W=spec.width, H=spec.height, WB=spec.wheelBase, r=spec.wheelR, w=spec.wheelW;
    const bodyY = r + 0.18;

    // Common helper: box with position/scale
    const addBox=(sx,sy,sz,mat,px,py,pz,rx=0,ry=0,rz=0)=>{
      const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat);
      m.position.set(px,py,pz); m.rotation.set(rx,ry,rz);
      m.castShadow=!this.lowFx; m.receiveShadow=true; group.add(m); return m;
    };
    const addCyl=(rt,rb,h,seg,mat,px,py,pz,rx=0,ry=0,rz=0)=>{
      const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat);
      m.position.set(px,py,pz); m.rotation.set(rx,ry,rz);
      m.castShadow=!this.lowFx; group.add(m); return m;
    };

    // Base chassis / lower body
    const baseH = H*0.32;
    const base = addBox(L*0.96, baseH, W*0.92, paintMat, 0, bodyY + baseH/2, 0);
    // rounded nose
    const nose = addBox(L*0.22, baseH*0.85, W*0.86, paintMat, L*0.36, bodyY + baseH*0.5, 0);
    // tail
    const tail = addBox(L*0.22, baseH*0.9, W*0.88, paintMat, -L*0.36, bodyY + baseH*0.52, 0);

    // wheel arches (visual)
    const archMat=paintDark;
    const archGeo=new THREE.BoxGeometry(r*2.2, r*1.2, w*1.6);
    const archPositions=[
      [ WB/2, bodyY + r*0.55,  W/2 - w*0.2],
      [ WB/2, bodyY + r*0.55, -W/2 + w*0.2],
      [-WB/2, bodyY + r*0.55,  W/2 - w*0.2],
      [-WB/2, bodyY + r*0.55, -W/2 + w*0.2],
    ];
    archPositions.forEach(p=>{
      const a=new THREE.Mesh(archGeo,archMat); a.position.set(p[0],p[1],p[2]); a.castShadow=!this.lowFx; group.add(a);
    });

    // cabin / roof depending on type
    const cabinY = bodyY + baseH;
    if(spec.body === 'roadster'){
      // open cockpit
      const cowl = addBox(L*0.28, H*0.22, W*0.82, paintMat, -L*0.05, cabinY + H*0.11, 0);
      // windscreen frame
      const ws = addBox(L*0.04, H*0.28, W*0.72, chromeMat, L*0.08, cabinY + H*0.28, 0, 0,0,-0.35);
      const wsGlass = addBox(L*0.02, H*0.24, W*0.66, glassMat, L*0.085, cabinY + H*0.28, 0, 0,0,-0.35);
      // interior tub
      const tub = addBox(L*0.32, H*0.18, W*0.62, interiorMat, -L*0.08, cabinY + H*0.09, 0);
      // seats
      for(const sz of [-W*0.16, W*0.16]){
        const seatBase=addBox(0.45,0.12,0.38,interiorMat,-L*0.14,cabinY+H*0.18,sz);
        const seatBack=addBox(0.12,0.38,0.36,interiorMat,-L*0.30,cabinY+H*0.35,sz,-0.15,0,0);
      }
      // roll hoops
      for(const sz of [-W*0.2,W*0.2]){
        const hoop=new THREE.Mesh(new THREE.TorusGeometry(0.18,0.04,8,12,Math.PI), chromeMat);
        hoop.position.set(-L*0.24,cabinY+H*0.22,sz); hoop.rotation.y=Math.PI/2; group.add(hoop);
      }
      // rear deck
      addBox(L*0.28,H*0.12,W*0.8,paintMat,-L*0.28,cabinY+H*0.06,0);
    } else {
      // closed cabin
      const cabinL = L*(spec.body==='gt'?0.42:0.36);
      const cabinW = W*0.78;
      const cabinH = H*0.46;
      const cabinX = spec.body==='gt' ? -L*0.05 : -L*0.08;
      // cabin shell (lower)
      addBox(cabinL, cabinH*0.45, cabinW, paintMat, cabinX, cabinY + cabinH*0.22, 0);
      // roof
      const roofL = cabinL*0.72;
      const roofW = cabinW*0.86;
      const roofH = cabinH*0.22;
      addBox(roofL, roofH, roofW, paintMat, cabinX - cabinL*0.05, cabinY + cabinH*0.52, 0);
      // pillars / glass approximation using boxes
      // windshield
      const ws = addBox(cabinL*0.18, cabinH*0.45, cabinW*0.88, glassMat, cabinX + cabinL*0.28, cabinY + cabinH*0.38, 0, 0,0,-0.55);
      // rear window
      const rw = addBox(cabinL*0.16, cabinH*0.38, cabinW*0.84, glassMat, cabinX - cabinL*0.32, cabinY + cabinH*0.36, 0, 0,0,0.6);
      // side windows left/right
      for(const sz of [1,-1]){
        const sideW = addBox(cabinL*0.42, cabinH*0.30, 0.04, glassMat, cabinX - cabinL*0.02, cabinY + cabinH*0.40, sz*cabinW*0.45);
        // pillars
        const pA=addBox(0.1,cabinH*0.42,0.1,paintDark,cabinX + cabinL*0.20,cabinY + cabinH*0.34,sz*cabinW*0.42,0,0,-0.35);
        const pC=addBox(0.1,cabinH*0.38,0.1,paintDark,cabinX - cabinL*0.28,cabinY + cabinH*0.32,sz*cabinW*0.42,0,0,0.35);
      }
      // interior hint
      addBox(cabinL*0.65, cabinH*0.18, cabinW*0.75, interiorMat, cabinX-cabinL*0.05, cabinY + cabinH*0.16, 0);
      // seats
      for(const sz of [-W*0.17, W*0.17]){
        addBox(0.42,0.12,0.36,interiorMat,cabinX-0.05,cabinY+cabinH*0.2,sz);
        addBox(0.10,0.34,0.34,interiorMat,cabinX-0.22,cabinY+cabinH*0.36,sz,-0.12,0,0);
      }
    }
    // body-specific details
    if(spec.body==='coupe' || spec.body==='ducktail' || spec.body==='whaletail'){
      // rear engine vents / deck
      addBox(L*0.22,H*0.08,W*0.7,paintDark,-L*0.22,cabinY+H*0.08,0);
      // round headlights
      for(const sz of [-W*0.28,W*0.28]){
        const lamp=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.16,0.08,12), lightMat);
        lamp.rotation.z=Math.PI/2; lamp.position.set(L*0.47, bodyY+baseH*0.55, sz); group.add(lamp);
        const ring=new THREE.Mesh(new THREE.TorusGeometry(0.16,0.03,8,16), chromeMat);
        ring.position.set(L*0.51, bodyY+baseH*0.55, sz); ring.rotation.y=Math.PI/2; group.add(ring);
      }
    }
    if(spec.body==='roadster'){
      for(const sz of [-W*0.26,W*0.26]){
        const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.15,10,8), lightMat);
        lamp.position.set(L*0.48, bodyY+baseH*0.65, sz); group.add(lamp);
      }
    }
    if(spec.body==='rally'){
      // box flares
      for(const [x,z] of [[WB/2,W/2], [WB/2,-W/2], [-WB/2,W/2], [-WB/2,-W/2]]){
        addBox(r*2.1, r*1.0, 0.18, paintDark, x, bodyY+r*0.45, z*0.98);
      }
      // rally lights
      for(let i=-1;i<=1;i++){
        const lamp=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.11,0.08,10), lightMat);
        lamp.rotation.z=Math.PI/2; lamp.position.set(L*0.48, bodyY+baseH*0.95, i*0.22); group.add(lamp);
      }
      // rear spoiler
      addBox(0.12,0.45, W*0.9, paintDark, -L*0.45, cabinY+H*0.45, 0);
      addBox(L*0.16,0.06,W*0.95, paintMat, -L*0.48, cabinY+H*0.62, 0, 0,0,0.1);
      // mud flaps
      for(const sz of [-W*0.42,W*0.42]){
        addBox(0.18,0.25,0.05, rubberMat, -WB/2-0.35, bodyY+0.15, sz);
      }
    }
    if(spec.body==='ducktail'){
      // ducktail spoiler
      addBox(L*0.14,0.08,W*0.86, paintDark, -L*0.48, cabinY+H*0.2, 0, -0.25,0,0);
      addBox(L*0.06,0.2,W*0.8, paintDark, -L*0.44, cabinY+H*0.12, 0);
    }
    if(spec.body==='whaletail'){
      // whale tail
      addBox(L*0.16,0.1,W*0.95, paintMat, -L*0.48, cabinY+H*0.58, 0, 0.18,0,0);
      addBox(0.08,0.42,W*0.9, paintDark, -L*0.42, cabinY+H*0.38, 0);
      // wide hips
      addBox(L*0.35,H*0.18,W*1.02, paintDark, -L*0.22, bodyY+baseH*0.45, 0);
    }
    if(spec.body==='gt'){
      // modern integrated lights
      for(const sz of [-W*0.3,W*0.3]){
        addBox(0.08,0.12,0.5, lightMat, L*0.49, bodyY+baseH*0.55, sz);
        addBox(0.08,0.12,0.5, tailMat, -L*0.49, bodyY+baseH*0.55, sz);
      }
      // grille
      addBox(0.06,0.22,W*0.35, blackMat, L*0.49, bodyY+baseH*0.35, 0);
    }

    // common bumpers / trim
    const bumperF = addBox(0.18,0.16,W*0.95, spec.body==='gt'?paintDark:chromeMat, L*0.49, bodyY+0.18, 0);
    const bumperR = addBox(0.18,0.16,W*0.95, spec.body==='gt'?paintDark:chromeMat, -L*0.49, bodyY+0.18, 0);

    // taillights (generic if not gt)
    if(spec.body!=='gt'){
      for(const sz of [-W*0.28,W*0.28]){
        const tl=new THREE.Mesh(new THREE.BoxGeometry(0.06,0.1,0.34), tailMat);
        tl.position.set(-L*0.49, bodyY+baseH*0.55, sz); group.add(tl);
      }
    }
    // exhausts
    const exCount = (spec.body==='turbin'||spec.body==='whaletail'||spec.id==='turbin')?2: (spec.body==='rally'?1:2);
    for(let i=0;i<exCount;i++){
      const sz=(i-(exCount-1)/2)*0.28;
      const ex=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,0.28,8), chromeMat);
      ex.rotation.z=Math.PI/2; ex.position.set(-L*0.52, bodyY+0.14, sz + (spec.body==='rally'?W*0.25:0));
      group.add(ex);
    }
    // mirrors
    for(const sz of [-1,1]){
      const arm=addBox(0.18,0.04,0.08, paintDark, L*0.08, cabinY + H*0.28, sz*W*0.46);
      const mir=addBox(0.08,0.1,0.16, paintDark, L*0.14, cabinY + H*0.28, sz*(W*0.52));
    }
    // door lines (subtle)
    for(const sz of [-1,1]){
      const line=addBox(L*0.35,0.02,0.01, paintDark, -L*0.02, bodyY+baseH*0.65, sz*W*0.465);
    }
    // number roundel
    const roundelCanvas=document.createElement('canvas'); roundelCanvas.width=64; roundelCanvas.height=64;
    const rctx=roundelCanvas.getContext('2d');
    rctx.fillStyle='#f4ecd8'; rctx.beginPath(); rctx.arc(32,32,30,0,TAU); rctx.fill();
    rctx.strokeStyle='#1e1d18'; rctx.lineWidth=4; rctx.stroke();
    rctx.fillStyle='#1e1d18'; rctx.font='bold 28px Georgia'; rctx.textAlign='center'; rctx.textBaseline='middle';
    rctx.fillText(String(spec.raceNumber||7),32,34);
    const rtex=new THREE.CanvasTexture(roundelCanvas); rtex.colorSpace=THREE.SRGBColorSpace;
    const rmat=new THREE.MeshBasicMaterial({map:rtex});
    const roundel=new THREE.Mesh(new THREE.CircleGeometry(0.22,18), rmat);
    roundel.position.set(0, cabinY + (spec.body==='roadster'?H*0.12:H*0.18), W*0.47);
    roundel.rotation.y=Math.PI/2; group.add(roundel);
    const roundel2=roundel.clone(); roundel2.position.z=-W*0.47; roundel2.rotation.y=-Math.PI/2; group.add(roundel2);

    // Wheels
    const wheels=[];
    const wheelGeo=new THREE.CylinderGeometry(r,r,w,18);
    const rimGeo=new THREE.CylinderGeometry(r*0.62,r*0.62,w+0.02,12);
    const hubGeo=new THREE.CylinderGeometry(r*0.22,r*0.22,w+0.04,10);
    const wheelPositions=[
      {name:'FL', x: WB/2, z:  W/2 - w*0.05, front:true, left:true},
      {name:'FR', x: WB/2, z: -W/2 + w*0.05, front:true, left:false},
      {name:'RL', x:-WB/2, z:  W/2 - w*0.05, front:false,left:true},
      {name:'RR', x:-WB/2, z: -W/2 + w*0.05, front:false,left:false},
    ];
    wheelPositions.forEach(wp=>{
      const wg=new THREE.Group(); // steering pivot (yaw)
      const spinG=new THREE.Group(); // rolling
      // tire - cylinder axis along Y by default; rotate so axle runs along Z (left-right)
      const tire=new THREE.Mesh(wheelGeo, rubberMat);
      tire.rotation.x=Math.PI/2;
      tire.castShadow=!this.lowFx; spinG.add(tire);
      // rim
      const rim=new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({color:0xd0cdc4, metalness:0.85, roughness:0.25}));
      rim.rotation.x=Math.PI/2; spinG.add(rim);
      // hub
      const hub=new THREE.Mesh(hubGeo, chromeMat);
      hub.rotation.x=Math.PI/2; spinG.add(hub);
      // spokes as discs/boxes in wheel plane
      for(let i=0;i<5;i++){
        const sg=new THREE.Group();
        sg.rotation.x=Math.PI/2;
        const sp=new THREE.Mesh(new THREE.BoxGeometry(r*0.85,0.07,0.05), new THREE.MeshStandardMaterial({color:0xc8c4bc, metalness:0.8, roughness:0.28}));
        sp.rotation.y = (i/5)*Math.PI;
        sg.add(sp);
        spinG.add(sg);
      }
      // tread detail ring
      const tread=new THREE.Mesh(new THREE.TorusGeometry(r*0.98,0.03,6,18), new THREE.MeshStandardMaterial({color:0x2a2a2a,metalness:0.1,roughness:0.9}));
      tread.rotation.y=Math.PI/2;
      spinG.add(tread);
      wg.add(spinG);
      wg.position.set(wp.x, r, wp.z);
      group.add(wg);
      wheels.push({mesh:wg, spin:spinG, ...wp, radius:r});
    });

    // shadow blob
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(L*0.9,W*0.9), new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.22,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2; shadow.position.y=0.02; group.add(shadow);

    // bounding radius
    group.userData = {spec, wheels, shadow, bodyY};
    // orient so car faces +X (forward)
    // Our geometry is built along X: nose at +X. Good.
    return group;
  }

  /* ========================= UI ========================= */
  _buildUI(){
    this.app.innerHTML = `
      <div id="ui">
        <div id="menu" class="screen active">
          <div class="brand">
            <div class="eyebrow">A Grand Touring Road Race</div>
            <h1>Route <span>2000</span></h1>
            <div class="tag">Normandie • Forest • Village • Lake</div>
          </div>
          <div class="menu-main">
            <div class="panel garage">
              <div class="panel-title">Garage <span class="rule"></span></div>
              <div class="car-cards" id="carCards"></div>
              <div class="controls-help" style="margin-top:14px">
                <b>Drive:</b> W/↑ throttle · S/↓ brake · A/D or ←/→ steer · Space handbrake · C camera · R reset · M mute · Esc pause
                <br><b>Mobile:</b> on-screen steering, brake, throttle & handbrake. Tap sound/camera/reset icons.
              </div>
            </div>
            <div class="panel setup">
              <div class="panel-title">Car &amp; Setup <span class="rule"></span></div>
              <div id="carDetailName" style="font-size:26px;color:#fff6d8;"></div>
              <div id="carDetailEra" style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#d8c9a3;margin-top:-6px;"></div>
              <div class="desc-box" id="carDesc"></div>
              <div id="carStats"></div>
              <div>
                <div style="font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--sand);margin-bottom:8px;">Difficulty</div>
                <div class="diff-row" id="diffRow">
                  <button class="diff-btn" data-diff="rookie">Rookie</button>
                  <button class="diff-btn selected" data-diff="club">Club</button>
                  <button class="diff-btn" data-diff="pro">Pro</button>
                </div>
              </div>
              <div class="best-line" id="bestLine"></div>
              <div class="actions">
                <button class="btn-primary" id="startBtn">Start Race</button>
                <button class="btn-secondary" id="muteBtnMenu">Sound: On</button>
              </div>
            </div>
          </div>
          <div class="menu-foot">A fictional road race. No real brands, no network, no installs. Built for the joy of driving.</div>
        </div>

        <div id="hud" class="screen">
          <div class="hud-top">
            <div class="hud-box hud-left">
              <div class="race-name">Route 2000</div>
              <div class="section-name" id="hudSection">Forest Gate</div>
            </div>
            <div class="hud-box hud-center">
              <div class="pos" id="hudPos">1st <small>/ 4</small></div>
              <div class="time" id="hudTime">0:00.00 · Best --:--.--</div>
            </div>
            <div class="hud-box hud-right">
              <div class="speed"><span id="hudSpeed">0</span><small>KM/H</small></div>
              <div class="gear" id="hudGear">N · 0 RPM</div>
              <div class="tacho"><i id="hudTacho"></i></div>
            </div>
          </div>
          <div class="hud-msg" id="hudMsg" style="display:none"></div>
          <div class="hud-bottom">
            <div class="progress-wrap hud-box">
              <div class="progress-label"><span id="hudProgressLabel">Route progress</span><span id="hudProgressPct">0%</span></div>
              <div class="progress"><i id="hudProgress"></i></div>
            </div>
            <canvas id="minimap" width="220" height="220"></canvas>
          </div>
        </div>

        <div id="touch">
          <div class="steer-indicator"></div>
          <div class="steer-label" id="sl">STEER</div>
          <div class="steer-label" id="sr"></div>
          <div id="steer-left" class="touch-zone"></div>
          <div id="steer-right" class="touch-zone"></div>
          <div id="btn-brake" class="touch-zone touch-btn">BRAKE</div>
          <div id="btn-gas" class="touch-zone touch-btn">GAS</div>
          <div id="btn-handbrake" class="touch-zone touch-btn">HANDBRAKE</div>
          <div id="touch-top">
            <div class="mini-btn touch-zone" id="tCam">CAM</div>
            <div class="mini-btn touch-zone" id="tReset">RST</div>
            <div class="mini-btn touch-zone" id="tSound">SND</div>
            <div class="mini-btn touch-zone" id="tPause">II</div>
          </div>
          <div id="rotateHint">Tip: landscape gives a wider view</div>
        </div>

        <div id="countdown" class="screen">
          <div>
            <div id="countNum">3</div>
            <div id="countSub">Get Ready</div>
          </div>
        </div>

        <div id="pause" class="screen">
          <div class="overlay-panel">
            <h2>Paused</h2>
            <p>The road can wait a moment.</p>
            <div class="overlay-actions">
              <button class="btn-primary" id="resumeBtn">Resume</button>
              <button class="btn-secondary" id="restartBtn">Restart Race</button>
              <button class="btn-secondary" id="garageBtn">Garage</button>
            </div>
          </div>
        </div>

        <div id="results" class="screen">
          <div class="overlay-panel">
            <h2 id="resultsTitle">Finish</h2>
            <p id="resultsSub">A fine run through Normandie.</p>
            <div id="resultsRows"></div>
            <div class="overlay-actions" style="margin-top:16px;justify-content:flex-start;">
              <button class="btn-primary" id="againBtn">Race Again</button>
              <button class="btn-secondary" id="resultsGarageBtn">Garage</button>
            </div>
          </div>
        </div>

        <div id="errorOverlay" class="screen">
          <div class="overlay-panel">
            <h2>Can't start 3D view</h2>
            <p></p>
            <div class="overlay-actions">
              <button class="btn-secondary" id="errorReload">Reload</button>
            </div>
          </div>
        </div>

        <div id="toast"></div>
        <noscript><div id="noscript">Route 2000 needs JavaScript enabled.</div></noscript>
      </div>
    `;

    // build car cards
    const cards=document.getElementById('carCards');
    cards.innerHTML='';
    CARS.forEach((car,i)=>{
      const el=document.createElement('div');
      el.className='car-card'+(i===this.selectedCar?' selected':'');
      el.dataset.index=i;
      el.innerHTML=`<div class="car-name">${car.name}</div>
        <div class="car-era">${car.year} · ${car.era}</div>
        <div class="car-desc">${car.desc}</div>
        <div class="mini-stats">
          <span class="pill">SPD ${car.topSpeed}</span>
          <span class="pill">ACC ${car.accel.toFixed(1)}</span>
          <span class="pill">GRIP ${car.grip.toFixed(1)}</span>
        </div>`;
      el.addEventListener('click',()=>{ this.audio.resume(); this.audio.uiClick(); this.selectCar(i); });
      cards.appendChild(el);
    });
  }

  _applySettingsToUI(){
    this.selectCar(this.selectedCar,false);
    this.setDifficulty(this.difficulty,false);
    this._updateMuteButtons();
  }
  _updateMuteButtons(){
    const t=this.audio.muted?'Sound: Off':'Sound: On';
    const b=document.getElementById('muteBtnMenu'); if(b) b.textContent=t;
    const tb=document.getElementById('tSound'); if(tb) tb.textContent=this.audio.muted?'OFF':'SND';
  }

  selectCar(index,save=true){
    this.selectedCar=clamp(index,0,CARS.length-1);
    document.querySelectorAll('.car-card').forEach((el,i)=>el.classList.toggle('selected',i===this.selectedCar));
    const car=CARS[this.selectedCar];
    document.getElementById('carDetailName').textContent=car.name;
    document.getElementById('carDetailEra').textContent=`${car.year} · ${car.era}`;
    document.getElementById('carDesc').textContent=car.desc;
    const stats=document.getElementById('carStats');
    const rows=[['Top speed',car.topSpeed,65],['Acceleration',car.accel,10],['Grip',car.grip,10],['Weight',10-(car.mass-900)/120,10]];
    stats.innerHTML=rows.map(([label,val,max])=>{
      const pct=clamp((val/max)*100,5,100);
      const shown=label==='Weight'? (val>7?'Light':val>5?'Medium':'Heavy') : (label==='Top speed'?Math.round(val)+' km/h':val.toFixed(1));
      return `<div class="stat-row"><label>${label}</label><div class="bar"><i style="width:${pct}%"></i></div><div class="val">${shown}</div></div>`;
    }).join('');
    this._updateBestLine();
    if(save) this._saveSettings();
  }
  setDifficulty(diff,save=true){
    if(!DIFFS[diff]) diff='club';
    this.difficulty=diff;
    document.querySelectorAll('.diff-btn').forEach(b=>b.classList.toggle('selected', b.dataset.diff===diff));
    this._updateBestLine();
    if(save) this._saveSettings();
  }
  _updateBestLine(){
    const key=this._bestKey(this.selectedCar,this.difficulty);
    const best=this.bestTimes[key];
    const el=document.getElementById('bestLine');
    el.textContent = best ? `Best time (${CARS[this.selectedCar].name}, ${DIFFS[this.difficulty].name}): ${fmtTime(best)}` : `Best time (${CARS[this.selectedCar].name}, ${DIFFS[this.difficulty].name}): --:--.--`;
  }
  _bestKey(carIndex,diff){ return CARS[carIndex].id+'__'+diff; }

  showScreen(id){
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    const el=document.getElementById(id);
    if(el) el.classList.add('active');
    // touch overlay visible only during race/pause
    const touch=document.getElementById('touch');
    const showTouch = (id==='hud' || id==='pause' || id==='countdown' || id==='results') && (IS_MOBILE || ('ontouchstart' in window));
    touch.classList.toggle('show', showTouch);
  }

  _bindEvents(){
    window.addEventListener('resize',()=>this.resize());
    window.addEventListener('orientationchange',()=>setTimeout(()=>this.resize(),100));
    document.addEventListener('keydown',(e)=>this.onKey(e,true));
    document.addEventListener('keyup',(e)=>this.onKey(e,false));
    window.addEventListener('blur',()=>{ this.keys={}; this.touch.left=this.touch.right=this.touch.gas=this.touch.brake=this.touch.handbrake=false; this._syncTouchVisuals(); });

    document.getElementById('startBtn').addEventListener('click',()=>{ this.audio.resume(); this.audio.uiClick(); this.startRace(); });
    document.getElementById('muteBtnMenu').addEventListener('click',()=>{ this.audio.resume(); this.audio.toggle(); this._updateMuteButtons(); this._saveSettings(); });
    document.getElementById('resumeBtn').addEventListener('click',()=>{ this.audio.resume(); this.resume(); });
    document.getElementById('restartBtn').addEventListener('click',()=>{ this.audio.resume(); this.startRace(); });
    document.getElementById('garageBtn').addEventListener('click',()=>{ this.returnToGarage(); });
    document.getElementById('againBtn').addEventListener('click',()=>{ this.audio.resume(); this.startRace(); });
    document.getElementById('resultsGarageBtn').addEventListener('click',()=>{ this.returnToGarage(); });
    document.getElementById('errorReload').addEventListener('click',()=>location.reload());
    document.querySelectorAll('.diff-btn').forEach(btn=>{
      btn.addEventListener('click',()=>{ this.audio.resume(); this.audio.uiClick(); this.setDifficulty(btn.dataset.diff); });
    });

    // touch controls
    this._bindTouch('steer-left','left');
    this._bindTouch('steer-right','right');
    this._bindTouchBtn('btn-gas','gas');
    this._bindTouchBtn('btn-brake','brake');
    this._bindTouchBtn('btn-handbrake','handbrake');
    this._bindTap('tCam',()=>{ this.cycleCamera(); });
    this._bindTap('tReset',()=>{ this.resetPlayerCar(); });
    this._bindTap('tSound',()=>{ this.audio.resume(); this.audio.toggle(); this._updateMuteButtons(); this._saveSettings(); });
    this._bindTap('tPause',()=>{ if(this.state==='racing') this.pause(); else if(this.state==='paused') this.resume(); });

    // prevent page scroll/zoom gestures on canvas area
    document.addEventListener('touchmove',(e)=>{ if(e.target.closest('#touch') || e.target.id==='game') e.preventDefault(); }, {passive:false});
  }

  _bindTouch(id, key){
    const el=document.getElementById(id);
    const set=(v)=>{ this.touch[key]=v; };
    el.addEventListener('pointerdown',(e)=>{ e.preventDefault(); this.audio.resume(); set(true); try{el.setPointerCapture(e.pointerId);}catch(_){ } });
    el.addEventListener('pointerup',(e)=>{ e.preventDefault(); set(false); });
    el.addEventListener('pointercancel',()=>set(false));
    el.addEventListener('pointerleave',(e)=>{ if(e.buttons===0) set(false); });
  }
  _bindTouchBtn(id,key){
    const el=document.getElementById(id);
    const set=(v)=>{ this.touch[key]=v; el.classList.toggle('pressed',v); };
    el.addEventListener('pointerdown',(e)=>{ e.preventDefault(); this.audio.resume(); set(true); try{el.setPointerCapture(e.pointerId);}catch(_){ } });
    el.addEventListener('pointerup',(e)=>{ e.preventDefault(); set(false); });
    el.addEventListener('pointercancel',()=>set(false));
    el.addEventListener('pointerleave',(e)=>{ if(e.buttons===0) set(false); });
  }
  _bindTap(id,fn){
    const el=document.getElementById(id);
    el.addEventListener('pointerdown',(e)=>{ e.preventDefault(); this.audio.resume(); fn(); });
  }
  _syncTouchVisuals(){
    ['btn-gas','btn-brake','btn-handbrake'].forEach(id=>{
      const el=document.getElementById(id);
      const key=id==='btn-gas'?'gas':id==='btn-brake'?'brake':'handbrake';
      el.classList.toggle('pressed',!!this.touch[key]);
    });
  }

  onKey(e,down){
    const k=e.key.toLowerCase();
    this.keys[k]=down;
    if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k) || ['w','a','s','d'].includes(k)) e.preventDefault();
    if(!down) return;
    if(k==='m'){ this.audio.resume(); this.audio.toggle(); this._updateMuteButtons(); this._saveSettings(); }
    if(k==='c'){ this.cycleCamera(); }
    if(k==='r'){ this.resetPlayerCar(); }
    if(k==='escape'){
      if(this.state==='racing') this.pause();
      else if(this.state==='paused') this.resume();
    }
    if((k==='enter') && this.state==='menu'){ this.audio.resume(); this.startRace(); }
  }

  resize(){
    if(!this.renderer || !this.camera) return;
    const w=window.innerWidth, h=window.innerHeight;
    this.renderer.setSize(w,h,false);
    this.renderer.setPixelRatio(this._targetPR());
    this.camera.aspect=w/h;
    this.camera.updateProjectionMatrix();
  }

  /* ========================= RACE SETUP / STATE ========================= */
  _setupRace(placeCars=true){
    // dispose old cars
    if(this.player && this.player.mesh){ this.scene.remove(this.player.mesh); }
    for(const ai of this.aiCars){ if(ai.mesh) this.scene.remove(ai.mesh); }
    this.aiCars=[];

    const playerSpec=CARS[this.selectedCar];
    this.player=this._createCar(playerSpec, playerSpec.color, true, 0);
    this.player.mesh.position.copy(this.track.frameAtT(0.01).p);
    this.scene.add(this.player.mesh);

    // AI opponents: 3 distinct cars
    const aiIndices=[];
    for(let i=0;i<CARS.length && aiIndices.length<3;i++){
      const idx=(this.selectedCar + 1 + i) % CARS.length;
      if(idx!==this.selectedCar) aiIndices.push(idx);
    }
    const liveries=[0x4e8a4a,0xd8a03a,0x7a5aa8,0xb04a4a];
    const startOffsets=[{d:-12,lat:-2.2},{d:-24,lat:2.2},{d:-36,lat:-1.2}];
    this.aiCars = aiIndices.slice(0,3).map((carIdx,i)=>{
      const spec={...CARS[carIdx], raceNumber: 2+i};
      const ai=this._createCar(spec, liveries[i%liveries.length], false, i);
      ai.targetSpeedMul = 0.88 + i*0.03;
      ai.laneBias = startOffsets[i].lat;
      ai.baseLane = startOffsets[i].lat;
      ai.startOffset = startOffsets[i].d;
      ai.skill = DIFFS[this.difficulty].aiSkill - i*0.015;
      ai.aggro = DIFFS[this.difficulty].aiAggro;
      return ai;
    });
    for(const ai of this.aiCars) this.scene.add(ai.mesh);

    this._positionCarsForStart();
    this.raceTime=0;
    this.countdown=3.2;
    this.playerFinished=false;
    this.playerFinishTime=null;
    this.resultsShown=false;
    this.cameraModeIndex=0;
    this.mode='chase';
    this.cameraLook.set(0,2,0);
    this.cameraPos.set(-10,6,0);
    this.cameraShake=0;
    this._resetParticles();
  }

  _createCar(spec, liveryColor, isPlayer, index){
    const mesh=this._makeCarMesh(spec, liveryColor);
    // ensure unique race number
    spec.raceNumber = isPlayer ? 1 : (2+index);
    // rebuild roundels? easier to set now by replacing textures is overkill; we encoded default 7
    // Replace roundel textures by walking mesh children
    mesh.traverse((o)=>{
      if(o.isMesh && o.material && o.material.map && o.geometry && o.geometry.type==='CircleGeometry'){
        const c=document.createElement('canvas'); c.width=64; c.height=64; const ctx=c.getContext('2d');
        ctx.fillStyle='#f4ecd8'; ctx.beginPath(); ctx.arc(32,32,30,0,TAU); ctx.fill();
        ctx.strokeStyle='#1e1d18'; ctx.lineWidth=4; ctx.stroke();
        ctx.fillStyle='#1e1d18'; ctx.font='bold 28px Georgia'; ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.fillText(String(spec.raceNumber),32,34);
        const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
        o.material = o.material.clone();
        o.material.map=tex; o.material.needsUpdate=true;
      }
    });

    const car={
      spec, mesh, isPlayer,
      x:0,y:0,z:0,
      yaw:0,
      speed:0, // m/s
      velX:0, velZ:0,
      steer:0,
      throttle:0, brake:0, handbrake:0,
      rpm:0, gear:1,
      progressT:0.01,
      progressDistance:0,
      lateralOffset:0,
      offRoad:0,
      spin:0,
      headingVel:0,
      finished:false,
      finishTime:null,
      place:1,
      lastSurface:'road',
      aiTargetLat:0,
      aiAvoid:0,
      aiPhase:Math.random()*10,
      radius: Math.max(1.0, spec.width*0.55),
      wheelSpin:0,
      contactCooldown:0,
      airborne:0,
    };
    return car;
  }

  _positionCarsForStart(){
    // player at t=0.01, lane 0
    const startT=0.012;
    const baseD=this.track.distanceFromT(startT);
    this._placeCarOnTrack(this.player, baseD, -1.6, 0);
    this.player.speed=0; this.player.velX=0; this.player.velZ=0; this.player.spin=0; this.player.headingVel=0;

    this.aiCars.forEach((ai,i)=>{
      const off=-(14 + i*13);
      const lat=(i%2===0)?2.1:-2.1;
      this._placeCarOnTrack(ai, baseD+off, lat, 0);
      ai.speed=0; ai.velX=0; ai.velZ=0; ai.spin=0; ai.headingVel=0;
      ai.aiTargetLat=lat;
    });
  }

  _placeCarOnTrack(car, distance, lateral, speed){
    const d=clamp(distance,0,this.track.total-1);
    const t=this.track.tFromDistance(d);
    const fr=this.track.frameAtT(t);
    const pos=fr.p.clone().addScaledVector(fr.right, lateral);
    pos.y = fr.p.y;
    car.x=pos.x; car.y=pos.y; car.z=pos.z;
    car.progressDistance=d; car.progressT=t; car.lateralOffset=lateral;
    car.yaw = Math.atan2(fr.tan.x, fr.tan.z);
    car.speed=speed;
    car.mesh.position.set(car.x, car.y, car.z);
    car.mesh.rotation.set(0, car.yaw - Math.PI/2, 0);
  }

  startRace(){
    this.audio.ensure(); this.audio.resume(); this.audio.startEngine();
    this._setupRace(true);
    this.state='countdown';
    this._countdownEnd = performance.now() + 3200;
    this._acc=0;
    this.showScreen('countdown');
    document.getElementById('hudMsg').style.display='none';
    this._showHint('GO!', 'W / ↑ or tap GAS to drive');
    this._updateHUD(0);
    this._saveSettings();
  }
  pause(){
    if(this.state!=='racing') return;
    this.state='paused';
    this.showScreen('pause');
  }
  resume(){
    if(this.state!=='paused') return;
    this.state='racing';
    this.showScreen('hud');
  }
  returnToGarage(){
    this.state='menu';
    this.showScreen('menu');
    this._updateBestLine();
    this.audio.stopSkid();
    this.audio.offRoad(0);
  }
  cycleCamera(){
    const modes=['chase','close','hood'];
    this.cameraModeIndex=(this.cameraModeIndex+1)%modes.length;
    this.mode=modes[this.cameraModeIndex];
    this.toast(this.mode==='chase'?'Chase camera':this.mode==='close'?'Close camera':'Bonnet camera');
  }
  resetPlayerCar(){
    if(!this.player || (this.state!=='racing' && this.state!=='countdown' && this.state!=='paused' && this.state!=='finished')) return;
    const d = this.player.progressDistance;
    const safeD = Math.max(5, d-10);
    const t=this.track.tFromDistance(safeD);
    const fr=this.track.frameAtT(t);
    const lat=clamp(this.player.lateralOffset, -3, 3);
    this._placeCarOnTrack(this.player, safeD, lat, Math.min(this.player.speed, 10));
    this.player.spin=0; this.player.headingVel=0;
    this.cameraShake=0.2;
    this.toast('Back on the road');
  }

  /* ========================= PHYSICS / UPDATE ========================= */
  animate(){
    requestAnimationFrame(this._boundAnimate);
    if(!this.renderer) return;
    const dt=Math.min(0.05, this.clock.getDelta());
    this.windTime += dt;
    if(this.state==='menu'){
      this._updateMenuCamera(dt);
      this.renderer.render(this.scene,this.camera);
      return;
    }
    if(this.state==='countdown'){
      const remaining = ((this._countdownEnd||0) - performance.now())/1000;
      this.countdown = remaining;
      const n = Math.ceil(remaining);
      const cn=document.getElementById('countNum');
      const cs=document.getElementById('countSub');
      if(n>0){ cn.textContent=String(n); cs.textContent='Get Ready'; }
      else { cn.textContent='GO!'; cs.textContent=''; }
      if(remaining<=0){
        this.state='racing';
        this.showScreen('hud');
      }
      this._stepCars(0, dt); // settle
      this._updateCamera(dt);
      this._updateHUD(dt);
      this._updateEnvironment(dt);
      this.renderer.render(this.scene,this.camera);
      return;
    }
    if(this.state==='racing'){
      // fixed-step sim; allow catch-up on slow software rendering
      this._acc = (this._acc||0) + Math.min(dt, 0.12);
      let steps=0;
      const maxSteps = this.lowFx ? 12 : 8;
      while(this._acc >= 1/60 && steps < maxSteps){
        const sdt = 1/60;
        this.raceTime += sdt;
        this._stepCars(sdt, sdt);
        this._checkRaceFlow();
        this._acc -= sdt;
        steps++;
        if(this.state!=='racing') { this._acc=0; break; }
      }
      // if still behind (very slow machine), consume remaining time to keep play moving
      if(this._acc > 1/60 && steps>=maxSteps){
        const catchUp = Math.min(this._acc, this.lowFx ? 0.08 : 0.05);
        this.raceTime += catchUp;
        this._stepCars(catchUp, catchUp);
        this._checkRaceFlow();
        this._acc = 0;
      }
    } else if(this.state==='paused'){
      // nothing
    } else if(this.state==='finished'){
      // coast player to stop and keep world alive
      const simDt = Math.min(dt,0.05);
      this._autoDrivePlayer(simDt);
      this._integrateCar(this.player, simDt, simDt);
      this._resolveWorldCollisions(this.player);
      this._syncCarMesh(this.player, simDt);
      this._stepCarsAIOnly(simDt);
      this._updateCamera(dt,true);
      this._updateHUD(dt);
      this._updateEnvironment(dt);
      this.renderer.render(this.scene,this.camera);
      return;
    }
    this._updateCamera(dt);
    this._updateHUD(dt);
    this._updateEnvironment(dt);
    this.renderer.render(this.scene,this.camera);
  }

  _updateMenuCamera(dt){
    // slowly orbit around the start area
    const t = 0.01 + (Math.sin(performance.now()*0.00008)*0.002);
    const fr=this.track.frameAtT(t);
    const look=fr.p.clone().add(new THREE.Vector3(0,1.2,0));
    const ang=performance.now()*0.00018;
    const r=18;
    this.camera.position.set(fr.p.x + Math.cos(ang)*r, fr.p.y+7, fr.p.z + Math.sin(ang)*r);
    this.camera.lookAt(look);
  }

  _stepCars(simDt, dt){
    this._updatePlayerInput(simDt);
    this._updateAI(simDt);
    // integrate
    const all=[this.player, ...this.aiCars];
    for(const car of all){
      this._integrateCar(car, simDt, dt);
    }
    // collisions
    this._resolveCarCollisions();
    for(const car of all){
      this._resolveWorldCollisions(car);
      this._syncCarMesh(car, dt);
    }
    this._updateParticles(dt);
  }
  _stepCarsAIOnly(dt){
    this._updateAI(dt);
    for(const ai of this.aiCars){
      this._integrateCar(ai, dt, dt);
      this._resolveWorldCollisions(ai);
      this._syncCarMesh(ai, dt);
    }
    this._resolveCarCollisions();
    this._updateParticles(dt);
  }

  _updatePlayerInput(dt){
    const car=this.player;
    if(!car || car.finished) { car.throttle=0; car.brake=0; car.handbrake=0; return; }
    const k=this.keys;
    const left = k['arrowleft']||k['a']||this.touch.left;
    const right= k['arrowright']||k['d']||this.touch.right;
    const gas = k['arrowup']||k['w']||this.touch.gas;
    const brake=k['arrowdown']||k['s']||this.touch.brake;
    const hb=k[' ']||this.touch.handbrake;
    car.throttle = gas?1:0;
    car.brake = brake?1:0;
    car.handbrake = hb?1:0;
    const steerTarget = (left?1:0) - (right?1:0);
    car.steer = damp(car.steer, steerTarget, 8, dt);
  }

  _autoDrivePlayer(dt){
    const car=this.player;
    car.throttle=0; car.brake=0.2; car.handbrake=0;
    // steer gently toward road center
    const fr=this.track.frameAtT(car.progressT);
    const desiredYaw=Math.atan2(fr.tan.x,fr.tan.z);
    let dy = desiredYaw - car.yaw;
    while(dy>Math.PI) dy-=TAU; while(dy<-Math.PI) dy+=TAU;
    car.steer = damp(car.steer, clamp(dy*0.6,-0.4,0.4), 2, dt);
  }

  _updateAI(dt){
    if(!this.player) return;
    const cars=this.aiCars;
    for(let i=0;i<cars.length;i++){
      const ai=cars[i];
      if(ai.finished){ ai.throttle=0; ai.brake=0.15; ai.steer=damp(ai.steer,0,2,dt); continue; }
      const spec=ai.spec;
      // look ahead
      const lookAhead = 12 + ai.speed*0.8;
      const targetD = ai.progressDistance + lookAhead;
      const targetT = this.track.tFromDistance(clamp(targetD,0,this.track.total-1));
      const frNow=this.track.frameAtT(ai.progressT);
      const frT=this.track.frameAtT(targetT);

      // desired lane: base lane plus avoidance
      let desiredLat = ai.baseLane;
      // avoid player
      const all=[this.player,...cars];
      for(const other of all){
        if(other===ai) continue;
        const dd=other.progressDistance - ai.progressDistance;
        const latDiff=other.lateralOffset - ai.lateralOffset;
        if(dd>-6 && dd<18 && Math.abs(latDiff)<2.4){
          // prefer to pass on side with more room
          const avoid = latDiff>0 ? -1.6 : 1.6;
          desiredLat += avoid * clamp(1 - Math.abs(dd)/18,0,1);
          // slow if directly behind
          if(Math.abs(latDiff)<1.4 && dd>0 && dd<10){
            ai._slowForCar = 0.85;
          }
        }
      }
      // keep inside road
      desiredLat = clamp(desiredLat, -4.2, 4.2);
      ai.aiTargetLat = damp(ai.aiTargetLat, desiredLat, 1.5, dt);

      const targetPos = frT.p.clone().addScaledVector(frT.right, ai.aiTargetLat);
      const toTarget = targetPos.sub(new THREE.Vector3(ai.x,ai.y,ai.z));
      const desiredYaw = Math.atan2(toTarget.x,toTarget.z);
      let dy=desiredYaw-ai.yaw;
      while(dy>Math.PI) dy-=TAU; while(dy<-Math.PI) dy+=TAU;
      const steerTarget = clamp(dy*1.4, -1, 1);
      ai.steer = damp(ai.steer, steerTarget, 3.5, dt);

      // speed control
      const diffMul = ai.skill || 0.9;
      const baseMax = (spec.topSpeed * 0.50) * diffMul; // m/s approx (AI slightly lower)
      // cornering slowdown based on upcoming curvature
      const t2=this.track.tFromDistance(clamp(ai.progressDistance+25,0,this.track.total-1));
      const t0=this.track.tFromDistance(clamp(ai.progressDistance-5,0,this.track.total-1));
      const yaw2=Math.atan2(this.track.frameAtT(t2).tan.x,this.track.frameAtT(t2).tan.z);
      const yaw0=Math.atan2(this.track.frameAtT(t0).tan.x,this.track.frameAtT(t0).tan.z);
      let curv=yaw2-yaw0; while(curv>Math.PI)curv-=TAU; while(curv<-Math.PI)curv+=TAU;
      const corner = clamp(Math.abs(curv)*2.2,0,1);
      let targetSpeed = baseMax * (1 - corner*0.45);
      if(ai._slowForCar){ targetSpeed *= ai._slowForCar; ai._slowForCar=null; }
      // keep race contest: rubber band mildly
      const playerD=this.player.progressDistance;
      const gap = ai.progressDistance - playerD;
      if(gap>90) targetSpeed *= 0.90;
      if(gap<-90) targetSpeed *= 1.05;
      // difficulty pacing
      const dcfg=DIFFS[this.difficulty];
      targetSpeed *= (0.88 + dcfg.aiSkill*0.11);
      // extra catch-up/rubber-band
      if(gap>60) targetSpeed *= 0.86;
      if(gap<-60) targetSpeed *= 1.08;

      if(ai.speed < targetSpeed-1) { ai.throttle=0.85; ai.brake=0; }
      else if(ai.speed > targetSpeed+2) { ai.throttle=0.1; ai.brake=0.35; }
      else { ai.throttle=0.45; ai.brake=0; }
      ai.handbrake = (corner>0.75 && ai.speed>18) ? 0.3 : 0;
    }
  }

  _integrateCar(car, simDt, dt){
    if(simDt<=0) return;
    const spec=car.spec;
    // power/drag model
    const maxSpeed = spec.topSpeed * 0.55; // m/s (~200kmh top for fastest)
    const accel = spec.accel * 1.9; // m/s^2-ish
    const grip = spec.grip;
    const onRoad = Math.abs(car.lateralOffset) < 6.4;
    car.offRoad = onRoad ? 0 : clamp((Math.abs(car.lateralOffset)-6.4)/10,0,1);
    const surfaceGrip = onRoad ? 1 : lerp(0.55,0.35,clamp(car.offRoad,0,1));
    const surfaceDrag = onRoad ? 0.8 : 2.4;

    // throttle / brake
    let forwardForce = 0;
    if(car.throttle>0){
      const speedFactor = clamp(1 - (car.speed/maxSpeed), 0.05, 1);
      forwardForce += accel * car.throttle * (0.55 + speedFactor*0.85);
    }
    if(car.brake>0){
      if(car.speed>0.5) forwardForce -= 12.5 * car.brake;
      else forwardForce -= 7.0 * car.brake; // reverse
    }
    // natural drag
    forwardForce -= (0.28 + car.speed*car.speed*0.0015) * (onRoad?1:1.4);
    // offroad drag
    if(!onRoad) forwardForce -= car.speed * 0.9;

    car.speed += forwardForce * simDt;
    // clamp reverse / top
    const maxRev = -8;
    const top = maxSpeed * (onRoad?1:0.72);
    car.speed = clamp(car.speed, maxRev, top*1.02);

    // steering
    const speedAbs=Math.abs(car.speed);
    const steerAuthority = clamp(1.1 - speedAbs/maxSpeed*0.62, 0.3, 1.05);
    const hb = car.handbrake ? 1 : 0;
    const turnRate = (car.steer * 1.55 * steerAuthority) * (0.75 + grip*0.06) * (1 + hb*0.35);
    // low speed turning reduction
    const lowSpeedFactor = clamp(speedAbs/3, 0, 1);
    car.yaw += turnRate * simDt * lowSpeedFactor * Math.sign(car.speed||1);
    car.headingVel = turnRate;

    // gentle stability assist: align to track when player is not steering much
    if(car.isPlayer && Math.abs(car.steer) < 0.15 && !car.handbrake){
      const frTrack = this.track.frameAtT(car.progressT);
      const trackYaw = Math.atan2(frTrack.tan.x, frTrack.tan.z);
      let dy = trackYaw - car.yaw;
      while(dy>Math.PI) dy-=TAU; while(dy<-Math.PI) dy+=TAU;
      car.yaw += clamp(dy, -0.6, 0.6) * simDt * (0.35 + (1-lowSpeedFactor)*0.1);
      // also nudge lateral toward center slightly
      if(Math.abs(car.lateralOffset) > 1.5){
        const nudge = -Math.sign(car.lateralOffset) * 0.8 * simDt;
        car.x += frTrack.right.x * nudge;
        car.z += frTrack.right.z * nudge;
      }
    }

    // lateral slip (simple)
    const slip = (car.handbrake?0.12:0.04) * (1-surfaceGrip) + (car.handbrake?0.02:0.0);
    // move
    const forwardX = Math.sin(car.yaw);
    const forwardZ = Math.cos(car.yaw);
    // velocity blend for a bit of slide
    const targetVx = forwardX * car.speed;
    const targetVz = forwardZ * car.speed;
    const blend = clamp((onRoad?7:3.5) * simDt,0,1);
    car.velX = lerp(car.velX, targetVx, blend);
    car.velZ = lerp(car.velZ, targetVz, blend);

    car.x += car.velX * simDt;
    car.z += car.velZ * simDt;

    // project onto track for progress/lateral/height
    const proj=this.track.projectToTrack(new THREE.Vector3(car.x,0,car.z));
    car.progressT = proj.t;
    car.progressDistance = proj.distance;
    car.lateralOffset = proj.lateral;
    // road height
    const fr=this.track.frameAtT(car.progressT);
    const roadY = fr.p.y;
    car.y = roadY; // keep on ground

    // keep car from wandering too far
    const maxLat=28;
    if(Math.abs(car.lateralOffset) > maxLat){
      const clamped=maxLat*Math.sign(car.lateralOffset);
      const delta=clamped-car.lateralOffset;
      car.x += fr.right.x * delta;
      car.z += fr.right.z * delta;
      car.lateralOffset=clamped;
      car.velX *= 0.8; car.velZ*=0.8; car.speed*=0.8;
    }

    // offroad slowdown
    if(!onRoad){
      car.speed *= Math.pow(0.35, simDt);
      car.velX *= Math.pow(0.25, simDt);
      car.velZ *= Math.pow(0.25, simDt);
      if(car.isPlayer) this.audio.offRoad(clamp(Math.abs(car.lateralOffset)/20,0,1));
    } else {
      if(car.isPlayer) this.audio.offRoad(0);
    }

    // simple water trap near lake
    const lakeDx=car.x - 1965;
    const lakeDz=car.z - (-430);
    const lakeDist=Math.sqrt(lakeDx*lakeDx+lakeDz*lakeDz);
    if(lakeDist < 92 && car.y < 1.0){
      car.speed *= Math.pow(0.05, simDt);
      car.velX *= Math.pow(0.05, simDt);
      car.velZ *= Math.pow(0.05, simDt);
      if(car.isPlayer) this.toast('Water slows you down! Press R to reset.');
    }

    // rpm/gear
    this._updateDrivetrain(car, dt);
  }

  _updateDrivetrain(car,dt){
    const spec=car.spec;
    const speedAbs=Math.abs(car.speed);
    const gears=[0, 0.18, 0.32, 0.48, 0.66, 0.84, 1.0];
    const maxSpeed=spec.topSpeed*0.52;
    let gear=1;
    for(let i=1;i<gears.length;i++) if(speedAbs/maxSpeed > gears[i]) gear=i+1;
    gear=clamp(gear,1,6);
    if(car.gear !== gear){
      if(car.isPlayer && gear>car.gear) this.audio.triggerShift();
      car.gear=gear;
    }
    const gMin=gears[gear-1]||0;
    const gMax=gears[gear]||1;
    const t=clamp((speedAbs/maxSpeed - gMin)/Math.max(0.001,(gMax-gMin)), 0, 1);
    const rpm = 1200 + t*6200 + (car.throttle?400:0);
    car.rpm = rpm;
    car.rpmNorm = clamp((rpm-1000)/7000,0,1);
  }

  _resolveCarCollisions(){
    const cars=[this.player,...this.aiCars];
    for(let i=0;i<cars.length;i++){
      for(let j=i+1;j<cars.length;j++){
        const a=cars[i], b=cars[j];
        const dx=b.x-a.x, dz=b.z-a.z;
        const dist=Math.sqrt(dx*dx+dz*dz)||0.0001;
        const minDist=(a.radius+b.radius);
        if(dist < minDist){
          const nx=dx/dist, nz=dz/dist;
          const overlap=minDist-dist;
          const push=overlap*0.5;
          a.x -= nx*push; a.z -= nz*push;
          b.x += nx*push; b.z += nz*push;
          // velocity exchange
          const va=a.velX*nx + a.velZ*nz;
          const vb=b.velX*nx + b.velZ*nz;
          const impact=Math.abs(va-vb);
          const exchange = (vb-va)*0.8;
          a.velX += exchange*nx; a.velZ += exchange*nz;
          b.velX -= exchange*nx; b.velZ -= exchange*nz;
          a.speed = Math.sqrt(a.velX*a.velX+a.velZ*a.velZ)*Math.sign(a.speed||1);
          b.speed = Math.sqrt(b.velX*b.velX+b.velZ*b.velZ)*Math.sign(b.speed||1);
          // yaw kick
          const kick=clamp(impact*0.015,0,0.25);
          a.yaw -= kick * Math.sign(nx*Math.cos(a.yaw)-nz*Math.sin(a.yaw) || 1);
          b.yaw += kick * Math.sign(nx*Math.cos(b.yaw)-nz*Math.sin(b.yaw) || 1);
          // effects
          if(impact>1.5){
            this._spawnImpact((a.x+b.x)/2, a.y+0.8, (a.z+b.z)/2, impact, '#d8d0c0');
            this.cameraShake = Math.max(this.cameraShake, Math.min(0.6, impact*0.04));
            this.audio.collision(clamp(impact/12,0.1,1),'solid');
          }
        }
      }
    }
  }

  _resolveWorldCollisions(car){
    for(const c of this.colliders){
      if(!c.active) continue;
      // quick distance
      const dx=car.x-c.x;
      const dz=car.z-c.z;
      const r=c.radius + car.radius*0.7;
      if(Math.abs(dx)>r || Math.abs(dz)>r) continue;
      const dist=Math.sqrt(dx*dx+dz*dz)||0.0001;
      if(dist < r){
        const nx=dx/dist, nz=dz/dist;
        const overlap=r-dist;
        if(c.solid){
          car.x += nx*overlap;
          car.z += nz*overlap;
          // bounce
          const vn=car.velX*nx + car.velZ*nz;
          if(vn < 0){
            car.velX -= 1.8*vn*nx;
            car.velZ -= 1.8*vn*nz;
            car.speed *= 0.65;
          }
          // yaw deflect
          car.yaw += (Math.random()-0.5)*0.08;
          if(Math.abs(car.speed)>2){
            this._spawnImpact(car.x-nx*car.radius, car.y+0.8, car.z-nz*car.radius, Math.abs(car.speed)*0.3, '#c8b89a');
            if(car.isPlayer){ this.cameraShake=Math.max(this.cameraShake, Math.min(0.5, Math.abs(car.speed)*0.02)); this.audio.collision(clamp(Math.abs(car.speed)/20,0.1,1), c.kind==='tree'?'wood':'solid'); }
          }
        } else {
          // soft obstacle: slow and push slightly
          car.speed *= 0.985;
          car.velX *= 0.985; car.velZ *= 0.985;
          car.x += nx*overlap*0.15;
          car.z += nz*overlap*0.15;
          if(c.movable && c.mesh){
            c.moveAmt = (c.moveAmt||0) + 0.05;
            c.mesh.position.x += nx*0.08;
            c.mesh.position.z += nz*0.08;
            c.mesh.rotation.z += nx*0.05;
            c.mesh.rotation.x += nz*0.05;
            if(c.moveAmt>1.5){ c.active=false; } // knocked away
          }
          if(car.isPlayer && Math.abs(car.speed)>3 && Math.random()<0.2){
            this._spawnImpact(c.x, car.y+0.6, c.z, 2, c.kind==='hay'?'#e6d07a':'#8fa86a');
            this.audio.collision(0.2, c.kind==='post'?'wood':'foliage');
          } else if(car.isPlayer && Math.abs(car.speed)>2 && Math.random()<0.03){
            this.audio.collision(0.12,'foliage');
          }
        }
      }
    }
  }

  _syncCarMesh(car, dt){
    const m=car.mesh;
    m.position.set(car.x, car.y, car.z);
    // car model nose is +X local; movement yaw uses (sin(yaw),cos(yaw)) as forward (+Z at yaw=0)
    m.rotation.set(0, car.yaw - Math.PI/2, 0);
    const ud=m.userData;
    if(!ud || !ud.wheels) return;
    const speed=car.speed;
    car.wheelSpin += (speed * dt) / Math.max(0.2, car.spec.wheelR);
    const steerAngle = car.steer * 0.45;
    for(const w of ud.wheels){
      // Steering around Y on outer group
      w.mesh.rotation.y = w.front ? steerAngle : 0;
      // Roll/spin around Z on inner group (axle is along Z in our build)
      // Positive rotation around Z moves top (+Y) toward +X (forward) which matches forward travel.
      if(w.spin) w.spin.rotation.z = -car.wheelSpin;
    }
  }

  /* ========================= CAMERA ========================= */
  _updateCamera(dt, finished=false){
    if(!this.player) return;
    const car=this.player;
    const mode=this.mode;
    // target look
    const forward=new THREE.Vector3(Math.sin(car.yaw),0,Math.cos(car.yaw));
    const up=new THREE.Vector3(0,1,0);
    const right=new THREE.Vector3().crossVectors(forward,up).normalize();
    let targetPos, targetLook;

    if(finished){
      // cinematic: move to overlook view near finish
      const ff=this.track.frameAtT(0.995);
      const scenic = ff.p.clone().addScaledVector(ff.right, 18).addScaledVector(ff.tan, 25);
      scenic.y = ff.p.y + 6;
      const carPos = new THREE.Vector3(car.x, car.y+1.2, car.z);
      targetPos = scenic;
      // look between car and lake vista
      const vista = this.track.frameAtT(0.999).p.clone().addScaledVector(this.track.frameAtT(0.999).right,-10);
      vista.y += 3;
      targetLook = carPos.clone().lerp(vista, 0.25);
      this.cameraPos.lerp(targetPos, 1-Math.exp(-0.8*dt));
      this.cameraLook.lerp(targetLook, 1-Math.exp(-1.2*dt));
      this.camera.position.copy(this.cameraPos);
      this.camera.lookAt(this.cameraLook);
      this.camera.fov = damp(this.camera.fov, 55, 2, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if(mode==='hood'){
      const base=new THREE.Vector3(car.x,car.y,car.z);
      targetPos = base.clone().addScaledVector(forward, 0.8).addScaledVector(up, car.spec.height*0.75 + 0.25).addScaledVector(right, -0.25);
      targetLook = base.clone().addScaledVector(forward, 18).addScaledVector(up, 1.0);
      this.camera.fov = damp(this.camera.fov, 68, 3, dt);
    } else if(mode==='close'){
      const base=new THREE.Vector3(car.x,car.y,car.z);
      targetPos = base.clone().addScaledVector(forward, -5.5).addScaledVector(up, 2.4).addScaledVector(right, 0.6);
      targetLook = base.clone().addScaledVector(forward, 8).addScaledVector(up, 0.9);
      this.camera.fov = damp(this.camera.fov, 60 + Math.abs(car.speed)*0.25, 2.5, dt);
    } else {
      // chase
      const base=new THREE.Vector3(car.x,car.y,car.z);
      const speedFov = clamp(Math.abs(car.speed)*0.35, 0, 12);
      const back = 8.5 + clamp(Math.abs(car.speed)*0.06,0,2.5);
      const height = 3.4 + clamp(Math.abs(car.speed)*0.02,0,0.8);
      targetPos = base.clone().addScaledVector(forward, -back).addScaledVector(up, height).addScaledVector(right, car.steer*0.4);
      targetLook = base.clone().addScaledVector(forward, 10).addScaledVector(up, 1.0);
      this.camera.fov = damp(this.camera.fov, 58 + speedFov, 2.5, dt);
    }

    // camera shake
    if(this.cameraShake>0.001){
      const s=this.cameraShake;
      targetPos.x += (Math.random()-0.5)*s;
      targetPos.y += (Math.random()-0.5)*s*0.6;
      targetPos.z += (Math.random()-0.5)*s;
      this.cameraShake *= Math.pow(0.12, dt);
      if(this.cameraShake<0.01) this.cameraShake=0;
    }

    const posLerp = 1-Math.exp(-(mode==='hood'?10:5)*dt);
    const lookLerp = 1-Math.exp(-(mode==='hood'?12:7)*dt);
    this.cameraPos.lerp(targetPos, posLerp);
    this.cameraLook.lerp(targetLook, lookLerp);

    // keep camera above ground
    const camGround = this._groundYAt(this.cameraPos.x, this.cameraPos.z) + 1.2;
    if(this.cameraPos.y < camGround) this.cameraPos.y = camGround;

    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);
    this.camera.updateProjectionMatrix();

    // move shadow/light follow
    this.sun.position.set(car.x+120, 180, car.z+80);
    this.sun.target.position.set(car.x, car.y, car.z);
    this.sun.target.updateMatrixWorld();
    if(this.skyDome) this.skyDome.position.copy(this.camera.position);
  }

  _groundYAt(x,z){
    // approximate: nearest track point height plus small terrain variation
    const proj=this.track.projectToTrack(new THREE.Vector3(x,0,z));
    const fr=this.track.frameAtT(proj.t);
    if(Math.abs(proj.lateral) < 60){
      return this._sampleGroundHeight(x,z,fr.p.y);
    }
    return fr.p.y - 2;
  }

  /* ========================= RACE FLOW / HUD ========================= */
  _checkRaceFlow(){
    const car=this.player;
    if(!car.finished && car.progressT >= this.finishT){
      car.finished=true;
      car.finishTime=this.raceTime;
      this.playerFinished=true;
      this.playerFinishTime=this.raceTime;
      this._onPlayerFinish();
    }
    // AI finish
    for(const ai of this.aiCars){
      if(!ai.finished && ai.progressT >= this.finishT){
        ai.finished=true;
        ai.finishTime=this.raceTime + (ai.progressDistance<this.track.total?0.5:0);
      }
    }
    // update positions
    this._updatePlaces();
  }

  _updatePlaces(){
    const all=[this.player,...this.aiCars];
    const ranked=all.slice().sort((a,b)=>{
      if(a.finished && b.finished) return a.finishTime-b.finishTime;
      if(a.finished) return -1;
      if(b.finished) return 1;
      return b.progressDistance - a.progressDistance;
    });
    ranked.forEach((c,i)=>c.place=i+1);
  }

  _onPlayerFinish(){
    const pos=this.player.place;
    const t=this.playerFinishTime;
    const key=this._bestKey(this.selectedCar,this.difficulty);
    const prev=this.bestTimes[key];
    const isNew=!prev || t < prev;
    if(isNew){ this.bestTimes[key]=t; this._saveBest(); }

    this._pendingResults={pos,time:t,isNew,prev};
    // switch to finished state so we get cinematic camera; show results after short coast
    this.state='finished';
    setTimeout(()=>{
      if(this.state!=='finished') return;
      this._showResults();
    }, 900);
  }

  _showResults(){
    if(this.resultsShown) return;
    if(this.state!=='finished' && this.state!=='racing') return;
    this.resultsShown=true;
    const r=this._pendingResults || {pos:this.player.place,time:this.raceTime,isNew:false,prev:null};
    const pos=r.pos;
    const suffix = pos===1?'st':pos===2?'nd':pos===3?'rd':'th';
    document.getElementById('resultsTitle').textContent = pos===1 ? 'Victory!' : `${pos}${suffix} Place`;
    document.getElementById('resultsSub').textContent = pos===1 ? 'You owned the road to the belvédère.' : 'A solid run. The road still has more to give.';
    // standings
    const all=[this.player,...this.aiCars].slice().sort((a,b)=>a.place-b.place);
    const rows=document.getElementById('resultsRows');
    rows.innerHTML='';
    all.forEach((c,i)=>{
      const name=c.isPlayer?`${c.spec.name} (You)`:c.spec.name;
      const timeStr=c.finished?fmtTime(c.finishTime):'DNF';
      const row=document.createElement('div');
      row.className='result-row'+(c.isPlayer?' highlight':'');
      row.innerHTML=`<span>${i+1}. ${name}</span><strong>${timeStr}</strong>`;
      rows.appendChild(row);
    });
    // extra info
    const extra=document.createElement('div');
    extra.style.marginTop='12px'; extra.style.fontSize='13px'; extra.style.color='#e6dcc0';
    const key=this._bestKey(this.selectedCar,this.difficulty);
    const best=this.bestTimes[key];
    extra.innerHTML = `<div class="result-row"><span>Your time</span><strong>${fmtTime(r.time)}</strong></div>
      <div class="result-row"><span>Best (${DIFFS[this.difficulty].name})</span><strong>${fmtTime(best)}${r.isNew?' <span style="color:#f3c06a">(New!)</span>':''}</strong></div>
      <div class="result-row"><span>Difficulty</span><strong>${DIFFS[this.difficulty].name}</strong></div>`;
    rows.appendChild(extra);
    this.showScreen('results');
  }

  _showHint(main, sub=''){
    const el=document.getElementById('hudMsg');
    el.innerHTML = sub ? `${main}<span class="sub">${sub}</span>` : main;
    el.style.display='block';
    clearTimeout(this._hintT);
    this._hintT=setTimeout(()=>{ if(this.state==='racing') el.style.display='none'; }, 1800);
  }
  _updateHUD(dt){
    if(!this.player) return;
    const car=this.player;
    // speed
    const kmh=Math.max(0, Math.round(Math.abs(car.speed)*3.6));
    document.getElementById('hudSpeed').textContent=String(kmh);
    const gearLabel = car.speed < -0.5 ? 'R' : (kmh<1?'N':String(car.gear));
    document.getElementById('hudGear').textContent = `${gearLabel} · ${Math.round(car.rpm||0)} RPM`;
    document.getElementById('hudTacho').style.width = (clamp(car.rpmNorm||0,0,1)*100)+'%';
    // position
    this._updatePlaces();
    const pos=car.place;
    const suffix = pos===1?'st':pos===2?'nd':pos===3?'rd':'th';
    document.getElementById('hudPos').innerHTML = `${pos}${suffix} <small>/ ${1+this.aiCars.length}</small>`;
    // time
    const key=this._bestKey(this.selectedCar,this.difficulty);
    const best=this.bestTimes[key];
    document.getElementById('hudTime').textContent = `${fmtTime(this.raceTime)} · Best ${best?fmtTime(best):'--:--.--'}`;
    // progress
    const prog=clamp(car.progressT/this.finishT,0,1);
    document.getElementById('hudProgress').style.width=(prog*100)+'%';
    document.getElementById('hudProgressPct').textContent=Math.round(prog*100)+'%';
    document.getElementById('hudSection').textContent = sectionNameForT(car.progressT);

    // minimap
    this._drawMinimap();

    // audio updates
    if(this.audio.started){
      this.audio.updateEngine(kmh, car.rpmNorm||0, car.throttle||0, Math.abs(car.lateralOffset)<6.5);
      // skid sound
      const slip = car.handbrake && Math.abs(car.speed)>8 ? 0.6 : (Math.abs(car.lateralOffset)>6.5 && Math.abs(car.speed)>6 ? 0.35 : 0);
      if(slip>0) this.audio.skid(slip); else this.audio.stopSkid();
    }
  }

  _buildMinimapStatic(){
    const m=this.minimap;
    const c=this._minimapCtx;
    const w=m.width,h=m.height;
    c.clearRect(0,0,w,h);
    // compute bounds
    const pts=this.track.points;
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
    for(const p of pts){ if(p.x<minX)minX=p.x; if(p.x>maxX)maxX=p.x; if(p.z<minZ)minZ=p.z; if(p.z>maxZ)maxZ=p.z; }
    const pad=25;
    minX-=pad; maxX+=pad; minZ-=pad; maxZ+=pad;
    const scale = Math.min((w-20)/(maxX-minX), (h-20)/(maxZ-minZ));
    const ox = (w - (maxX-minX)*scale)/2 - minX*scale;
    const oy = (h - (maxZ-minZ)*scale)/2 - minZ*scale;
    this._map = {minX,maxX,minZ,maxZ,scale,ox,oy};
    const tx=(x)=>x*scale+ox;
    const ty=(z)=>z*scale+oy;

    // background
    c.fillStyle='rgba(30,45,30,0.7)';
    c.fillRect(0,0,w,h);

    // route
    c.strokeStyle='rgba(240,230,200,0.85)';
    c.lineWidth=3; c.lineCap='round'; c.lineJoin='round';
    c.beginPath();
    for(let i=0;i<pts.length;i++){
      const p=pts[i]; const x=tx(p.x), y=ty(p.z);
      if(i===0) c.moveTo(x,y); else c.lineTo(x,y);
    }
    c.stroke();

    // start/finish
    const s=pts[0]; const f=this.track.frameAtT(this.finishT).p;
    c.fillStyle='#7fd07a'; c.beginPath(); c.arc(tx(s.x),ty(s.z),4,0,TAU); c.fill();
    c.fillStyle='#f2c86a'; c.beginPath(); c.arc(tx(f.x),ty(f.z),4,0,TAU); c.fill();

    // cache
    this._minimapStatic=c.getImageData(0,0,w,h);
  }

  _drawMinimap(){
    const c=this._minimapCtx;
    const w=this.minimap.width,h=this.minimap.height;
    if(this._minimapStatic) c.putImageData(this._minimapStatic,0,0);
    else { c.clearRect(0,0,w,h); }
    if(!this._map) return;
    const {scale,ox,oy}=this._map;
    const tx=(x)=>x*scale+ox;
    const ty=(z)=>z*scale+oy;

    // cars
    const cars=[...this.aiCars, this.player];
    for(const car of cars){
      const x=tx(car.x), y=ty(car.z);
      c.fillStyle = car.isPlayer ? '#ff6a3a' : '#f2ecd8';
      c.beginPath(); c.arc(x,y, car.isPlayer?4:3, 0, TAU); c.fill();
      if(car.isPlayer){
        c.strokeStyle='#fff8e0'; c.lineWidth=1.5; c.stroke();
        // direction
        const dx=Math.sin(car.yaw)*7, dz=Math.cos(car.yaw)*7;
        c.strokeStyle='#ffb08a'; c.beginPath(); c.moveTo(x,y); c.lineTo(x+dx,y+dz); c.stroke();
      }
    }
  }

  /* ========================= ENV / PARTICLES ========================= */
  _updateEnvironment(dt){
    // wind sway
    this.windTime += 0; // already incremented
    const t=this.windTime;
    for(const p of this.props){
      if(!p.group) continue;
      if(p.type==='grass' || p.type==='reeds' || p.type==='bush'){
        const sway=Math.sin(t*1.6 + p.phase)*p.sway + Math.sin(t*2.7+p.phase*1.3)*p.sway*0.4;
        p.group.rotation.z = sway;
        p.group.rotation.x = sway*0.3;
      } else if(p.type==='tree'){
        const sway=Math.sin(t*0.9 + p.phase)*p.sway;
        p.group.rotation.z = sway;
        p.group.rotation.x = sway*0.4;
      }
    }
    // clouds
    for(const c of this.clouds){
      c.position.x += c.userData.speed*dt*2.0;
      if(c.position.x > 700) c.position.x = -700;
    }
    // lake shimmer
    if(this.lake){
      this.lake.material.emissiveIntensity = 0.12 + Math.sin(t*0.8)*0.03;
      this.lake.position.y = 0.35 + Math.sin(t*0.7)*0.02;
    }

    // birds chirp timer
    this.birdTimer -= dt;
    if(this.birdTimer <= 0){
      const biome=biomeForT(this.player?this.player.progressT:0);
      this.audio.birdsTick(biome);
      this.birdTimer = 2.5 + Math.random()*2.5;
    }
  }

  _resetParticles(){
    for(const p of this.particles){ if(p.mesh) this.scene.remove(p.mesh); }
    this.particles=[];
  }
  _spawnImpact(x,y,z,intensity,color){
    const n = this.lowFx ? 5 : 10;
    for(let i=0;i<n;i++){
      const geo=new THREE.SphereGeometry(0.08+Math.random()*0.12,4,4);
      const mat=new THREE.MeshBasicMaterial({color: color||0xd8ccb0});
      const m=new THREE.Mesh(geo,mat);
      m.position.set(x+(Math.random()-0.5)*0.8, y+(Math.random()-0.5)*0.5, z+(Math.random()-0.5)*0.8);
      this.scene.add(m);
      this.particles.push({
        mesh:m,
        vx:(Math.random()-0.5)*intensity*0.8,
        vy:Math.random()*intensity*0.4 + 1.5,
        vz:(Math.random()-0.5)*intensity*0.8,
        life:0.6+Math.random()*0.5
      });
    }
  }
  _updateParticles(dt){
    for(let i=this.particles.length-1;i>=0;i--){
      const p=this.particles[i];
      p.life -= dt;
      p.vy -= 4*dt;
      p.mesh.position.x += p.vx*dt;
      p.mesh.position.y += p.vy*dt;
      p.mesh.position.z += p.vz*dt;
      if(p.mesh.position.y < 0.1) { p.mesh.position.y=0.1; p.vy*= -0.2; p.vx*=0.7; p.vz*=0.7; }
      p.mesh.material.opacity = clamp(p.life,0,1);
      p.mesh.material.transparent=true;
      if(p.life<=0){
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.particles.splice(i,1);
      }
    }
  }
}

/* ========================= BOOT ========================= */
function boot(){
  const game = new Game();
  window.__game = game;
  game.init().catch((e)=>{
    console.error(e);
    const t=document.getElementById('toast');
    if(t){ t.style.display='block'; t.textContent='Startup error: '+(e&&e.message?e.message:String(e)); }
  });
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
