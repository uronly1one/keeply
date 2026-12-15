// Keeply: AI subtitle di HP (Whisper). Tanpa API key. Model diunduh sekali lalu tersimpan.
const LIB='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5';
const MODELS={cepat:'onnx-community/whisper-tiny_timestamped',akurat:'onnx-community/whisper-base_timestamped'};
let pipe=null,loaded='';
self.onmessage=async e=>{
  const {id,args}=e.data, {pcm,lang,quality,threads}=args;
  try{
    if(loaded!==quality){
      const {pipeline,env}=await import(LIB);
      env.allowLocalModels=false;
      env.backends.onnx.wasm.numThreads=threads||1;
      const files={};
      pipe=await pipeline('automatic-speech-recognition',MODELS[quality],{dtype:'q8',device:'wasm',
        progress_callback:p=>{if(p.status==='progress'){files[p.file]=[p.loaded,p.total];
          const v=Object.values(files),a=v.reduce((s,x)=>s+x[0],0),b=v.reduce((s,x)=>s+x[1],0);
          self.postMessage({id,progress:{download:a/b,mb:b/1048576}});}}});
      loaded=quality;
    }
    self.postMessage({id,progress:{listening:true}});
    const r=await pipe(pcm,{language:lang,task:'transcribe',return_timestamps:'word',chunk_length_s:30,stride_length_s:5});
    self.postMessage({id,ok:true,result:r.chunks||[]});
  }catch(err){self.postMessage({id,error:String(err&&err.message||err)});}
};
