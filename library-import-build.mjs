import './nav-build.mjs';
import './profile-averaging-build.mjs';
import fs from 'node:fs';
let html=fs.readFileSync('public/index.html','utf8');
const marker='</script></body>';
if(!html.includes(marker))throw Error('PLY import insertion point missing');
if(!html.includes('openShellLibrary'))throw Error('Library not present; PLY import needs it');
html=html.replace(marker,fs.readFileSync('library-import.js','utf8')+'\n'+marker);
fs.writeFileSync('public/index.html',html);
