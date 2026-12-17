import './nav-build.mjs';
import fs from 'node:fs';
let html=fs.readFileSync('public/index.html','utf8');
const marker='</script></body>';
if(!html.includes(marker))throw Error('Profile averaging insertion point missing');
for(const needle of ['function prepareProfileConstraints','function profileAtImage','function exportProfileGeometry','smoothBowlGenerator','id="profileTolerance"'])if(!html.includes(needle))throw Error('Profile averaging prerequisite missing: '+needle);
const code=fs.readFileSync('profile-averaging.js','utf8');
html=html.replace(marker,()=>code+'\n'+marker);
fs.writeFileSync('public/index.html',html);
