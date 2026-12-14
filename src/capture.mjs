import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFile,rename,rm} from 'node:fs/promises';
import {existsSync,statSync} from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {output,pagePath,require3d,stem,voyage,duration} from './build.mjs';

const {chromium}=require3d('playwright-core');
const preview=process.argv.includes('--stills'),width=preview?960:1920,height=width*9/16;
const browser=await chromium.launch({
  ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'msedge'}),headless:true,
  args:['--enable-gpu','--ignore-gpu-blocklist','--disable-background-timer-throttling',
    ...(process.platform==='win32'?['--use-angle=d3d11']:[])]
});
const errors=[],external=[];
let encoder,closed;
const partial=path.join(output,stem+'.'+process.pid+'.partial.mp4');
try{
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,offline:true});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
  await page.goto(pathToFileURL(pagePath).href+'?capture',{timeout:120000});
  await page.waitForFunction(()=>window.worldTurtle,undefined,{timeout:120000});
  console.log(await page.evaluate(()=>worldTurtle.gpu));
  async function picture(t,frameCheck=''){
    const encoded=await page.evaluate(([time,check])=>{
      worldTurtle.render(time);
      const canvas=document.querySelector('canvas');
      if(check){
        const gl=canvas.getContext('webgl2'),pixels=new Uint8Array(canvas.width*canvas.height*4);
        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        window.checkFrames??=new Map();
        if(check==='save')window.checkFrames.set(time,pixels);
        else{
          let maximum=0,changed=0,squares=0;
          const baseline=window.checkFrames.get(time);
          for(let i=0;i<pixels.length;i++){
            const delta=Math.abs(pixels[i]-baseline[i]);
            maximum=Math.max(maximum,delta);changed+=Number(delta!==0);squares+=delta*delta;
          }
          const rms=Math.sqrt(squares/pixels.length);
          // Check the original framebuffer. JPEG can amplify a one-code-value GPU difference across a block.
          if(maximum>4||rms>.06||changed>pixels.length*.005)
            throw Error('Frame at '+time+' s changed after seeking: peak '+maximum+', RMS '+rms+', differing channels '+changed);
          window.frameDifference={maximum,rms,changed};
        }
      }
      return canvas.toDataURL('image/jpeg',.946).split(',')[1];
    },[t,frameCheck]);
    if(errors.length||external.length)throw Error([...errors,...external].join('\n'));
    return Buffer.from(encoded,'base64');
  }
  if(preview){
    const portrait=voyage?28.85:5.8;
    const times=voyage?[0,2.4,3.15,3.8,5.2,7.7,9.28,10.8,12.2,14.2,14.85,14.98,15.02,15.1,15.8,16.5,17.4,18.2,19.85,21,21.95,23.6,24.23,24.7,25.25,25.8,26.25,26.55,26.85,27.1,27.6,28.1,28.85,29.04,29.06,30.6,32.2,34.2,35.98]:
      [0,1.45,2.8,3.65,4.35,5.2,5.80,6.57,7.65,8.7,9.98];
    const checks=new Map((voyage?[2.4,3.8,12.2,16.5,19.85,26.55,portrait,35.98]:[portrait]).map(t=>[t,null]));
    for(const t of times){
      if(checks.has(t))await picture(t);
      const frame=await picture(t,checks.has(t)?'save':'');
      if(checks.has(t))checks.set(t,frame);
      await writeFile(path.join(output,'still-'+t.toFixed(2)+'.jpg'),frame);
    }
    for(const [t,original] of checks){
      await picture(t);
      const returned=await picture(t,'check');
      console.log('Seek to '+t+' s:',original.equals(returned)?'identical JPEG':await page.evaluate(()=>window.frameDifference));
    }
    const playback=await context.newPage();
    await playback.goto(pathToFileURL(pagePath).href);
    await playback.locator('#play').click({force:true});
    await playback.locator('input').fill(String(portrait));
    await playback.locator('#sound').click({force:true});await playback.locator('#play').click({force:true});
    await playback.waitForFunction(t=>{const a=document.querySelector('audio');return !a.paused&&a.currentTime>t;},portrait);
    console.log('Offline playback, seeking and sound controls passed.');
  }else{
    const candidates=process.platform==='win32'?spawnSync('where.exe',['ffmpeg'],{encoding:'utf8'}).stdout.trim().split(/\r?\n/):[];
    const ffmpeg=process.env.FFMPEG_PATH||candidates.find(f=>existsSync(f)&&statSync(f).size>0)||'ffmpeg';
    encoder=spawn(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','pipe:0',
      '-i',path.join(output,'score.wav'),'-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p',
      '-vf','scale=out_color_matrix=bt709:out_range=tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-c:a','aac','-b:a','192k','-movflags','+faststart',partial],{stdio:['pipe','ignore','inherit']});
    closed=once(encoder,'close');encoder.stdin.on('error',()=>{});
    await once(encoder,'spawn');
    const frames=duration*60;
    for(let i=0;i<frames;i++){
      const jpeg=await picture(i/60);
      await new Promise((ok,bad)=>encoder.stdin.write(jpeg,e=>e?bad(e):ok()));
      if(i%60===59)console.log((i+1)+' / '+frames);
    }
    encoder.stdin.end();const [code]=await closed;
    if(code!==0)throw Error('FFmpeg exited with '+code);
    await rename(partial,path.join(output,stem+'.mp4'));
  }
}finally{
  if(encoder&&encoder.exitCode===null)encoder.kill();
  if(closed)await closed.catch(()=>{});
  await rm(partial,{force:true});await browser.close();
}
