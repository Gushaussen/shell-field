
// Multi-profile detection and averaging. Appended after smooth-bowl.js at build time.
// Pure functions first (unit-tested in Node), browser binding after the PA_UI marker.
function paClamp(v,a,b){return Math.max(a,Math.min(b,v))}
function paSmooth(a){const m=a.map((v,i)=>{if(i===0||i===a.length-1)return v;const t=[a[i-1],v,a[i+1]].sort((x,y)=>x-y);return t[1]});return m.map((v,i)=>i===0||i===m.length-1?v:(m[i-1]+v+m[i+1])/3)}
function paSegment(rgba,w,h,tolerance){
  const strip=Math.max(2,Math.round(Math.min(w,h)*.03)),groups=[[],[],[],[]],luma=(r,g,b)=>.299*r+.587*g+.114*b;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=-1;if(y<strip)s=0;else if(y>=h-strip)s=1;else if(x<strip)s=2;else if(x>=w-strip)s=3;if(s<0)continue;const i=(y*w+x)*4;groups[s].push([rgba[i],rgba[i+1],rgba[i+2]])}
  const median=list=>[0,1,2].map(c=>list.map(v=>v[c]).sort((a,b)=>a-b)[list.length>>1]);
  const models=groups.map(median);models.push(median(groups.flat()));
  const bgs=models.map(m=>{const Y=luma(m[0],m[1],m[2]);return{Y,cr:m[0]-Y,cb:m[2]-Y}}),limit=tolerance*.8,fg=new Uint8Array(w*h);
  for(let j=0;j<w*h;j++){const r=rgba[j*4],g=rgba[j*4+1],b=rgba[j*4+2],Y=luma(r,g,b),cr=r-Y,cb=b-Y;let best=Infinity;for(const bg of bgs)best=Math.min(best,Math.hypot(cr-bg.cr,cb-bg.cb,.45*(Y-bg.Y)));fg[j]=best>limit?1:0}
  const reach=floodBackground(fg,w,h);return largestComponent(Uint8Array.from(reach,v=>v?0:1),w,h)
}
function paCurves(mask,w,h,n=64){
  const cols=[];for(let x=0;x<w;x++){let t=-1,b=-1;for(let y=0;y<h;y++)if(mask[y*w+x]){if(t<0)t=y;b=y}if(t>=0)cols.push({x,top:t/h,bottom:(b+1)/h})}
  if(cols.length<12)throw Error('Too few profile columns.');
  const first=cols[0].x,last=cols[cols.length-1].x;if(last-first<8)throw Error('Profile is too narrow.');
  const byX=new Map(cols.map(c=>[c.x,c])),top=[],bottom=[];
  for(let i=0;i<n;i++){const target=Math.round(first+i/(n-1)*(last-first));let c=byX.get(target);if(!c){let best=Infinity;for(const q of cols){const d=Math.abs(q.x-target);if(d<best){best=d;c=q}}}top.push(c.top);bottom.push(c.bottom)}
  let minTop=Infinity,maxBottom=-Infinity;for(const c of cols){minTop=Math.min(minTop,c.top);maxBottom=Math.max(maxBottom,c.bottom)}
  return{left:first/w,right:last/w,top:paSmooth(top),bottom:paSmooth(bottom),coverage:cols.length/(last-first+1),bw:last-first+1,bh:(maxBottom-minTop)*h}
}
function paFlatness(curve){const n=curve.length;let s=0;for(let i=0;i<n;i++)s+=Math.abs(curve[i]-(curve[0]+(curve[n-1]-curve[0])*i/(n-1)));return s/n}
function paConfidence(mask,w,h,c){
  let border=0,count=0;const touch=k=>{count++;if(mask[k])border++};for(let x=0;x<w;x++){touch(x);touch((h-1)*w+x)}for(let y=0;y<h;y++){touch(y*w);touch(y*w+w-1)}
  let area=0;for(let i=0;i<mask.length;i++)area+=mask[i];area/=w*h;
  const depth=c.top.map((t,i)=>c.bottom[i]-t),meanDepth=depth.reduce((a,b)=>a+b,0)/depth.length||1;
  let rough=0;for(const a of [c.top,c.bottom])for(let i=1;i<a.length-1;i++)rough+=Math.abs(a[i-1]-2*a[i]+a[i+1]);rough/=2*(c.top.length-2)*meanDepth;
  const notes=[];let s=Math.pow(paClamp(c.coverage,0,1),4);
  if(border/count>.002){s*=Math.max(0,1-border/count*20);notes.push('shell touches photo edge')}
  if(area<.02||area>.9){s*=.2;notes.push('unusual shell size in photo')}
  if(rough>.12){s/=1+(rough-.12)*8;notes.push('curves are ragged')}
  if(c.coverage<.97)notes.push('gaps in the silhouette');
  return{score:paClamp(s,0,1),notes}
}
function paCorrelate(a,b){const n=Math.min(a.length,b.length),at=Array.from({length:n},(_,i)=>a[Math.round(i*(a.length-1)/(n-1))]),bt=Array.from({length:n},(_,i)=>b[Math.round(i*(b.length-1)/(n-1))]),ma=at.reduce((x,y)=>x+y,0)/n,mb=bt.reduce((x,y)=>x+y,0)/n;let sab=0,saa=0,sbb=0;for(let i=0;i<n;i++){sab+=(at[i]-ma)*(bt[i]-mb);saa+=(at[i]-ma)**2;sbb+=(bt[i]-mb)**2}return sab/Math.sqrt(Math.max(1e-12,saa*sbb))}
function paMeanArrays(list,n){const out=new Float32Array(n);if(!list.length)return out;for(const a of list)for(let i=0;i<n;i++)out[i]+=a[i]/list.length;return out}
function paCombine(leftSamples,rightSamples,n){
  const all=leftSamples.concat(rightSamples);if(!all.length)throw Error('No edge profiles to combine.');
  const useL=leftSamples.length?leftSamples:rightSamples,useR=rightSamples.length?rightSamples:leftSamples;
  const rimL=paMeanArrays(useL.map(s=>s.rim),n),rimR=paMeanArrays(useR.map(s=>s.rim),n),bowl=paMeanArrays(all.map(s=>s.bowl),n);
  for(let i=0;i<n;i++)bowl[i]=Math.min(bowl[i],Math.min(rimL[i],rimR[i])-.002);
  let rms=null;if(leftSamples.length&&rightSamples.length){const bl=paMeanArrays(leftSamples.map(s=>s.bowl),n),br=paMeanArrays(rightSamples.map(s=>s.bowl),n);let e=0;for(let i=0;i<n;i++)e+=(bl[i]-br[i])**2;rms=Math.sqrt(e/n)*100}
  return{rimL,rimR,bowl,rms}
}
function paLateralBins(mask,fw,fh,imgW,imgH,axis,n){
  const vmin=new Float64Array(n).fill(Infinity),vmax=new Float64Array(n).fill(-Infinity),d=Math.sqrt(axis.d2);
  for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){if(!mask[y*fw+x])continue;const px=(x+.5)/fw*imgW,py=(y+.5)/fh*imgH,u=paClamp(((px-axis.x)*axis.dx+(py-axis.y)*axis.dy)/axis.d2,0,1),i=Math.round(u*(n-1)),v=((px-axis.x)*(-axis.dy)+(py-axis.y)*axis.dx)/d;vmin[i]=Math.min(vmin[i],v);vmax[i]=Math.max(vmax[i],v)}
  for(let i=0;i<n;i++)if(!Number.isFinite(vmin[i])){let nearest=-1;for(let j=0;j<n;j++)if(Number.isFinite(vmin[j])&&(nearest<0||Math.abs(j-i)<Math.abs(nearest-i)))nearest=j;if(nearest<0)throw Error('Outline mask is empty.');vmin[i]=vmin[nearest];vmax[i]=vmax[nearest]}
  const smooth=a=>Float64Array.from(a,(_,i)=>{let s=0,c=0;for(let j=Math.max(0,i-2);j<=Math.min(n-1,i+2);j++){s+=a[j];c++}return s/c});
  return{vmin:smooth(vmin),vmax:smooth(vmax)}
}
/*PA_UI*/

const paState={enabled:false,ready:false,n:96,rimL:null,rimR:null,bowl:null,vmin:null,vmax:null,rms:null,left:0,right:0};
const paRoleNames={left:'LEFT EDGE',right:'RIGHT EDGE',base:'BASE END',tip:'TIP END'};
const paPanel=document.createElement('div');
paPanel.innerHTML=`<h3>MULTI-PROFILE AVERAGING</h3><p class="note">Assign each side photo a role. Left and right are the edges seen when facing from base to tip in the interior top photo. Each edge profile sets the brim on its own side; all edge bowls are averaged. Base and tip end views are stored for the cross-section stage and do not change the shape yet. Detection runs automatically on upload.</p><label>ROLE OF SELECTED PROFILE<select id="paRole" style="width:100%"><option value="">UNASSIGNED</option><option value="left">LEFT EDGE (long side)</option><option value="right">RIGHT EDGE (long side)</option><option value="base">BASE END (end-on)</option><option value="tip">TIP END (end-on)</option></select></label><div class="row"><button id="paDetect">DETECT SELECTED</button><button id="paDetectAll">DETECT ALL</button></div><pre id="paList" class="note" style="white-space:pre-wrap;margin:8px 0"></pre><label><input id="paConfirm" type="checkbox"> I reviewed the curves of every assigned edge profile.</label><button id="paApply" class="primary" style="width:100%">USE ASSIGNED EDGE PROFILES</button><p id="paStatus" class="note" role="status">No averaged profile is driving geometry.</p>`;
profilePanel.append(paPanel);
const paSay=t=>{$('paStatus').textContent=t};
function paEdges(){return profiles.filter(p=>p.role==='left'||p.role==='right')}
function paRefresh(){
  $('paList').textContent=profiles.length?profiles.map((p,i)=>`${i+1}. ${p.name} · ${paRoleNames[p.role]||'UNASSIGNED'} · ${p.paInfo?Math.round(p.paInfo.score*100)+'% confidence'+(p.paInfo.notes.length?' ('+p.paInfo.notes.join(', ')+')':''):'not detected'}${p.profileReviewed?' · IN USE':''}${p.paInfo&&p.paInfo.orientation?' · '+p.paInfo.orientation:''}`).join('\n'):'No profiles loaded.';
  $('paRole').value=profiles[profileIndex]?.role||'';
}
function paWidthProfile(n=64){
  const s=sides[0];if(!s.img||!s.closed[0]||ends.length!==2)return null;
  const img=s.img,dx=(ends[1][0]-ends[0][0])*img.width,dy=(ends[1][1]-ends[0][1])*img.height,d2=dx*dx+dy*dy;if(d2<1)return null;
  const b=bounds(s),out=new Float64Array(n),G=80;
  for(let j=0;j<G;j++)for(let i=0;i<G;i++){const x=b.minx+(i+.5)/G*(b.maxx-b.minx),y=b.miny+(j+.5)/G*(b.maxy-b.miny);if(!contains(s,x,y))continue;const u=((x-ends[0][0])*img.width*dx+(y-ends[0][1])*img.height*dy)/d2;if(u<0||u>1)continue;out[Math.min(n-1,Math.floor(u*n))]++}
  return out
}
async function paRotate(p,dir){const keep=profileIndex;profileIndex=profiles.indexOf(p);try{await rotateProfile(dir)}finally{profileIndex=keep}}
async function paDetect(p){
  const tolerance=+$('profileTolerance').value;let orientation='';
  for(let attempt=0;attempt<4;attempt++){
    const c=document.createElement('canvas'),k=Math.min(1,500/Math.max(p.img.width,p.img.height));c.width=Math.max(10,Math.round(p.img.width*k));c.height=Math.max(10,Math.round(p.img.height*k));
    const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(p.img,0,0,c.width,c.height);const w=c.width,h=c.height,mask=paSegment(x.getImageData(0,0,w,h).data,w,h,tolerance);
    let minX=w,maxX=-1,minY=h,maxY=-1,area=0;for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++)if(mask[yy*w+xx]){area++;if(xx<minX)minX=xx;if(xx>maxX)maxX=xx;if(yy<minY)minY=yy;if(yy>maxY)maxY=yy}
    if(area/(w*h)<.005||area/(w*h)>.92)throw Error('Could not separate the shell from the background. Adjust background tolerance or set the span manually.');
    const bw=maxX-minX+1,bh=maxY-minY+1,elongated=Math.max(bw,bh)/Math.min(bw,bh)>1.6;
    if(elongated&&bh>bw&&attempt<2){await paRotate(p,1);orientation='auto-rotated';continue}
    const curves=paCurves(mask,w,h,64),conf=paConfidence(mask,w,h,curves);
    if(elongated&&attempt<3&&!p.paFlipped&&paFlatness(curves.bottom)<paFlatness(curves.top)*.6){p.paFlipped=true;await paRotate(p,1);await paRotate(p,1);orientation='flipped so the flatter brim is on top';continue}
    p.shapeCurves={left:curves.left,right:curves.right,top:curves.top,bottom:curves.bottom,source:'auto-detected (chroma-aware segmentation); brim still needs review'};
    const wp=paWidthProfile(),thick=curves.bottom.map((b,i)=>b-curves.top[i]);let baseNote='base direction not guessed';
    if(wp&&elongated){const forward=paCorrelate(wp,thick),backward=paCorrelate(wp,thick.slice().reverse());p.basePosition=forward>=backward?'left':'right';baseNote=`base ${p.basePosition} (${Math.abs(forward-backward)<.1?'low':'good'} match with top outline)`}
    else if(!p.basePosition)p.basePosition='left';
    if(!p.role){const edgeCount=profiles.filter(q=>q.role==='right'||q.role==='left').length;p.role=elongated?(edgeCount===0?'right':edgeCount===1?'left':''):(profiles.some(q=>q.role==='base')?'tip':'base')}
    p.paInfo={score:conf.score,notes:conf.notes,aspect:Math.max(bw,bh)/Math.min(bw,bh),orientation:[orientation,baseNote].filter(Boolean).join(', ')};
    invalidateProfile(p);return p.paInfo
  }
  throw Error('Orientation could not be settled. Rotate the photo manually.')
}
async function paDetectMany(list){
  $('paDetect').disabled=$('paDetectAll').disabled=true;let done=0,failed=[];
  for(const p of list){paSay(`Detecting ${p.name} (${done+1}/${list.length})…`);await new Promise(r=>setTimeout(r,20));try{await paDetect(p);done++}catch(e){failed.push(p.name+': '+e.message)}}
  $('paDetect').disabled=$('paDetectAll').disabled=false;paRefresh();drawProfile();
  paSay(`Detected ${done} of ${list.length} profile(s). Check each curve in the editor${failed.length?'. Problems: '+failed.join(' | '):''}. Then tick the confirmation and use the assigned profiles.`)
}
$('paDetect').onclick=()=>{const p=profiles[profileIndex];if(!p)return paSay('Upload a side photograph first.');p.paFlipped=false;p.shapeCurves=null;paDetectMany([p])};
$('paDetectAll').onclick=()=>{if(!profiles.length)return paSay('Upload side photographs first.');for(const p of profiles){p.paFlipped=false;p.shapeCurves=null}paDetectMany(profiles.slice())};
$('paRole').onchange=()=>{const p=profiles[profileIndex];if(!p)return;p.role=$('paRole').value;if(p.profileReviewed)invalidateProfile(p);$('paConfirm').checked=false;paRefresh();paSay('Role changed. Confirm and use the assigned profiles again.')};
$('paApply').onclick=()=>{
  const edges=paEdges().filter(p=>p.shapeCurves);
  if(!edges.length)return paSay('Assign at least one profile as LEFT EDGE or RIGHT EDGE and detect its curves first.');
  if(!$('paConfirm').checked)return paSay('Review the curves of every assigned edge profile, then tick the confirmation.');
  for(const p of edges)if(p.shapeCurves.top.some((v,i)=>!Number.isFinite(v)||!Number.isFinite(p.shapeCurves.bottom[i])||v>=p.shapeCurves.bottom[i]))return paSay(`${p.name}: the brim must stay above the outer bowl. Correct the crossing curves.`);
  for(const p of edges)p.profileReviewed=true;
  activeShapeProfile=edges[0];profileConstraints=null;profileProjection=null;paState.enabled=true;mark();paRefresh();
  const l=edges.filter(p=>p.role==='left').length,r=edges.filter(p=>p.role==='right').length;
  paSay(`Using ${l} left-edge and ${r} right-edge profile(s). ${l&&r?'Brims follow their own sides; bowls are averaged.':'Only one side is assigned, so it supplies both brims and the bowl.'} Rebuild to apply.`)
};
const paPrevPrepare=prepareProfileConstraints;
prepareProfileConstraints=function(){
  paState.ready=false;
  const edges=paEdges().filter(p=>p.profileReviewed&&p.shapeCurves);
  if(paState.enabled&&edges.length&&!(activeShapeProfile&&activeShapeProfile.profileReviewed&&profiles.includes(activeShapeProfile)))activeShapeProfile=edges[0];
  paPrevPrepare();
  if(!paState.enabled||!profileConstraints||!edges.length)return;
  const n=paState.n,sample=p=>{const rim=new Float32Array(n),bowl=new Float32Array(n);for(let i=0;i<n;i++){const v=profileValues(p,i/(n-1));rim[i]=v.rim;bowl[i]=v.bowl}return{rim,bowl}};
  const left=edges.filter(p=>p.role==='left').map(sample),right=edges.filter(p=>p.role==='right').map(sample),combined=paCombine(left,right,n),f=sides[0].fields,q=profileConstraints;
  const lateral=paLateralBins(f.mask,f.w,f.h,q.img.width,q.img.height,q.axis,n);
  Object.assign(paState,{rimL:combined.rimL,rimR:combined.rimR,bowl:combined.bowl,rms:combined.rms,vmin:lateral.vmin,vmax:lateral.vmax,left:left.length,right:right.length,ready:true})
};
const paPrevAtImage=profileAtImage;
profileAtImage=function(x,y){
  const base=paPrevAtImage(x,y);if(!paState.ready||!profileConstraints)return base;
  const q=profileConstraints,a=q.axis,px=x*q.img.width,py=y*q.img.height,v=((px-a.x)*(-a.dy)+(py-a.y)*a.dx)/Math.sqrt(a.d2),i=Math.max(0,Math.min(paState.n-1,Math.round(base.u*(paState.n-1))));
  const t0=clampProfile((v-paState.vmin[i])/Math.max(1e-6,paState.vmax[i]-paState.vmin[i]),0,1),t=t0*t0*(3-2*t0);
  const rim=profileInterpolate(paState.rimL,base.u)*(1-t)+profileInterpolate(paState.rimR,base.u)*t,bowl=Math.min(profileInterpolate(paState.bowl,base.u),rim-.001);
  return{u:base.u,rim,bowl}
};
const paPrevExport=exportProfileGeometry;
exportProfileGeometry=function(){const out=paPrevExport();out.averaging={enabled:paState.enabled,roles:profiles.map(p=>({name:p.name,role:p.role||null,confidence:p.paInfo?p.paInfo.score:null})),bowlDifferenceRmsPercentOfLength:paState.rms,rule:'brim follows its own edge profile, blended across the width; bowl is the mean of all edge profiles; end views not yet used'};return out};
const paPrevDisable=$('disableProfile').onclick;
$('disableProfile').onclick=e=>{paState.enabled=false;paState.ready=false;paPrevDisable?.(e);paSay('No averaged profile is driving geometry.');paRefresh()};
const paPrevChoice=$('profileChoice').onchange;
$('profileChoice').onchange=e=>{paPrevChoice(e);paRefresh()};
const paPrevDelete=$('profileDelete').onclick;
$('profileDelete').onclick=e=>{paPrevDelete(e);paRefresh()};
const paPrevUpload=$('profileFiles').onchange;
$('profileFiles').onchange=async e=>{
  const before=profiles.length;await paPrevUpload(e);const added=profiles.slice(before);paRefresh();
  if(added.length)await paDetectMany(added)
};
paRefresh();

