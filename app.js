const VERSION='1.2';
const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P={menu:'M4 6h16M4 12h16M4 18h16',x:'M6 6l12 12M18 6L6 18',plus:'M12 5v14M5 12h14',clip:'M4 10h16v9H4zM4 10l-1-4 15-3 1 4zM8 5l3 4M13 4l3 4',
pal:'M12 3a9 9 0 100 18c2 0 1-3 2-4s7 1 7-5-5-9-9-9zM8 10h.01M12 7h.01M16 10h.01',user:'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
help:'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 115 0c0 2-2.500 1.500-2.500 3.500M12 17h.01',book:'M5 4h14v16H5zM9 4v8l2-2 2 2V4',
bell:'M6 16V10a6 6 0 1112 0v6l2 2H4zM10 21h4',up:'M12 16V4M8 8l4-4 4 4M4 15v5h16v-5',down:'M12 4v12M8 12l4 4 4-4M4 20h16',chev:'M9 5l7 7-7 7',back:'M19 12H5M11 6l-6 6 6 6',sun:'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1'};
const icon=n=>`<svg viewBox="0 0 24 24"><path d="${P[n]}"/></svg>`;
const KIPI=`<svg viewBox="0 0 64 64"><path fill="#2ee6a6" d="M12 14a10 10 0 0110-10h20a10 10 0 0110 10v46L32 49 12 60z"/><circle cx="24" cy="24" r="6" fill="#fff"/><circle cx="40" cy="24" r="6" fill="#fff"/><circle cx="25" cy="25" r="2.8" fill="#111"/><circle cx="39" cy="25" r="2.8" fill="#111"/><path d="M26 35q6 6 12 0" stroke="#06281c" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
function toast(m,ms=3500){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(t.h);t.h=setTimeout(()=>t.style.display='none',ms);}

/* ---------- penyimpanan ---------- */
const dbp=new Promise((ok,no)=>{const r=indexedDB.open('keeply',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
async function kv(mode,fn){const db=await dbp;return new Promise((ok,no)=>{const tx=db.transaction('kv',mode),r=fn(tx.objectStore('kv'));tx.oncomplete=()=>ok(r.result);tx.onerror=tx.onabort=()=>no(tx.error);});}
const dget=k=>kv('readonly',s=>s.get(k)), dset=(k,v)=>kv('readwrite',s=>s.put(v,k)), ddel=k=>kv('readwrite',s=>s.delete(k));
const DEF={count:3,order:'best',min:30,max:90,layout:'auto',ratio:'9:16',res:'720',sub:'default',subSize:'auto',subBg:'bg',caps:true,color:'#ffd60a',hook:'kartu',lang:'indonesian',quality:'cepat',music:false,musicVol:.15,fx:'off',logoPos:'kanan'};
const load=(k,d)=>{try{return {...d,...JSON.parse(localStorage.getItem(k)||'{}')};}catch{return {...d};}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
const opt=load('keeply.opt',DEF), me=load('keeply.me',{name:'Kreator',theme:'dark',photo:'',notif:false});
let clips=[], source=null, info=null, range=null, job=null;

/* ---------- worker ---------- */
let rw=null,aw=null;const waits=new Map();let seq=0;
function make(url){const w=new Worker(url,{type:'module'});w.onmessage=e=>{const {id,progress,ok,result,error}=e.data,p=waits.get(id);if(!p)return;
  if(progress!==undefined){p.prog?.(progress);return;}waits.delete(id);ok?p.ok(result):p.no(new Error(error));};
  w.onerror=e=>{for(const [k,p] of waits)if(p.w===w){p.no(new Error(e.message||'Mesin berhenti (memori HP penuh?)'));waits.delete(k);}};return w;}
function call(w,cmd,args,prog,transfer){return new Promise((ok,no)=>{const id=++seq;waits.set(id,{ok,no,prog,w});w.postMessage({id,cmd,args},transfer||[]);});}
const R=(c,a,p)=>call(rw||=make('render.js'),c,a,p);
const AI=(a,p)=>call(aw||=make('ai.js'),'asr',a,p,[a.pcm.buffer]);
function killWorkers(){rw?.terminate();aw?.terminate();rw=aw=null;for(const p of waits.values())p.no(new Error('dibatalkan'));waits.clear();}

/* ---------- pilih momen ---------- */
function pickMoments(energy,from,to,n,min,max,bonus){
  const total=to-from, len=Math.min(total,Math.max(min,Math.min(max,(min+max)/2)));
  const sorted=[...energy].sort((a,b)=>a-b), loud=sorted[Math.floor(sorted.length*.8)]||1e-6;
  const at=t=>energy[Math.max(0,Math.min(energy.length-1,Math.round(t*2)))]||0;
  const quiet=(t,r)=>{let best=t,v=1e9;for(let x=Math.max(0,t-r);x<=Math.min(total,t+r);x+=.5){const s=at(x)+Math.abs(x-t)*loud*.02;if(s<v){v=s;best=x;}}return best;};
  const cands=[];
  for(let s=0;s+len<=total+.01;s+=2){let sum=0,sq=0,talk=0,m=0;
    for(let i=Math.floor(s*2);i<Math.floor((s+len)*2)&&i<energy.length;i++){const e=energy[i];sum+=e;sq+=e*e;talk+=e>loud*.25;m++;}
    const mean=sum/(m||1);cands.push({s,score:talk/(m||1)+mean/loud+Math.sqrt(Math.max(0,sq/(m||1)-mean*mean))/loud+(bonus?bonus(from+s,len):0)});}
  cands.sort((a,b)=>b.score-a.score);
  const out=[];
  for(const c of cands){if(out.length>=n)break;
    let a=quiet(c.s,4),b=quiet(a+len,6);b=Math.min(total,Math.max(a+Math.min(min,total),Math.min(b,a+max)));
    if(out.every(o=>b<=o.start-from+1||a>=o.end-from-1))out.push({start:from+a,end:from+b,score:c.score});}
  if(!out.length)out.push({start:from,end:from+Math.min(total,max),score:0});
  return out;
}
function toGroups(chunks,dur){
  const words=chunks.map(c=>({t:c.text.trim(),s:c.timestamp[0]??0,e:c.timestamp[1]??c.timestamp[0]+.4})).filter(w=>w.t&&w.s<dur);
  const g=[];let cur=[];
  const flush=()=>{if(cur.length){g.push({s:cur[0].s,e:cur.at(-1).e,w:cur});cur=[];}};
  for(const w of words){if(cur.length&&(w.s-cur.at(-1).e>.6||cur.length>=4))flush();cur.push(w);if(/[.?!]$/.test(w.t))flush();}
  flush();return g;
}
const hookFrom=g=>{const s=g.flatMap(x=>x.w.map(w=>w.t)).slice(0,7).join(' ').replace(/[.,;:]+$/,'');return s?s[0].toUpperCase()+s.slice(1):'';};

/* ---------- wajah (lokal, tanpa internet) ---------- */
async function faces(file,start,end){
  try{
    const F=await import('./face.js');await F.load();
    const vid=document.createElement('video');vid.muted=true;vid.preload='auto';vid.playsInline=true;const url=URL.createObjectURL(file);vid.src=url;
    const once=ev=>new Promise((ok,no)=>{const h=setTimeout(()=>no(new Error('timeout')),8000);vid.addEventListener(ev,()=>{clearTimeout(h);ok();},{once:true});});
    await once('loadeddata');
    const cv=document.createElement('canvas'),k=Math.min(1,640/vid.videoWidth);cv.width=Math.round(vid.videoWidth*k);cv.height=Math.round(vid.videoHeight*k);
    const cx=cv.getContext('2d'),out=[];let lastX=.5;
    for(let t=start;t<end;t+=1.5){const w=once('seeked');vid.currentTime=t;await w;cx.drawImage(vid,0,0,cv.width,cv.height);
      const f=await F.detect(cv);
      if(f.length){const big=[...f].sort((a,b)=>b.w-a.w)[0];lastX=lastX*.35+big.x*.65;}
      out.push({t:t-start,x:lastX,n:f.length,xs:f.slice(0,2).map(a=>a.x)});}
    URL.revokeObjectURL(url);return out;
  }catch(e){console.warn('wajah',e);return null;}
}
function decideLayout(c,o){
  if(o.layout!=='auto')return o.layout;
  if(!(c.ar>1.2))return 'face';
  const f=c.faces;if(!f||!f.length)return 'fit';
  const two=f.filter(s=>s.n>=2&&s.xs.length>=2&&s.xs[1]-s.xs[0]>.25);
  if(two.length/f.length>.3){const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];c.splitX=[med(two.map(s=>s.xs[0])),med(two.map(s=>s.xs[1]))];return 'split';}
  return f.filter(s=>s.n>=1).length/f.length>.25?'face':'fit';
}

/* ---------- tahan hidup saat layar mati / pindah aplikasi ---------- */
// Chrome jarang membekukan halaman yang sedang memutar suara. Suara ini sangat pelan (nyaris tak terdengar).
let alive=null;
function toneUrl(){
  const rate=8000,n=rate*10,b=new DataView(new ArrayBuffer(44+n*2));
  const str=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));
  str(0,'RIFF');b.setUint32(4,36+n*2,true);str(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);
  b.setUint32(24,rate,true);b.setUint32(28,rate*2,true);b.setUint16(32,2,true);b.setUint16(34,16,true);str(36,'data');b.setUint32(40,n*2,true);
  for(let i=0;i<n;i++)b.setInt16(44+i*2,Math.round(Math.sin(2*Math.PI*40*i/rate)*110),true);
  return URL.createObjectURL(new Blob([b],{type:'audio/wav'}));
}
function startAlive(){           // harus dipanggil langsung dari sentuhan tombol
  if(!alive){alive=new Audio(toneUrl());alive.loop=true;}
  alive.play().catch(()=>{});
  if(navigator.mediaSession){navigator.mediaSession.metadata=new MediaMetadata({title:'Keeply sedang merender',artist:'Jangan geser aplikasi dari daftar terbaru',artwork:[{src:'icon-512.png',sizes:'512x512',type:'image/png'}]});
    for(const a of ['play','pause'])try{navigator.mediaSession.setActionHandler(a,()=>alive.play());}catch{}}
}
function stopAlive(){alive?.pause();if(navigator.mediaSession)navigator.mediaSession.metadata=null;}

async function transcribe(pcm,o,onp){
  const ask=(threads,data)=>AI({pcm:data,lang:o.lang,quality:o.quality,threads},onp);
  const cores=crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;
  try{return await ask(cores,pcm.slice());}
  catch(e){if(cores===1||e.message==='dibatalkan')throw e;aw?.terminate();aw=null;return await ask(1,pcm);}
}
/* ---------- instruksi AI: cari momen sesuai kata/topik ---------- */
const STOP=new Set('yang dan di ke dari untuk tentang cari carikan klip momen bagian saat ketika bahas membahas pembahasan topik yg dg dengan atau pada itu ini aja saja tolong buat buatkan video'.split(' '));
const TOPIC=[[/lucu|ketawa|kocak|humor/,'haha wkwk lucu ketawa kocak gokil receh ngakak'],[/uang|bisnis|cuan|duit|kaya/,'uang bisnis cuan duit profit untung gaji investasi rupiah juta miliar'],[/tips|trik|cara/,'tips trik cara rahasia kunci langkah'],[/sedih|haru|nangis/,'sedih nangis haru kehilangan menyesal'],[/motivasi|semangat|sukses/,'semangat sukses bangkit berjuang mimpi gagal'],[/debat|kontroversi|marah|konflik/,'salah bohong marah debat kontroversi tidak setuju'],[/takut|horor|seram|mistis/,'takut seram hantu mistis ngeri']];
function keywords(text){
  const low=text.toLowerCase(),k=new Set(low.split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3&&!STOP.has(w)));
  for(const [re,w] of TOPIC)if(re.test(low))w.split(' ').forEach(x=>k.add(x));
  return [...k];
}
async function transcribeRange(from,to){
  const key=`tr:${source.name}:${source.size}:${Math.round(from)}:${Math.round(to)}:${opt.lang}:${opt.quality}`;
  const hit=await dget(key).catch(()=>null);if(hit)return hit;
  const words=[],STEP=120;
  for(let s=from;s<to;s+=STEP){
    const e=Math.min(to,s+STEP),frac=(s-from)/(to-from),part=(e-s)/(to-from);
    status(`Membaca isi video ${Math.round(frac*100)}%…`,.1+.5*frac);
    const pcm=await R('pcm',{file:source,start:s,end:e});
    const ch=await transcribe(pcm,opt,p=>status(p.download!==undefined?`Mengunduh AI (sekali saja) ${Math.round(p.download*100)}% dari ${Math.round(p.mb)} MB`:`Membaca isi video ${Math.round(frac*100)}%…`,.1+.5*frac));
    for(const c of ch){const t=c.text.trim();if(!t)continue;const a=(c.timestamp[0]??0)+s;words.push({t,s:a,e:(c.timestamp[1]??c.timestamp[0]+.4)+s});}
  }
  try{await dset(key,words);}catch{}
  return words;
}

/* ---------- proses utama ---------- */
let lock=null;
async function keepAwake(){try{if(job&&document.visibilityState==='visible')lock=await navigator.wakeLock?.request('screen');}catch{}}
document.addEventListener('visibilitychange',keepAwake);
addEventListener('beforeunload',e=>{if(job)e.preventDefault();});
function status(text,p){if(!job)return;job.text=text;if(p!==undefined)job.p=p;const t=$('#jobText');if(t){t.textContent=job.text;$('#jobBar').style.width=(job.p*100)+'%';}}
async function assets(){
  const logoBlob=await dget('logo');
  return {logo:logoBlob?await createImageBitmap(logoBlob):null,music:opt.music?await dget('music')||null:null,gameplay:await dget('gameplay')||null};
}
async function renderClip(c,o,label,base,span){
  const t0=Date.now();
  const font=await dget('font');
  const r=await R('render',{file:source,clip:c,opt:{...o,font:font?await font.arrayBuffer():null},name:c.id,assets:await assets()},
    ({p,eta})=>status(`${label}: merender ${Math.round(p*100)}% · sisa ±${eta>90?Math.ceil(eta/60)+' menit':Math.ceil(eta)+' detik'}`,base+span*p));
  Object.assign(c,{fname:r.fname,thumb:r.thumb,done:true,error:'',sec:Math.round((Date.now()-t0)/1000)});
}
const persist=()=>dset('clips',clips);
async function run(todo){
  if(!todo.length)return;
  job={text:'Menyiapkan…',p:0};location.hash='#klip';view();keepAwake();
  try{
    for(let i=0;i<todo.length;i++){
      const c=todo[i], o=c.opt, label=`Klip ${i+1}/${todo.length}`, base=i/todo.length, span=1/todo.length;
      if(!c.groups&&o.sub!=='off'&&c.hasAudio){
        try{status(`${label}: mengambil suara…`,base);
          const pcm=await R('pcm',{file:source,start:c.start,end:c.end});
          const chunks=await transcribe(pcm,o,p=>status(p.download!==undefined?`Mengunduh AI subtitle (sekali saja) ${Math.round(p.download*100)}% dari ${Math.round(p.mb)} MB`:`${label}: AI sedang mendengarkan…`,base+span*.15));
          c.groups=toGroups(chunks,c.end-c.start);
          if(!c.title)c.title=hookFrom(c.groups);
        }catch(e){if(e.message==='dibatalkan')throw e;aw?.terminate();aw=null;console.warn(e);toast('Subtitle AI gagal (cek internet untuk unduhan pertama). Klip tetap dibuat.',6000);}
        await persist();
      }
      if(c.faces===null||c.faces===undefined){if(['auto','face','game'].includes(o.layout)&&!(o.layout==='auto'&&!(c.ar>1.2))){status(`${label}: mencari wajah…`,base+span*.25);c.faces=await faces(source,c.start,c.end);if(!c.faces)toast('Deteksi wajah gagal. Posisi potong tengah dipakai.',5000);}}
      c.layoutUsed=decideLayout(c,o);
      try{await renderClip(c,o,label,base+span*.3,span*.7);}
      catch(e){if(e.message==='dibatalkan')throw e;c.error=e.message;rw?.terminate();rw=null;}
      await persist();view();
    }
    const bad=todo.filter(c=>c.error).length;
    toast(bad?`${bad} klip gagal. Lihat keterangannya.`:'Semua klip selesai 🎉');
    if(me.notif&&window.Notification&&Notification.permission==='granted')
      (await navigator.serviceWorker?.getRegistration())?.showNotification('Keeply',{body:'Klip kamu sudah jadi',icon:'icon-192.png'});
  }catch(e){if(e.message!=='dibatalkan')toast(e.message,6000);}
  finally{job=null;stopAlive();lock?.release().catch(()=>{});view();}
}
async function createClips(){
  startAlive();
  if(opt.layout==='game'&&!await dget('gameplay')){const f=await pickFile('video/*');if(!f)return stopAlive(),toast('Gameplay butuh satu video pendamping.');await dset('gameplay',f);}
  job={text:'Mencari momen terbaik…',p:0};location.hash='#klip';view();keepAwake();
  let todo=[];
  try{
    navigator.storage.persist?.();
    const energy=await R('energy',{file:source,start:range[0],end:range[1]},p=>status('Mencari momen terbaik… '+Math.round(p*100)+'%',p*.1));
    const instr=(opt.instr||'').trim();let words=null,bonus=null;
    if(instr&&info.hasAudio){
      words=await transcribeRange(range[0],range[1]);
      const kw=keywords(instr),hits=words.filter(w=>kw.some(k=>w.t.toLowerCase().includes(k))).map(w=>w.s);
      if(hits.length)bonus=(s,len)=>{let n=0;for(const h of hits)if(h>=s&&h<s+len)n++;return Math.min(4,n/(len/15));};
      else toast(`Kata "${instr}" tidak ditemukan di video. Memakai momen terbaik.`,6000);
    }
    let m=pickMoments(energy,range[0],range[1],opt.count,opt.min,opt.max,bonus);
    if(opt.order==='time')m.sort((a,b)=>a.start-b.start);
    const stamp=Date.now();
    todo=m.map((x,i)=>{
      const g=words?toGroups(words.filter(w=>w.s>=x.start&&w.s<x.end).map(w=>({text:w.t,timestamp:[w.s-x.start,w.e-x.start]})),x.end-x.start):null;
      return {id:`k${stamp}_${i+1}`,start:x.start,end:x.end,title:g?hookFrom(g):'',groups:g&&g.length?g:null,faces:null,focus:50,hasAudio:info.hasAudio,ar:info.width/info.height,source:source.name,opt:{...opt},done:false};});
    clips.unshift(...todo);
    await persist();
    try{await dset('source',source);}catch{toast('Ruang HP kurang: render tidak bisa dilanjutkan jika aplikasi ditutup.');}
  }catch(e){job=null;stopAlive();if(e.message!=='dibatalkan')toast(e.message,6000);return view();}
  job=null;run(todo);
}
function pickFile(accept){return new Promise(ok=>{const i=document.createElement('input');i.type='file';i.accept=accept;i.onchange=()=>ok(i.files[0]||null);i.oncancel=()=>ok(null);i.click();});}
function cancel(){killWorkers();job=null;stopAlive();view();}

/* ---------- berkas hasil ---------- */
async function fileOf(c){const d=await navigator.storage.getDirectory();return (await d.getFileHandle(c.fname)).getFile();}
const niceName=c=>'Keeply '+(c.title||c.id).replace(/[^\p{L}\p{N} ]/gu,'').trim().slice(0,40)+'.'+c.fname.split('.').pop();
async function download(c){
  const f=await fileOf(c),a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=niceName(c);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('Disimpan ke folder Unduhan. Tidak memakai kuota.');
}
async function share(c){
  const f=await fileOf(c),file=new File([f],niceName(c),{type:f.name.endsWith('mp4')?'video/mp4':'video/webm'});
  if(navigator.canShare?.({files:[file]}))navigator.share({files:[file]}).catch(()=>{});else download(c);
}
async function remove(c){
  if(!confirm('Hapus klip ini?'))return;
  try{await (await navigator.storage.getDirectory()).removeEntry(c.fname);}catch{}
  clips=clips.filter(x=>x!==c);await persist();closeSheet();view();
}

/* ---------- sheet ---------- */
function sheet(title,html,bind){const b=$('#sheetBody');b.innerHTML=`<div class="head"><h3>${title}</h3><button class="ib" data-close aria-label="Tutup">${icon('x')}</button></div>${html}`;
  $('#sheet').classList.add('open');$('[data-close]',b).onclick=closeSheet;bind?.(b);}
function closeSheet(){$$('#sheetBody video').forEach(v=>{v.pause();URL.revokeObjectURL(v.src);});$('#sheet').classList.remove('open');$('#sheetBody').innerHTML='';}
$('#sheet').onclick=e=>{if(e.target.id==='sheet')closeSheet();};
const set=(k,v)=>{opt[k]=v;save('keeply.opt',opt);};

const LAYOUTS={auto:'Auto',fit:'Fit Penuh + Blur',square:'Crop 1:1 + Blur',split:'Split',game:'Gameplay',face:'Fokus Wajah'};
const SUBS={default:'Default',casual:'Casual',pill:'Pill',neon:'Neon',besar:'Besar',off:'Tanpa'};
const HOOKS={kartu:'Kartu',polos:'Polos',pita:'Pita',off:'Mati'};
const COLORS=['#ffffff','#111111','#ffd60a','#ff7a00','#ff2d2d','#8b3dff','#1e90ff','#00c853'];
const box=(w,h,extra='')=>`<i style="width:${w};height:${h};${extra}"></i>`;
const layoutDemo=k=>`<div class="demo"><div class="phone">${{auto:'<b style="font-size:18px">✦</b>',fit:box('100%','24px'),square:box('100%','40px'),split:box('100%','50%','border-bottom:2px solid #fff')+box('100%','50%'),game:box('100%','50%')+box('100%','50%','background:#3fa45b'),face:box('24px','24px','border-radius:50%;margin:auto;background:#e3b08c')}[k]}</div></div>`;
function subDemo(k){const c=opt.color;return `<div class="demo">${k==='off'?'—':k==='pill'?`Ini <span style="background:${c};color:#000;border-radius:5px;padding:0 4px">yang</span> penting`:`<span style="${k==='default'?'background:#000;padding:2px 6px;':''}${k==='neon'?`text-shadow:0 0 8px ${c};`:''}font-size:${k==='besar'?16:11}px"><span style="color:${c}">HOOK</span> KUNCI</span>`}</div>`;}
function grid(key,map,demo,cls=''){return `<div class="grid ${cls}">${Object.entries(map).map(([k,n])=>`<button class="opt ${String(opt[key])===k?'on':''}" data-k="${key}" data-v="${k}">${demo?demo(k):''}${n}</button>`).join('')}</div>`;}
function bindOpts(b,again){$$('[data-k]',b).forEach(x=>x.onclick=()=>{let v=x.dataset.v;if(v==='true'||v==='false')v=v==='true';set(x.dataset.k,v);again();});}
const openLayout=async()=>{const gp=await dget('gameplay');return sheet('Rasio &amp; tampilan',`<p class="mut small">Rasio</p>${grid('ratio',{'9:16':'9:16','16:9':'16:9','1:1':'1:1','4:5':'4:5'},null,'two')}<h2>Tampilan</h2>${grid('layout',LAYOUTS,layoutDemo)}<p class="mut small" style="margin-top:12px">Auto memilih tata letak dari bentuk video. Fokus Wajah mengikuti wajah. Gameplay menaruh wajah di atas dan video gameplay pilihanmu di bawah.</p>
${opt.layout==='game'?`<label class="pill" style="margin-top:10px">${gp?'Gameplay: '+esc(gp.name.slice(0,22))+' (ganti)':'Pilih video gameplay'}<input type="file" hidden accept="video/*" id="gpf"></label>`:''}`,b=>{bindOpts(b,()=>{openLayout();view();});$('#gpf',b)&&($('#gpf',b).onchange=async e=>{if(e.target.files[0]){await dset('gameplay',e.target.files[0]);openLayout();}});});};
const openInstr=()=>sheet('Instruksi AI',`<p class="mut small">Tulis topik atau kata yang ingin dicari. Keeply membaca isi video, lalu memilih bagian yang membahasnya. Kosongkan untuk momen terbaik otomatis.</p>
<textarea class="field" id="ins" rows="3" maxlength="120" placeholder="Contoh: bahas soal uang">${esc(opt.instr||'')}</textarea>
<div class="wraprow" style="margin:12px 0">${['momen lucu','soal uang & bisnis','tips & trik','motivasi','debat & konflik'].map(t=>`<button class="pill" data-chip="${t}">${t}</button>`).join('')}</div>
<p class="small mut">Butuh membaca seluruh bagian video, jadi lebih lama. Pakai <b>Pilih bagian video</b> untuk mempersempit. Hasil bacaan disimpan, jadi pembuatan kedua kalinya lebih cepat.</p>
<button class="btn ac" id="insOk" style="margin-top:12px">Simpan</button>`,b=>{
  $$('[data-chip]',b).forEach(x=>x.onclick=()=>$('#ins',b).value=x.dataset.chip);
  $('#insOk',b).onclick=()=>{set('instr',$('#ins',b).value.trim());closeSheet();view();};});
const openSub=()=>sheet('Gaya subtitle',`${grid('sub',SUBS,subDemo)}<h2>Warna &amp; ukuran</h2>${grid('subSize',{kecil:'Kecil',auto:'Otomatis',besar:'Besar'})}
<div class="seg">${[['subBg','bg','Latar hitam'],['subBg','outline','Garis tepi']].map(([k,v,n])=>`<button data-k="${k}" data-v="${v}" class="${opt[k]===v?'on':''}">${n}</button>`).join('')}</div>
<div class="seg">${[[true,'KAPITAL'],[false,'Biasa']].map(([v,n])=>`<button data-k="caps" data-v="${v}" class="${opt.caps===v?'on':''}">${n}</button>`).join('')}</div>
<p class="mut small" style="margin:8px 0">Warna sorot</p><div class="dots">${COLORS.map(c=>`<button style="background:${c}" data-k="color" data-v="${c}" class="${opt.color===c?'on':''}" aria-label="${c}"></button>`).join('')}</div>`,b=>bindOpts(b,()=>{openSub();view();}));
const openHook=()=>sheet('Judul pembuka',grid('hook',HOOKS,k=>`<div class="demo">${k==='off'?'—':`<span style="padding:3px 6px;${k==='kartu'?'background:#fff;color:#000;border-radius:4px':k==='pita'?'background:#e11d48':''}">Ternyata<br>begini</span>`}</div>`,'two'),b=>bindOpts(b,()=>{openHook();view();}));

async function openClip(c){
  let f;try{f=await fileOf(c);}catch{return toast('File klip tidak ditemukan. Buat ulang klip ini.');}
  sheet(esc(c.title||'Klip'),`<video controls playsinline src="${URL.createObjectURL(f)}"></video><p class="mut small c">${(f.size/1048576).toFixed(1)} MB · tersimpan di HP</p>
  <button class="btn ac" id="dl">${icon('down')} Unduh</button><div class="wraprow" style="margin-top:10px"><button class="pill" id="sh">Bagikan</button><button class="pill" id="ed">Edit</button><button class="pill" id="rm">Hapus</button></div>`,b=>{
    $('#dl',b).onclick=()=>download(c);$('#sh',b).onclick=()=>share(c);$('#rm',b).onclick=()=>remove(c);$('#ed',b).onclick=()=>editClip(c);});
}
function editClip(c){
  const lines=(c.groups||[]).map(g=>g.w.map(w=>w.t).join(' ')).join('\n');
  sheet('Edit klip',`<p class="small mut">Judul pembuka</p><input class="field" id="et" value="${esc(c.title)}">
  <div class="grid two" style="margin:10px 0"><label class="small mut">Mulai (detik)<input class="field" id="es" type="number" step="0.5" value="${c.start.toFixed(1)}"></label><label class="small mut">Selesai (detik)<input class="field" id="ee" type="number" step="0.5" value="${c.end.toFixed(1)}"></label></div>
  <label class="small mut">Posisi potong (dipakai bila wajah tidak terdeteksi atau digeser)<input type="range" id="ef" min="0" max="100" value="${c.focus}" style="width:100%"></label>
  <p class="small mut">Subtitle (satu baris = satu tampilan)</p><textarea class="field" id="ex" rows="8">${esc(lines)}</textarea>
  <p class="small mut" style="margin:8px 0">Gaya mengikuti pengaturan di halaman Buat Klip saat ini.</p><button class="btn ac" id="er">Render ulang</button>`,b=>{
    $('#er',b).onclick=async()=>{
      if(job)return toast('Tunggu proses yang sedang berjalan.');
      startAlive();
      const src=source&&source.name===c.source?source:await dget('source');
      if(!src||src.name!==c.source)return toast(`Pilih lagi video "${c.source}" di Buat Klip, lalu ulangi.`,6000);
      source=src;
      const s=Math.max(0,+$('#es',b).value), e=+$('#ee',b).value, f=+$('#ef',b).value;
      if(!(e-s>=2))return toast('Durasi minimal 2 detik.');
      const moved=Math.abs(s-c.start)>.2||Math.abs(e-c.end)>.2;
      if(f!==c.focus)c.faces=[];
      if(moved){c.groups=null;c.faces=null;}
      else{const t=$('#ex',b).value.split('\n').map(x=>x.trim()).filter(Boolean);
        if(t.join('\n')!==lines){const old=c.groups||[], step=(c.end-c.start)/Math.max(1,t.length);
          c.groups=t.map((l,i)=>{const g=old.length===t.length?old[i]:{s:i*step,e:(i+1)*step},w=l.split(/\s+/),d=(g.e-g.s)/w.length;
            return {s:g.s,e:g.e,w:w.map((x,j)=>({t:x,s:g.s+j*d,e:g.s+(j+1)*d}))};});}}
      Object.assign(c,{start:s,end:e,focus:f,title:$('#et',b).value.trim(),opt:{...opt},done:false});
      closeSheet();await persist();run([c]);
    };});
}

/* ---------- halaman ---------- */
const mmss=s=>{s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return (h?h+':':'')+String(m).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
async function choose(file){
  if(!file)return;
  if(job)return toast('Tunggu proses yang sedang berjalan.');
  toast('Membaca video…');
  try{info=await R('probe',{file});source=file;range=[0,info.duration];location.hash='#buat';view();$('#toast').style.display='none';}
  catch(e){toast(e.message,6000);}
}
const styleRow=(id,thumb,label,val)=>`<button class="row" id="${id}"><span class="ico">${thumb}</span><span class="grow"><span class="mut small">${label}</span><br><b>${val}</b></span>${icon('chev')}</button>`;
const pillSel=(label,key,map)=>`<label class="pill">${label}<select data-sel="${key}">${Object.entries(map).map(([k,n])=>`<option value="${k}" ${String(opt[key])===k?'selected':''}>${n}</option>`).join('')}</select></label>`;
const pages={
  buat(m){
    if(!source){
      m.innerHTML=`<h1 class="c">Mau bikin klip, ${esc(me.name)}?</h1><p class="c mut">Pilih video, pilih gaya, biarkan AI bekerja.</p>
      <div class="card" style="margin-top:22px"><label class="btn ac">${icon('up')} Pilih video dari HP<input type="file" accept="video/*" id="pick" hidden></label><p class="c small mut" style="margin-top:12px">Video tidak diunggah ke mana pun.</p></div>
      <h2>Klip terbaru</h2>${clips.filter(c=>c.done).slice(0,4).map(clipRow).join('')||'<p class="mut">Belum ada.</p>'}`;
      $('#pick').onchange=e=>choose(e.target.files[0]);bindClips(m);return;
    }
    m.innerHTML=`<button class="row" id="change">${icon('back')}<b>Ganti video</b></button>
    <div class="card"><div class="row"><video muted playsinline preload="auto" style="width:150px" id="pv"></video><div class="grow"><b style="overflow-wrap:anywhere">${esc(source.name)}</b><br><span class="mut">${mmss(info.duration)}</span></div></div>
    <details><summary>Pilih bagian video</summary><div class="grid two" style="margin-top:10px"><label class="small mut">Dari (menit)<input class="field" type="number" step="0.5" id="r0" value="${(range[0]/60).toFixed(1)}"></label><label class="small mut">Sampai (menit)<input class="field" type="number" step="0.5" id="r1" value="${(range[1]/60).toFixed(1)}"></label></div></details>
    <h2>Jumlah klip</h2><div class="stepper"><button data-n="-1">−</button><span>${opt.count} klip</span><button data-n="1">+</button></div>
    <h2>Urutan klip</h2><select class="field" data-sel="order"><option value="best" ${opt.order==='best'?'selected':''}>Momen terbaik</option><option value="time" ${opt.order==='time'?'selected':''}>Sesuai urutan video</option></select>
    ${styleRow('sInstr','✎','Instruksi AI',opt.instr?esc(opt.instr.slice(0,40)):'Opsional')}
    <h2>Gaya klip</h2>${styleRow('sLayout','▯','Tampilan',LAYOUTS[opt.layout]+' · '+opt.ratio)}${styleRow('sSub',`<span style="color:${opt.color}">HOOK</span>`,'Subtitle',SUBS[opt.sub])}${styleRow('sHook','Aa','Judul pembuka',HOOKS[opt.hook])}
    <h2>Atur klip ini</h2><div class="wraprow">
      <label class="pill">Panjang klip<select id="len">${[[15,30],[30,60],[30,90],[60,120]].map(([a,b])=>`<option value="${a},${b}" ${opt.min===a&&opt.max===b?'selected':''}>${a}–${b}s</option>`).join('')}</select></label>
      ${pillSel('Kualitas','res',{540:'540p (cepat)',720:'720p',1080:'1080p (lambat)'})}
      ${pillSel('Bahasa','lang',{indonesian:'Indonesia',english:'Inggris',arabic:'Arab',javanese:'Jawa',sundanese:'Sunda',malay:'Melayu'})}
      ${pillSel('AI subtitle','quality',{cepat:'Cepat',akurat:'Akurat'})}
      <label class="pill">Musik latar<input type="checkbox" class="sw" data-sw="music" ${opt.music?'checked':''}></label>
      ${pillSel('Efek','fx',{off:'Mati',zoom:'Zoom halus',bar:'Garis progres'})}
      <a class="pill" href="#merek">Watermark &amp; lagu ${icon('chev')}</a></div>
    <p class="c small mut" style="margin-top:16px">Pastikan kamu punya hak atas video ini atau izin dari pemiliknya.</p></div>
    <div class="sticky"><div><span class="small mut">Proses di HP</span><br><b>Gratis</b></div><button class="btn ac" id="go" ${job?'disabled':''}>Buat ${opt.count} klip</button></div>`;
    const pu=URL.createObjectURL(source);urls.push(pu);$('#pv').src=pu+'#t=1';
    $('#change').onclick=()=>{source=null;view();};
    $$('[data-n]',m).forEach(b=>b.onclick=()=>{set('count',Math.max(1,Math.min(10,opt.count+ +b.dataset.n)));keep(view);});
    $('#sInstr').onclick=openInstr;$('#sLayout').onclick=openLayout;$('#sSub').onclick=openSub;$('#sHook').onclick=openHook;
    $('#len').onchange=e=>{const [a,b]=e.target.value.split(',').map(Number);set('min',a);set('max',b);};
    $$('[data-sel]',m).forEach(s=>s.onchange=()=>set(s.dataset.sel,s.value));
    $$('[data-sw]',m).forEach(s=>s.onchange=()=>{set(s.dataset.sw,s.checked);if(s.dataset.sw==='music'&&s.checked)dget('music').then(x=>x||toast('Pilih lagunya di Merek & Musik.'));});
    $('#r0').onchange=$('#r1').onchange=()=>{const a=Math.max(0,+$('#r0').value*60),b=Math.min(info.duration,+$('#r1').value*60||info.duration);range=b-a>=5?[a,b]:[0,info.duration];};
    $('#go').onclick=createClips;
  },
  klip(m){
    const pending=clips.filter(c=>!c.done);
    m.innerHTML=`<div class="head"><h1>Klip Saya</h1><button class="ib chip" id="bell" aria-label="Notifikasi">${icon('bell')}</button></div>
    ${job?`<div class="card"><b id="jobText">${esc(job.text)}</b><div class="bar"><i id="jobBar" style="width:${job.p*100}%"></i></div><p class="small mut">Boleh matikan layar atau pindah aplikasi. Jangan geser Keeply dari daftar aplikasi terbaru.</p><button class="btn line" id="stop">Batalkan</button></div>`:
      pending.length?`<div class="card"><b>${pending.length} klip belum selesai</b><p class="small mut" style="margin:6px 0 10px">Klip yang sudah jadi tetap aman.</p><button class="btn ac" id="resume">Lanjutkan</button></div>`:''}
    ${clips.length?clips.map(clipRow).join(''):`<div class="card empty"><span class="ico" style="margin:auto">${icon('clip')}</span><h2>Belum ada klip</h2><p class="mut" style="margin-bottom:20px">Yuk mulai dari tab "Buat Klip"!</p><a class="btn auto" href="#buat">${icon('plus')} Buat Klip</a></div>`}`;
    bindClips(m);
    $('#bell').onclick=async()=>{if(!window.Notification)return toast('HP ini tidak mendukung notifikasi.');me.notif=await Notification.requestPermission()==='granted';save('keeply.me',me);toast(me.notif?'Notifikasi aktif.':'Notifikasi tidak diizinkan.');};
    if($('#stop'))$('#stop').onclick=cancel;
    if($('#resume'))$('#resume').onclick=async()=>{startAlive();const src=source||await dget('source');const todo=pending.filter(c=>c.source===src?.name);
      if(!todo.length)return toast(`Pilih lagi video "${pending[0].source}" di Buat Klip, lalu tekan Lanjutkan.`,6000);source=src;run(todo);};
  },
  async merek(m){
    const items=[['logo','Watermark / logo','image/*'],['music','Musik latar','audio/*'],['gameplay','Video gameplay','video/*'],['font','Font subtitle (.ttf/.otf)','.ttf,.otf,.woff,.woff2']];
    const have=await Promise.all(items.map(i=>dget(i[0])));
    m.innerHTML=`<h1>Merek &amp; Musik</h1>${items.map(([k,n,a],i)=>`<div class="card"><h3>${n}</h3><p class="small mut" style="margin:4px 0 12px;overflow-wrap:anywhere">${have[i]?esc(have[i].name):'Belum dipilih'}</p><div class="wraprow"><label class="pill">${icon('up')} Pilih<input type="file" hidden accept="${a}" data-file="${k}"></label>${have[i]?`<button class="pill" data-del="${k}">Hapus</button>`:''}</div></div>`).join('')}
    <div class="card"><h3>Posisi logo</h3>${grid('logoPos',{kiri:'Kiri atas',kanan:'Kanan atas'},null,'two')}<h3 style="margin-top:14px">Volume musik</h3><input type="range" id="vol" min="0" max="60" value="${opt.musicVol*100}" style="width:100%"></div>`;
    $$('[data-file]',m).forEach(x=>x.onchange=async()=>{if(!x.files[0])return;try{await dset(x.dataset.file,x.files[0]);if(x.dataset.file==='music')set('music',true);view();}catch{toast('Ruang HP tidak cukup.');}});
    $$('[data-del]',m).forEach(x=>x.onclick=async()=>{await ddel(x.dataset.del);view();});
    bindOpts(m,view);$('#vol').onchange=e=>set('musicVol',e.target.value/100);
  },
  akun(m){
    m.innerHTML=`<h1>Pusat Akun</h1><div class="card"><div class="row"><label class="ava" style="width:72px;height:72px;${me.photo?`background-image:url(${me.photo})`:''}">${me.photo?'':'+'}<input type="file" hidden accept="image/*" id="photo"></label><div class="grow"><input class="field" id="name" value="${esc(me.name)}" maxlength="20"></div></div><p class="small mut">Profil hanya tersimpan di HP ini. Tidak perlu login.</p></div>
    <button class="card row" id="theme">${icon('sun')}<b>${me.theme==='dark'?'Mode Terang':'Mode Gelap'}</b></button>
    <div class="card"><h3>Penyimpanan</h3><p class="small mut" id="quota">Menghitung…</p></div>
    <div class="card"><h3>Versi ${VERSION}</h3><p class="small mut" style="margin:4px 0 12px">Cek pembaruan dari GitHub.</p><button class="btn line" id="upd">Cek pembaruan</button></div>`;
    $('#name').onchange=e=>{me.name=e.target.value.trim()||'Kreator';save('keeply.me',me);chrome();};
    $('#photo').onchange=async e=>{if(!e.target.files[0])return;const i=await createImageBitmap(e.target.files[0]),c=document.createElement('canvas');c.width=c.height=160;const s=Math.min(i.width,i.height);c.getContext('2d').drawImage(i,(i.width-s)/2,(i.height-s)/2,s,s,0,0,160,160);me.photo=c.toDataURL('image/jpeg',.85);save('keeply.me',me);view();};
    $('#theme').onclick=()=>{me.theme=me.theme==='dark'?'light':'dark';save('keeply.me',me);view();};
    navigator.storage.estimate().then(e=>{const q=$('#quota');if(q)q.textContent=`Terpakai ${(e.usage/1048576).toFixed(0)} MB dari ±${(e.quota/1073741824).toFixed(1)} GB`;});
    $('#upd').onclick=async()=>{try{const v=await (await fetch('version.json?'+Date.now(),{cache:'no-store'})).json();
      if(v.version===VERSION)return toast('Sudah versi terbaru.');
      if(job)return toast('Selesaikan render dulu.');
      for(const k of await caches.keys())if(k.startsWith('keeply-'))await caches.delete(k);
      await (await navigator.serviceWorker.getRegistration())?.update();location.reload();}catch{toast('Tidak bisa mengecek. Periksa internet.');}};
  },
  bantuan(m){
    const qa={'Cara pakai Keeply':'Tekan Buat Klip, pilih video dari HP, atur gaya, lalu tekan Buat. Hasilnya ada di Klip Saya.','Render lama':'Pilih kualitas 540p, matikan subtitle bila tidak perlu, pendekkan panjang klip, pilih AI subtitle "Cepat", tutup aplikasi lain, dan sambungkan pengisi daya.','Subtitle tidak muncul':'Unduhan pertama AI butuh internet. Setelah tersimpan bisa dipakai offline. Teks bisa dikoreksi lewat Edit.','Klip gak bisa diunduh':'Buka klip lalu tekan Unduh, atau pakai Bagikan. File ada di HP sehingga tidak memakai kuota.'};
    m.innerHTML=`<h1>Pusat Bantuan</h1><div class="card"><div class="row"><span class="ico">${KIPI}</span><div><h3>Kipi</h3><span class="mut small">Asisten Keeply</span></div></div><div id="chat"><div class="msg">Halo, aku Kipi. Pilih pertanyaan di bawah atau ketik soal Keeply.</div></div><div class="wraprow">${Object.keys(qa).map(q=>`<button class="pill" data-q="${q}">${q}</button>`).join('')}</div><form id="ask" style="display:flex;gap:8px;margin-top:12px"><input class="field" placeholder="Tanya apa aja" id="q"><button class="pill">Kirim</button></form></div><a class="card row" href="#panduan">${icon('book')}<b>Buku Panduan</b></a>`;
    const reply=q=>{const low=q.toLowerCase(),key=Object.keys(qa).find(k=>k===q)||(/lama|lambat|lemot/.test(low)?'Render lama':/subtitle|teks/.test(low)?'Subtitle tidak muncul':/unduh|download|simpan/.test(low)?'Klip gak bisa diunduh':/cara|pakai|buat/.test(low)?'Cara pakai Keeply':'');
      $('#chat').insertAdjacentHTML('beforeend',`<div class="msg me">${esc(q)}</div><div class="msg">${key?qa[key]:'Aku belum punya jawabannya. Coba lihat Buku Panduan.'}</div>`);};
    $$('[data-q]',m).forEach(b=>b.onclick=()=>reply(b.dataset.q));
    $('#ask').onsubmit=e=>{e.preventDefault();const v=$('#q').value.trim();if(v){reply(v);$('#q').value='';}};
  },
  panduan(m){
    m.innerHTML=`<h1>Buku Panduan</h1>`+[['Pilih video','MP4 paling aman. Video tidak keluar dari HP.'],['Atur gaya','Rasio, tampilan, subtitle, judul pembuka, logo, dan musik.'],['Buat klip','Jangan geser Keeply dari daftar aplikasi terbaru sampai selesai. Jika terputus, buka Klip Saya lalu tekan Lanjutkan.'],['Edit','Ubah judul, waktu, posisi potong, atau teks subtitle lalu render ulang.'],['Unduh','Tidak butuh internet.'],['Pasang aplikasi','Buka di Chrome, menu titik tiga, lalu Instal aplikasi.']].map(([a,b],i)=>`<details ${i?'':'open'}><summary>${i+1}. ${a}</summary><p class="mut">${b}</p></details>`).join('');
  }
};
const clipRow=c=>`<button class="card row" data-clip="${c.id}" style="padding:12px"><span class="thumb" data-thumb="${c.id}"></span><span class="grow"><b>${esc(c.title||'Klip '+mmss(c.start))}</b><br><span class="small mut">${mmss(c.start)}–${mmss(c.end)} · ${mmss(c.end-c.start)}</span><br><span class="small mut">${c.done?'Siap diunduh'+(c.sec?' · render '+mmss(c.sec):''):c.error?'Gagal: '+esc(c.error):'Belum selesai'}</span></span>${icon('chev')}</button>`;
let urls=[];
function bindClips(m){$$('[data-thumb]',m).forEach(el=>{const c=clips.find(x=>x.id===el.dataset.thumb);if(c?.thumb){const u=URL.createObjectURL(c.thumb);urls.push(u);el.style.backgroundImage=`url(${u})`;}});
  $$('[data-clip]',m).forEach(el=>el.onclick=()=>{const c=clips.find(x=>x.id===el.dataset.clip);if(c.done)openClip(c);else if(!job)remove(c);});}
const route=()=>pages[location.hash.slice(1)]?location.hash.slice(1):'buat';
function chrome(){
  const r=route();document.documentElement.dataset.theme=me.theme;$('meta[name=theme-color]').content=me.theme==='dark'?'#101010':'#f5f5f6';
  $('#menuBtn').innerHTML=icon(document.body.classList.contains('open')?'x':'menu');
  $('#netChip').textContent=navigator.onLine?'● Online':'○ Offline';
  const a=$('#ava');a.style.backgroundImage=me.photo?`url(${me.photo})`:'';a.textContent=me.photo?'':me.name[0].toUpperCase();
  const link=(h,i,n,cls='')=>`<a href="#${h}" class="${cls} ${r===h?'on':''}"><span>${icon(i)}</span>${n}</a>`;
  $('#nav').innerHTML=link('klip','clip','Klip Saya')+link('merek','pal','Merek')+link('buat','plus','Buat Klip','mid')+link('akun','user','Akun')+link('bantuan','help','Bantuan');
  const d=(h,i,n)=>`<a href="#${h}" class="${r===h?'on':''}">${icon(i)}${n}</a>`;
  $('#drawer').innerHTML=`<p class="mut small" style="padding:6px 13px">Beranda</p>${d('buat','plus','Buat Klip')}${d('klip','clip','Klip Saya')}${d('merek','pal','Merek &amp; Musik')}${d('akun','user','Pusat Akun')}<span class="sp"></span>${d('panduan','book','Buku Panduan')}${d('bantuan','help','Bantuan')}`;
  $('#fab').style.display=r==='bantuan'||r==='klip'||r==='buat'&&source?'none':'';
}
const keep=fn=>{const y=scrollY;fn();scrollTo(0,y);};
function view(){urls.forEach(URL.revokeObjectURL);urls=[];chrome();const y=scrollY;pages[route()]($('#main'));scrollTo(0,y);}
const menu=o=>{document.body.classList.toggle('open',o);chrome();};
$('#menuBtn').onclick=()=>menu(!document.body.classList.contains('open'));
$('#shade').onclick=$('#drawer').onclick=()=>menu(false);
$('#fab').innerHTML=KIPI;
addEventListener('hashchange',()=>{closeSheet();menu(false);view();scrollTo(0,0);});
addEventListener('online',chrome);addEventListener('offline',chrome);
let prompt_;addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt_=e;$('#installBtn').hidden=false;});
$('#installBtn').onclick=()=>{prompt_?.prompt();$('#installBtn').hidden=true;};
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
// muat ulang sekali agar header isolasi dari service worker aktif
if('serviceWorker' in navigator&&!crossOriginIsolated){const go=()=>{if(!job&&!source&&!sessionStorage.getItem('iso')){sessionStorage.setItem('iso','1');location.reload();}};
  navigator.serviceWorker.ready.then(()=>navigator.serviceWorker.controller?go():navigator.serviceWorker.addEventListener('controllerchange',go,{once:true}));}
(async()=>{clips=await dget('clips').catch(()=>null)||[];view();
  if(!window.VideoEncoder)toast('Browser ini belum bisa merender video. Buka di Chrome Android terbaru.',10000);})();
