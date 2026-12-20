// Encode the same deterministic canvas used for preview. Only compressed AVC
// chunks cross the loopback connection. FFmpeg handles the source audio.
window.encodeRain=async function({project,lines,parseTime,duration,fps,signal,send,progress,background,renderFrame}){
  if(!window.VideoEncoder||!window.VideoFrame)throw Error("浏览器不支持高速合成，请用新版 Chrome / Edge 或选择实时录制。");
  const config={codec:"avc1.42002a",width:1920,height:1080,framerate:fps,bitrate:fps===60?12500000:8500000,
    avc:{format:"annexb"},latencyMode:"realtime"};
  if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error("当前设备不支持此帧率的 H.264，请选择实时录制。");
  const renderer=renderFrame?null:project.theme==="arcade"?ArcadeStudio.create():RainStudio.create();
  renderer?.configure(project,lines,parseTime,duration,false);
  const surface=document.createElement("canvas");
  surface.width=1920;surface.height=1080;
  const context=surface.getContext("2d",{alpha:false});
  let failure=null,frames=0,bytes=0,chunks=0,queue=[];
  const encoder=new VideoEncoder({
    output(chunk){
      const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
      queue.push(data);frames++;
    },
    error(err){failure=err}
  });
  const count=Math.ceil(duration*fps);
  let reader;
  try{
    if(background)reader=await background.reader(signal);
    encoder.configure(config);
    for(let i=0;i<count;i++){
      signal.throwIfAborted();
      if(failure)throw failure;
      const source=reader?await reader.frame(i/fps):undefined;
      signal.throwIfAborted();
      if(renderFrame)await renderFrame(context,i/fps);
      else renderer.render(context,i/fps,source);
      signal.throwIfAborted();
      const frame=new VideoFrame(surface,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
      try{encoder.encode(frame,{keyFrame:i%(fps*2)===0})}finally{frame.close()}
      if(i%6===5)await new Promise(r=>setTimeout(r,0));
      if(i%fps===fps-1||i+1===count||encoder.encodeQueueSize>8){
        await encoder.flush();
        if(failure)throw failure;
        if(frames!==i+1)throw Error("编码器丢帧，请换用 30 帧或实时录制。");
        if(i%fps===fps-1||i+1===count){
          const blob=new Blob(queue,{type:"application/octet-stream"});
          queue=[];await send(blob);bytes+=blob.size;chunks++;
        }
        progress((i+1)/count);
      }
    }
    return {bytes,chunks};
  }finally{reader?.close();if(encoder.state!=="closed")encoder.close()}
};
