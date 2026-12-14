import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';

import {DURATION} from './voyage-timing.mjs';

export const source=path.dirname(fileURLToPath(import.meta.url));
export const nurseryCut=!process.argv.includes('--turtle');
export const voyage=process.argv.includes('--voyage');
if(voyage&&!nurseryCut)throw Error('Choose one film cut.');
export const duration=voyage?DURATION:10;
export const stem=voyage?'belly-voyage':nurseryCut?'belly-world':'world-turtle';
export const output=path.resolve(source,'../../output/world_turtle',voyage?'nursery/voyage/highlands':nurseryCut?'nursery':'');
// Share the project's pinned Three.js, Playwright and esbuild toolchain.
export const require3d=createRequire(path.resolve(source,'../moonmere_three/package.json'));
export const pagePath=path.join(output,stem+'.html');
await mkdir(output,{recursive:true});
const makeScore=spawnSync(process.env.PYTHON||'python',[path.join(source,voyage?'voyage_score.py':'score.py'),output,String(duration)],{stdio:'inherit'});
if(makeScore.status!==0)throw new Error('The score could not be built.');
const bundled=await require3d('esbuild').build({
  entryPoints:[path.join(source,'scene.js')],bundle:true,minify:true,format:'iife',write:false,
  define:{__VOYAGE__:JSON.stringify(voyage),__NURSERY__:JSON.stringify(nurseryCut)},target:'es2020',nodePaths:[path.dirname(path.dirname(require3d.resolve('esbuild/package.json')))]
});
const script=bundled.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const sound=(await readFile(path.join(output,'score.wav'))).toString('base64');
const license=await readFile(path.resolve(path.dirname(require3d.resolve('three')),'../LICENSE'),'utf8');
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>负星海 · ${voyage?'肚皮大陆之旅':nurseryCut?'奶娃的肚皮大陆':'世界龟'}</title><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:#060c14;color:#fff;font:14px system-ui}body{display:grid;place-items:center}
main{position:relative;width:min(100vw,177.77778vh);aspect-ratio:16/9}canvas{width:100%;height:100%;display:block}nav{position:absolute;bottom:3%;left:50%;transform:translateX(-50%);display:flex;gap:12px;align-items:center;padding:8px 15px;background:#07121bd9;border-radius:7px;opacity:0;transition:opacity .2s}main:hover nav,nav:focus-within{opacity:1}button{background:transparent;color:inherit;border:0;padding:6px;cursor:pointer;white-space:nowrap}input{accent-color:#efc082;width:min(30vw,280px)}@media(hover:none){nav{opacity:1}}</style>
<main><canvas aria-label="${nurseryCut?'奶娃的肚皮大陆':'世界龟'}飞行短片"></canvas><nav aria-label="播放控制"><button id="play">暂停</button><input aria-label="播放进度" type="range" min="0" max="${duration}" value="0" step=".01"><button id="sound">开启声音</button></nav></main>
<audio preload="auto" src="data:audio/wav;base64,${sound}"></audio><script>/*${license}*/\n${script}</script></html>`;
await writeFile(pagePath,html);console.log(pagePath);
