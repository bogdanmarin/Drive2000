import * as THREE from 'three';
const P=[[0,6,0],[130,6.5,-8],[260,8,-55],[390,10,-50],[520,12,5],[650,13,55],[780,14,40],[900,15,-15],[1020,15,-60],[1130,15,-30],[1230,15,20],[1330,15,10],[1430,15,-45],[1530,18,-85],[1630,22,-45],[1730,22,25],[1830,19,65],[1940,15,30],[2060,11,-20],[2190,8,-15],[2320,6,25],[2440,5,30],[2560,5,30]];
const curve=new THREE.CatmullRomCurve3(P.map(p=>new THREE.Vector3(p[0],p[1],p[2])),false,'centripetal');
const L=curve.getLength(); console.log('len',L.toFixed(0));
const n=Math.round(L/2); const pts=curve.getSpacedPoints(n);
let minR=1e9, at=0; const info=[];
for(let i=2;i<pts.length-2;i++){
  const a=pts[i-1],b=pts[i],c=pts[i+1];
  const ab=b.clone().sub(a), bc=c.clone().sub(b);
  const cross=ab.x*bc.z-ab.z*bc.x; const la=Math.hypot(ab.x,ab.z), lb=Math.hypot(bc.x,bc.z);
  const ang=Math.abs(Math.asin(Math.max(-1,Math.min(1,cross/(la*lb)))));
  const R=((la+lb)/2)/Math.max(ang,1e-6);
  if(R<minR){minR=R;at=i*2;}
  if(i%50===0) info.push(`${i*2}:R${R.toFixed(0)}`);
}
console.log('minR',minR.toFixed(1),'at s',at); console.log(info.join(' '));
