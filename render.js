// Keeply: mesin render di Web Worker (layar tetap lancar, frame demi frame)
import {Input,Output,BlobSource,ALL_FORMATS,CanvasSink,AudioSampleSink,AudioSample,CanvasSource,AudioSampleSource,
  Mp4OutputFormat,WebMOutputFormat,StreamTarget,canEncodeVideo,canEncodeAudio} from './mediabunny.min.mjs';

const AR=48000, FPS=30;
const post=(id,o,t)=>self.postMessage({id,...o},t||[]);
self.onmessage=async e=>{
  const {id,cmd,args}=e.data;
  try{ post(id,{ok:true,result:await CMD[cmd](args,p=>post(id,{progress:p}))}); }
  catch(err){ post(id,{error:String(err&&err.message||err)}); }
};
const open=file=>new Input({source:new BlobSource(file),formats:ALL_FORMATS});

async function tracks(file){
  const input=open(file);
  const v=await input.getPrimaryVideoTrack(), a=await input.getPrimaryAudioTrack();
  return {input,v,a};
}

// baca audio [start,end) sebagai potongan stereo 48 kHz
async function* audioChunks(track,start,end){
  const sink=new AudioSampleSink(track);
  for await(const s of sink.samples(start,end)){
    const n=s.numberOfFrames, ch=s.numberOfChannels, rate=s.sampleRate, ts=s.timestamp, planes=[];
    for(let c=0;c<Math.min(ch,2);c++){
      const buf=new Float32Array(n); s.copyTo(buf,{planeIndex:c,format:'f32-planar'}); planes.push(buf);
    }
    s.close();
    yield {ts,rate,L:planes[0],R:planes[1]||planes[0]};
  }
}
// isi buffer tujuan (48k) dari potongan sumber, posisinya berdasarkan waktu
function mixInto(dstL,dstR,chunk,t0,gain){
  const {ts,rate,L,R}=chunk;
  let i=Math.max(0,Math.ceil((ts-t0)*AR));
  const stop=Math.min(dstL.length,Math.ceil((ts+L.length/rate-t0)*AR));
  for(;i<stop;i++){
    const x=(t0+i/AR-ts)*rate, k=Math.max(0,Math.floor(x)), f=Math.max(0,x-k), k2=Math.min(L.length-1,k+1);
    if(k>=L.length)break;
    dstL[i]+=(L[k]+(L[k2]-L[k])*f)*gain; dstR[i]+=(R[k]+(R[k2]-R[k])*f)*gain;
  }
}

const CMD={
  async probe({file}){
    const {input,v,a}=await tracks(file);
    if(!v)throw new Error('File ini tidak punya gambar video.');
    if(!await v.canDecode())throw new Error('Format video ini tidak bisa dibaca HP ini. Coba MP4 (H.264).');
    return {duration:await input.computeDuration(),width:await v.getDisplayWidth(),height:await v.getDisplayHeight(),
      hasAudio:!!a&&await a.canDecode()};
  },

  // volume per 0,5 detik, dipakai mencari momen ramai dan jeda bicara
  async energy({file,start,end},prog){
    const {a}=await tracks(file);
    const n=Math.ceil((end-start)*2), sum=new Float64Array(n), cnt=new Float64Array(n);
    if(a&&await a.canDecode()){
      let last=0;
      for await(const c of audioChunks(a,start,end)){
        for(let i=0;i<c.L.length;i+=8){
          const k=Math.floor((c.ts+i/c.rate-start)*2);
          if(k>=0&&k<n){sum[k]+=c.L[i]*c.L[i];cnt[k]++;}
        }
        if(c.ts-last>5){last=c.ts;prog((c.ts-start)/(end-start));}
      }
    }
    return Array.from(sum,(s,i)=>cnt[i]?Math.sqrt(s/cnt[i]):0);
  },

  // PCM mono 16 kHz untuk AI subtitle
  async pcm({file,start,end}){
    const {a}=await tracks(file);
    const L=new Float32Array(Math.ceil((end-start)*AR)), R=new Float32Array(L.length);
    if(a)for await(const c of audioChunks(a,start,end))mixInto(L,R,c,start,1);
    const out=new Float32Array(Math.floor(L.length/3));
    for(let i=0;i<out.length;i++){const j=i*3;out[i]=(L[j]+L[j+1]+L[j+2]+R[j]+R[j+1]+R[j+2])/6;}
    return out;
  },

  async render({file,clip,opt,name,assets},prog){
    const {v,a}=await tracks(file);
    const {start,end}=clip, dur=end-start;
    const [W,H]=size(opt.ratio,opt.res);
    const canvas=new OffscreenCanvas(W,H), ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
    const tiny=new OffscreenCanvas(Math.round(W/24),Math.round(H/24)), tx=tiny.getContext('2d');
    if(opt.font){try{const f=new FontFace('KeeplySub',opt.font);await f.load();self.fonts.add(f);}catch{}}

    const vbr={540:2.8e6,720:4.5e6,1080:8e6}[opt.res]||4.5e6;
    let format,vcodec,acodec,ext;
    if(await canEncodeVideo('avc',{width:W,height:H,bitrate:vbr})){
      format=new Mp4OutputFormat({fastStart:false}); vcodec='avc'; ext='mp4';
      acodec=await canEncodeAudio('aac',{numberOfChannels:2,sampleRate:AR})?'aac':'opus';
    }else{
      format=new WebMOutputFormat(); vcodec=await canEncodeVideo('vp9',{width:W,height:H,bitrate:vbr})?'vp9':'vp8';
      acodec='opus'; ext='webm';
    }
    const dir=await navigator.storage.getDirectory();
    const fname=name+'.'+ext;
    const handle=await dir.getFileHandle(fname,{create:true});
    const output=new Output({format,target:new StreamTarget(await handle.createWritable(),{chunked:true})});
    const hw=await canEncodeVideo(vcodec,{width:W,height:H,bitrate:vbr,hardwareAcceleration:'prefer-hardware'});
    const vsrc=new CanvasSource(canvas,{codec:vcodec,bitrate:vbr,hardwareAcceleration:hw?'prefer-hardware':'no-preference',keyFrameInterval:2,latencyMode:'quality'});
    output.addVideoTrack(vsrc,{frameRate:FPS});

    // musik latar (diulang bila lebih pendek dari klip)
    let music=null;
    if(assets.music){
      const m=await tracks(assets.music);
      if(m.a&&await m.a.canDecode()){
        const d=Math.min(await m.input.computeDuration(),dur);
        music={d,L:new Float32Array(Math.ceil(d*AR)),R:new Float32Array(Math.ceil(d*AR))};
        for await(const c of audioChunks(m.a,0,d))mixInto(music.L,music.R,c,0,1);
      }
    }
    const hasA=(a&&await a.canDecode())||music;
    let asrc=null;
    if(hasA){asrc=new AudioSampleSource({codec:acodec,bitrate:128e3});output.addAudioTrack(asrc);}
    await output.start();

    const total=Math.max(1,Math.round(dur*FPS));
    const times=function*(){for(let i=0;i<total;i++)yield start+i/FPS;};
    const sink=new CanvasSink(v,{poolSize:2});
    let gameplay=null;
    if(opt.layout==='game'&&assets.gameplay){
      const g=await tracks(assets.gameplay), gd=await g.input.computeDuration();
      gameplay=new CanvasSink(g.v,{poolSize:2}).canvasesAtTimestamps((function*(){for(let i=0;i<total;i++)yield (i/FPS)%gd;})());
    }

    // audio ditulis per 1 detik, berselang dengan video, agar memori tetap kecil
    const it=a&&hasA?audioChunks(a,start,end):null;
    let pending=null, done=false;
    async function writeAudio(sec){
      const len=Math.min(AR,Math.round(dur*AR)-sec*AR); if(len<=0)return;
      const L=new Float32Array(len),R=new Float32Array(len), t0=start+sec;
      while(it&&!done){
        if(!pending){const n=await it.next(); if(n.done){done=true;break;} pending=n.value;}
        mixInto(L,R,pending,t0,1);
        if(pending.ts+pending.L.length/pending.rate>t0+len/AR)break;
        pending=null;
      }
      if(music){const off=sec*AR, n=music.L.length;
        for(let i=0;i<len;i++){const k=(off+i)%n;L[i]+=music.L[k]*opt.musicVol;R[i]+=music.R[k]*opt.musicVol;}}
      const data=new Float32Array(len*2);
      for(let i=0;i<len;i++){data[i]=Math.max(-1,Math.min(1,L[i]));data[len+i]=Math.max(-1,Math.min(1,R[i]));}
      const s=new AudioSample({data,format:'f32-planar',numberOfChannels:2,sampleRate:AR,timestamp:sec});
      await asrc.add(s); s.close();
    }

    let i=0, lastFrame=null, t0=performance.now();
    for await(const wrapped of sink.canvasesAtTimestamps(times())){
      const t=i/FPS;
      if(asrc&&i%FPS===0)await writeAudio(i/FPS);
      const frame=wrapped?wrapped.canvas:lastFrame; lastFrame=frame;
      let game=null; if(gameplay){const g=(await gameplay.next()).value;game=g&&g.canvas;}
      draw(ctx,W,H,{frame,game,tiny,tx,t,dur,clip,opt,logo:assets.logo});
      await vsrc.add(t,1/FPS);   // menunggu encoder, jadi tidak ada frame yang dibuang
      i++;
      if(i%10===0)prog({p:i/total,eta:(performance.now()-t0)/i*(total-i)/1000});
    }
    await output.finalize();
    // gambar sampul
    ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
    const cover=await sink.getCanvas(start+Math.min(1,dur/2));
    draw(ctx,W,H,{frame:cover&&cover.canvas,tiny,tx,t:Math.min(1,dur/2),dur,clip,opt,logo:assets.logo});
    const small=new OffscreenCanvas(Math.round(W/3),Math.round(H/3));
    small.getContext('2d').drawImage(canvas,0,0,small.width,small.height);
    return {fname,thumb:await small.convertToBlob({type:'image/jpeg',quality:.8})};
  }
};

function size(ratio,res){
  const s=+res||720;
  return {'9:16':[s,s*16/9],'16:9':[s*16/9,s],'1:1':[s,s],'4:5':[s,s*5/4]}[ratio].map(n=>Math.round(n/2)*2);
}
// potong-isi (cover) dengan titik fokus horizontal fx (0..1)
function cover(ctx,img,x,y,w,h,fx=.5,zoom=1,fy=.5){
  const s=Math.max(w/img.width,h/img.height)*zoom, sw=w/s, sh=h/s;
  const sx=Math.max(0,Math.min(img.width-sw,fx*img.width-sw/2));
  const sy=Math.max(0,Math.min(img.height-sh,fy*img.height-sh/2));
  ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);
}
// blur murah: perkecil lalu perbesar (jauh lebih ringan daripada ctx.filter)
function blurBg(ctx,W,H,tiny,tx,img){
  cover(tx,img,0,0,tiny.width,tiny.height);
  ctx.imageSmoothingQuality='high'; ctx.drawImage(tiny,0,0,W,H);
  ctx.fillStyle='rgba(0,0,0,.35)'; ctx.fillRect(0,0,W,H);
}
function faceX(clip,t){
  const f=clip.faces; if(!f||!f.length)return (clip.focus??50)/100;
  let p=f[0];
  for(const q of f){if(q.t>t){const k=Math.min(1,Math.max(0,(t-p.t)/Math.max(.01,q.t-p.t)));
    return Math.abs(q.x-p.x)>.18?p.x:p.x+(q.x-p.x)*k;} p=q;}
  return p.x;
}
function draw(ctx,W,H,o){
  const {frame,game,tiny,tx,t,dur,clip,opt,logo}=o;
  ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  if(frame){
    const zoom=opt.fx==='zoom'?1+.06*(t/dur):1;
    let L=clip.layoutUsed||opt.layout;
    if(L==='auto')L=frame.width>frame.height*1.2&&H>W?'fit':'face';
    if(L==='fit'||L==='square'){
      blurBg(ctx,W,H,tiny,tx,frame);
      const ar=L==='square'?1:frame.width/frame.height;
      let w=W,h=W/ar; if(h>H){h=H;w=H*ar;}
      cover(ctx,frame,(W-w)/2,(H-h)/2,w,h,.5,zoom);
    }else if(L==='split'){
      const sx=clip.splitX||[.27,.73];cover(ctx,frame,0,0,W,H/2,sx[0],zoom*1.5,.4); cover(ctx,frame,0,H/2,W,H/2,sx[1],zoom*1.5,.4);
      ctx.fillStyle='#000';ctx.fillRect(0,H/2-2,W,4);
    }else if(L==='game'&&game){
      cover(ctx,frame,0,0,W,H/2,faceX(clip,t),zoom); cover(ctx,game,0,H/2,W,H/2);
    }else cover(ctx,frame,0,0,W,H,faceX(clip,t),zoom);
  }
  const u=Math.min(W,H)/720;
  if(logo){const w=W*.18,h=w*logo.height/logo.width,m=24*u;ctx.globalAlpha=.9;
    ctx.drawImage(logo,opt.logoPos==='kiri'?m:W-w-m,m,w,h);ctx.globalAlpha=1;}
  if(opt.hook!=='off'&&clip.title&&t<3.5)hook(ctx,W,H,u,clip.title,opt.hook,Math.min(1,t/.2,(3.5-t)/.3));
  subtitle(ctx,W,H,u,clip,t,opt);
  if(opt.fx==='bar'){ctx.fillStyle=opt.color;ctx.fillRect(0,H-10*u,W*t/dur,10*u);}
}
function wrap(ctx,words,max){
  const lines=[[]];let w=0;const sp=ctx.measureText(' ').width;
  for(const word of words){const m=ctx.measureText(word.s).width;
    if(w&&w+sp+m>max){lines.push([]);w=0;} lines.at(-1).push({...word,w:m});w+=(w?sp:0)+m;}
  return lines.map(l=>({l,w:l.reduce((a,b)=>a+b.w,0)+sp*(l.length-1),sp}));
}
function box(ctx,x,y,w,h,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function hook(ctx,W,H,u,text,style,alpha){
  ctx.save();ctx.globalAlpha=Math.max(0,alpha);
  const fs=46*u;ctx.font=`800 ${fs}px KeeplySub,system-ui,sans-serif`;ctx.textBaseline='middle';
  const lines=wrap(ctx,text.split(/\s+/).map(s=>({s})),W*.8).slice(0,3), lh=fs*1.25, y=H*.14;
  const bw=Math.max(...lines.map(l=>l.w))+44*u, bh=lines.length*lh+28*u;
  if(style==='kartu')box(ctx,(W-bw)/2,y,bw,bh,16*u,'#fff');
  if(style==='pita')box(ctx,0,y,W,bh,0,'#e11d48');
  lines.forEach((ln,i)=>{
    const cy=y+14*u+lh*(i+.5), s=ln.l.map(a=>a.s).join(' ');ctx.textAlign='center';
    if(style==='polos'){ctx.lineWidth=fs*.18;ctx.strokeStyle='#000';ctx.lineJoin='round';ctx.strokeText(s,W/2,cy);}
    ctx.fillStyle=style==='kartu'?'#111':'#fff';ctx.fillText(s,W/2,cy);
  });
  ctx.restore();
}
function subtitle(ctx,W,H,u,clip,t,opt){
  if(opt.sub==='off'||!clip.groups)return;
  const g=clip.groups.find(g=>t>=g.s&&t<g.e+.15); if(!g)return;
  const scale={kecil:.8,auto:1,besar:1.3}[opt.subSize];
  const fs=(opt.sub==='casual'?52:opt.sub==='besar'?68:44)*u*scale;
  ctx.save();ctx.font=`800 ${fs}px KeeplySub,system-ui,sans-serif`;ctx.textBaseline='middle';ctx.textAlign='left';ctx.lineJoin='round';
  const words=g.w.map(w=>({s:opt.caps?w.t.toUpperCase():w.t,a:w.s}));
  let act=-1;words.forEach((w,i)=>{if(t>=w.a)act=i;});
  const lines=wrap(ctx,words,W*.84), lh=fs*1.3;
  let y=H*(W>H?.82:.72)-lines.length*lh/2, n=0;
  for(const ln of lines){
    let x=(W-ln.w)/2; const cy=y+lh/2;
    if(opt.subBg==='bg'&&opt.sub!=='pill')box(ctx,x-14*u,y+2*u,ln.w+28*u,lh-4*u,10*u,'rgba(0,0,0,.82)');
    for(const w of ln.l){
      const on=n===act;
      if(opt.sub==='pill'&&on)box(ctx,x-7*u,y+4*u,w.w+14*u,lh-8*u,10*u,opt.color);
      if(opt.subBg==='outline'||opt.sub==='pill'){ctx.lineWidth=fs*.2;ctx.strokeStyle='#000';if(!(opt.sub==='pill'&&on))ctx.strokeText(w.s,x,cy);}
      if(opt.sub==='neon'){ctx.shadowColor=opt.color;ctx.shadowBlur=18*u;}
      ctx.fillStyle=on&&opt.sub!=='pill'?opt.color:'#fff';ctx.fillText(w.s,x,cy);ctx.shadowBlur=0;
      x+=w.w+ln.sp;n++;
    }
    y+=lh;
  }
  ctx.restore();
}
