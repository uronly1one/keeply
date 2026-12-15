// Keeply: deteksi wajah di HP (tersimpan di aplikasi, tanpa internet)
let api,ready;
export function load(){
  return ready||=(async()=>{
    api=await import('./face-api.esm.js');
    try{await api.tf.setBackend('webgl');await api.tf.ready();}catch{await api.tf.setBackend('cpu');await api.tf.ready();}
    await api.nets.tinyFaceDetector.loadFromUri('./');
  })();
}
// kembalikan wajah terurut dari kiri ke kanan: x,y,w dalam 0..1
export async function detect(canvas){
  await load();
  const r=await api.detectAllFaces(canvas,new api.TinyFaceDetectorOptions({inputSize:512,scoreThreshold:.4}));
  return r.map(d=>({x:(d.box.x+d.box.width/2)/canvas.width,y:(d.box.y+d.box.height/2)/canvas.height,w:d.box.width/canvas.width})).filter(f=>f.w>.025).sort((a,b)=>a.x-b.x);
}
