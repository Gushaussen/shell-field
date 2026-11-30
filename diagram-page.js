const host=document.getElementById('shell-tool-diagrams');
if(!host)throw Error('Existing Diagram Creator page is missing');
host.innerHTML=`<aside>
<h1 id="shell-tool-title-diagrams">DIAGRAM CREATOR</h1>
<div class="note">COMPLEX DIAGRAM CREATOR / 04</div>
<section><h2>04A / DATA</h2>
<button id="dgRead" class="primary">USE CURRENT LAB RESULTS</button>
<div id="dgRecords"></div>
<a href="#data" class="note">OPEN DATA EXTRACTION LAB</a></section>
<section><h2>04B / CHART</h2>
<label>DIAGRAM<select id="dgChart"><option value="bar">Metric comparison</option><option value="profile">Width-profile lines</option></select></label>
<label>METRIC<select id="dgMetric"><option>aspect</option><option>area</option><option>boundary</option><option>width</option><option>height</option><option>holes</option></select></label>
<label>UNITS<select id="dgUnit"></select></label>
<div id="dgExtra"></div></section>
<section><h2>04C / OUTPUT</h2>
<label>TITLE<input id="dgTitle" value="Shell library visual comparison" maxlength="160"></label>
<button id="dgRender" class="primary" disabled>GENERATE</button>
<div class="row" style="margin-top:8px"><button id="dgPng" disabled>DOWNLOAD PNG</button><button id="dgSvg" disabled>DOWNLOAD SVG</button></div></section>
<p id="dgStatus" role="status">Run a library analysis in the Lab, then use its results here. No upload required.</p>
</aside>
<div class="work">
<header><span>DIAGRAM / ANALYSIS WORKSPACE</span><span class="badge">SEABORN / MATPLOTLIB</span></header>
<div class="views"><div class="card"><span class="card-title">DIAGRAM PREVIEW</span>
<div id="dgStage"><p id="dgEmpty">GENERATE A DIAGRAM TO PREVIEW IT HERE</p><img id="dgPreview" alt="Shell library diagram" hidden></div></div></div>
<footer><span>PNG AND SVG EXPORT</span><span>COBALT / WHITE</span></footer></div>`;
const style=document.createElement('style');style.textContent='#shell-tool-diagrams.shell-tool-page{display:grid;grid-template-columns:310px 1fr;gap:12px;padding:12px;overflow:hidden}#shell-tool-diagrams[hidden]{display:none!important}#shell-tool-diagrams h1{font-size:17px;letter-spacing:3px;margin:0 0 8px}#shell-tool-diagrams .views{grid-template-columns:1fr}#dgRecords label{border:1px solid var(--l);padding:8px;border-radius:8px;margin:6px 0}#dgStage{width:100%;height:100%;display:flex;align-items:center;justify-content:center;padding:48px 16px 16px;overflow:auto}#dgPreview{max-width:100%;max-height:100%;object-fit:contain}#dgStage:has(#dgPreview:not([hidden])) #dgEmpty{display:none}#shell-tool-diagrams input[type=text],#shell-tool-diagrams input:not([type]),#shell-tool-diagrams select{width:100%;margin-top:6px;padding:8px;border:1px solid var(--l);border-radius:7px;background:white}#shell-tool-diagrams input[type=checkbox]{width:auto;margin:0 6px 0 0}@media(max-width:1000px){#shell-tool-diagrams.shell-tool-page{grid-template-columns:1fr;overflow:auto}}';document.head.append(style);
const el=id=>document.getElementById(id);let batch=null,url='',busy=false;const blobs={};
const unit=(job)=>el('dgChart').value==='profile'?(job.widthProfile?.[0]?.unit||'px'):['aspect','holes'].includes(el('dgMetric').value)?'dimensionless':job.metrics?.unit||'px';
function units(){const previous=el('dgUnit').value;el('dgUnit').replaceChildren();for(const u of new Set((batch?.results||[]).map(unit)))el('dgUnit').add(new Option(u,u));if([...el('dgUnit').options].some(o=>o.value===previous))el('dgUnit').value=previous}
function invalidate(){el('dgPng').disabled=el('dgSvg').disabled=true;delete blobs.png;delete blobs.svg;el('dgPreview').hidden=true}
el('dgRead').onclick=()=>{const next=window.shellDiagramRead?.();if(!next?.results.length){el('dgStatus').textContent='No completed analysis is available. Run selected library specimens in the Lab first.';return}batch=structuredClone(next);invalidate();el('dgRecords').replaceChildren();batch.results.forEach((job,index)=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=true;input.value=index;input.onchange=invalidate;label.append(input,document.createTextNode(`${job.name||job.id} / ${job.side}`));el('dgRecords').append(label)});units();el('dgRender').disabled=false;el('dgStatus').textContent=`Loaded ${batch.results.length} analysed sides. Select records and a unit group.`};
for(const id of ['dgChart','dgMetric','dgUnit','dgTitle'])el(id).onchange=()=>{invalidate();if(id!=='dgUnit'&&id!=='dgTitle')units()};
el('dgRender').onclick=async()=>{if(!batch||busy)return;busy=true;el('dgRender').disabled=true;invalidate();try{const results=[...el('dgRecords').querySelectorAll('input:checked')].map(i=>batch.results[Number(i.value)]).filter(j=>unit(j)===el('dgUnit').value);if(!results.length)throw Error('Select at least one analysed side in this unit group');const payload={chart:el('dgChart').value,metric:el('dgMetric').value,title:el('dgTitle').value,unit:el('dgUnit').value,batchId:batch.id,revision:batch.sourceRevision,results};for(const format of ['png','svg']){const response=await fetch('/api/diagram',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,format})});if(!response.ok){const error=await response.json().catch(()=>({error:'Renderer unavailable'}));throw Error(error.error||'Rendering failed')}blobs[format]=await response.blob()}if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blobs.png);el('dgPreview').src=url;el('dgPreview').hidden=false;el('dgPng').disabled=el('dgSvg').disabled=false;el('dgStatus').textContent=`Generated from ${results.length} selected sides. Batch ${batch.id}; library ${batch.sourceRevision}.`;}catch(error){el('dgStatus').textContent=error.message}finally{busy=false;el('dgRender').disabled=false}};
for(const format of ['png','svg'])el(format==='png'?'dgPng':'dgSvg').onclick=()=>{if(!blobs[format])return;const href=URL.createObjectURL(blobs[format]),a=document.createElement('a');a.href=href;a.download='shell-library-diagram.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(href),2000)};
