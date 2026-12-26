// Snow depth in screen pixels. Solve once in song time so seeks, preview
// frames and the final 60 fps render all see the same landings.
function buildDrifts(width=1920, shallow=false) {
  const dx=5, fps=30, N=1+Math.round(width/dx), frames=22*fps+1;
  const depth=[], mass=new Float64Array(N), flux=new Float64Array(N);
  const smooth=v=>(v=Math.max(0,Math.min(1,v)),v*v*(3-2*v));
  const bell=x=>Math.exp(-.5*x*x);
  let seed=554734;
  function rand(){return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}
  // Time, half duration, wind pocket, spread, loading, horizontal travel.
  // The last flurries leave a hollow under the last line until it scatters.
  const gusts=[
    [1.2,2.6, 145,101,2, 110], [2.7,2.7,1535,110,2.8,-90],
    [4.4,2.5, 745,130,3.4,-95], [5.6,2,1870,96,3.1,65],
    [6.9,2.0, 350,96,3.6,130], [7.35,1.7,1010,153,3.2,155],
    [7.83,1.2,1360,93,3.0,-72], [9.2,2.2,1770,144,3.8,-94],
    [10.4,2.4,540,98,4.7,-72], [11.8,2.2,48,110,5,130],
    [12.9,1.9,1180,84,3,68], [13.88,1.58,1610,118,4.6,105],
    [14.25,1.44,620,127,3.7,-123], [14.8,1.25,875,91,3,110],
    [15.25,1.49,236,132,4.8,-154], [15.85,1.32,1260,100,3.8,123],
    [16.38,1.25,1900,135,6.3,-155], [16.72,1.12,735,120,4.4,-160],
    [17.08,1.03,98,135,6.3,159], [17.43,.91,1578,140,8.5,123],
    [17.75,.76,547,126,8.3,-119], [18.04,.79,1124,138,3.9,-158],
    [18.35,.75,1915,155,8,-170], [18.49,.74,195,154,9.6,175],
    [18.86,.65,816,142,9.3,-132], [19.04,.66,1400,143,6.7,155],
    [19.26,.69,294,168,6.1,-182], [19.52,.72,1060,140,8.9,180],
    [19.76,.67,1865,185,8.2,-190], [19.99,.71,603,175,7.5,192],
    [20.21,.68,123,173,6.4,-95], [20.42,.64,1345,196,7.4,-168],
    [20.66,.72,875,165,7.7,128], [21,.8,1680,185,5.2,130]
  ];
  // Small wind eddies break up the broad profiles without a travelling wave.
  for(let j=0;j<243;j++){
    const t=rand()*21.5;
    gusts.push([t,(.42+rand()*.61)*(t>17?.56:1),rand()*width,
                21+rand()*51,.42+rand()*1.25,(rand()-.5)*104]);
  }
  // The envelope only budgets the amount of fresh snow, never its outline.
  function volume(t){
    // With the view open, no ending surge. Loading slows continuously,
    // even for a very long song, but individual gusts still reshape the snow.
    if(shallow)return 136*(1-Math.exp(-t/16));
    return 5.35*t+15*smooth((t-1)/4.4)+32*smooth((t-6.28)/2.48)+
      23*smooth((t-9.7)/3.44)+61*smooth((t-13)/3.2)+
      92*smooth((t-15.22)/3.55)+952*smooth((t-16.28)/5.24)**1.71;
  }
  for(let i=0;i<N;i++){
    const x=i*dx;
    mass[i]=3+26*bell((x-217)/162)+16*bell((x-1393)/152)+19*bell((x-1920)/99)+rand()*.73;
  }
  depth.push(Float32Array.from(mass));
  for(let f=1;f<frames;f++){
    const t=(f-.5)/fps, amount=volume(f/fps)-volume((f-1)/fps);
    flux.fill(.087);
    for(const [when,duration,center,radius,intensity,shift] of gusts){
      const k=(t-when)/duration;
      if(Math.abs(k)>=1)continue;
      const at=center+k*shift, spread=radius*(.99+.44*k), gain=intensity*(1-k*k)**2;
      const start=Math.max(0,Math.floor((at-4*spread)/dx)),end=Math.min(N-1,Math.ceil((at+4*spread)/dx));
      for(let i=start;i<=end;i++) flux[i]+=gain*bell((i*dx-at)/spread);
    }
    // Wind shelters hollows. Snow intercepted there stays in the hollow
    // while more of the powder on a crest is blown onto its flanks.
    let sum=0;
    const mean=volume(t)+13,relief=85+203*smooth((t-4)/14);
    for(let i=0;i<N;i++){
      const h=(mass[i]-mean)/relief;
      flux[i]=flux[i]*Math.exp(-.69*h)+.06+Math.max(0,-h)*.22;
      sum+=flux[i];
    }
    for(let i=0;i<N;i++) mass[i]+=amount*N*flux[i]/sum;
    // Conservative slumping. Only transfer excess above the angle of repose.
    // Alternate the sweep direction to keep left and right slopes equivalent.
    const limit=.74*dx;
    for(let j=0;j<48;j++){
      let peak=0;
      for(let u=1;u<N;u++){
        const i=j%2?N-u:u;
        const d=mass[i]-mass[i-1];
        if(Math.abs(d)<=limit)continue;
        const flow=(d-Math.sign(d)*limit)*.85;
        mass[i]-=flow;mass[i-1]+=flow;peak=Math.max(peak,Math.abs(flow));
      }
      if(peak<.012)break;
    }
    // Let the fresh powder settle. This rounds off lips left by the slide.
    for(let i=1;i<N;i++)flux[i]=.185*(mass[i]-mass[i-1]);
    for(let i=1;i<N;i++){mass[i]-=flux[i];mass[i-1]+=flux[i]}
    depth.push(Float32Array.from(mass));
  }
  function read(x,t){
    const sx=Math.max(0,Math.min(N-1,x/dx)),st=Math.max(0,Math.min(frames-1,t*fps));
    const i=Math.min(N-2,sx|0),f=Math.min(frames-2,st|0),u=sx-i,v=st-f;
    const a=depth[f],b=depth[f+1];
    return (a[i]*(1-u)+a[i+1]*u)*(1-v)+(b[i]*(1-u)+b[i+1]*u)*v;
  }
  const peak=depth.reduce((top,row)=>Math.max(top,...row),0);
  // Reserve seven pixels for the fine-grained crest. Scale the whole field
  // once, so no column ever clips to a flat plateau at the limit.
  const scaleFor=percent=>shallow?(1080*percent/100-7)/peak:1;
  return {depth,read,dx,fps,scaleFor};
}
if(typeof module!=="undefined")module.exports=buildDrifts;
