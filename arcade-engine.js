// Songcut Studio • 640 × 360 monochrome lyric arcade. All motion follows media time.
(function(root){
"use strict";
const R=Math.round, sat=x=>Math.max(0,Math.min(1,x)), ease=x=>sat(x)**2*(3-2*sat(x));
const clock=x=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(Math.floor(x)%60).padStart(2,'0');
const modes=['bricks','snake','push','drop'];
const labels=['MULTI BALL','BLOCK RUN','NOTE PUSH','BEAT DROP'];
function seed(){return crypto.getRandomValues(new Uint32Array(1))[0]}
function normalize(value){
  return {mode:modes.includes(value?.mode)?value.mode:'mix',
    seed:Number.isInteger(value?.seed)&&value.seed>=0&&value.seed<=4294967295?value.seed:seed()};
}
function timeline(lines,parseTime,duration,mode){
  const sorted=lines.map(l=>({line:l,start:parseTime(l.time),
    text:l.text.replace(/<\d+:\d+(?:[.:]\d+)?>/g,'').trim().replace(/\s+/g,'·')}))
    .filter(l=>l.text&&l.start>=0&&l.start<duration).sort((a,b)=>a.start-b.start);
  const rows=[];
  for(const row of sorted){
    if(rows.at(-1)?.start===row.start) rows.at(-1).text+='·'+row.text;
    else rows.push(row);
  }
  const blocks=[];
  // Use whole lyric lines at game boundaries. Short clips also get all four modes.
  const rounds=Math.max(1,Math.ceil(rows.length/24)), sections=Math.min(rows.length,rounds*4);
  for(let j=0;j<rows.length;j++){
    const k=mode==='mix'?Math.floor(j*sections/rows.length)%4:modes.indexOf(mode);
    const {text,start,line}=rows[j],limit=rows[j+1]?.start??duration;
    const raw=line.wordMs&&root.SongcutTiming.characters(line,start,limit);
    const hits=raw&&Array.from(line.text).flatMap((ch,i,arr)=>i&&/\s/.test(ch)&&/\s/.test(arr[i-1])?[]:[raw[i]]);
    const end=Math.min(Math.max(start+9,(hits?.at(-1)??start)+1),limit);
    const chars=Array.from(text), pages=Math.ceil(chars.length/(k===3?8:11));
    const points=hits?.length===chars.length?hits:null;
    const cuts=Array.from({length:pages+1},(_,p)=>p===pages?end:points?.[R(p*chars.length/pages)]??start+(end-start)*p/pages);
    const usable=points&&cuts.every((t,i)=>!i||t-cuts[i-1]>.012);
    for(let p=0;p<pages;p++){
      const s=chars.slice(R(p*chars.length/pages),R((p+1)*chars.length/pages));
      const at=usable?cuts[p]:start+(end-start)*p/pages, until=usable?cuts[p+1]:start+(end-start)*(p+1)/pages;
      const taps=usable?points.slice(R(p*chars.length/pages),R((p+1)*chars.length/pages)):null;
      let block=blocks.at(-1);
      if(!block||block.k!==k||block.E.length===12||at>block.end+.00001){
        block={k,start:at,end:at,E:[]}; blocks.push(block);
      }
      block.E.push({s,start:at,end:until,len:until-at,...(taps?{taps}:{})});
      block.end=until;
    }
  }
  return blocks;
}
function tokens(s,n){
  const pad=n-s.length, left=pad>>1;
  return [...Array(left).fill('♪'),...s,...Array(pad-left).fill('♪')];
}
// Rasterize only the glyphs being shown. Keep the same pixel grid for stills and video.
function atlas(){
  const cache=new Map(), canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const g=canvas.getContext('2d',{willReadFrequently:true});
  return function raster(ch,n){
    const key=n+':'+ch;
    if(cache.has(key))return cache.get(key);
    g.clearRect(0,0,96,96);
    if(ch==='♪'){
      g.fillRect(46,38,3,17);g.fillRect(48,39,5,3);g.fillRect(52,41,2,5);
      g.fillRect(40,51,9,5);g.fillRect(42,50,5,7);
    }else{
      g.textAlign='center';g.textBaseline='middle';
      g.font='bold '+n+'px "Microsoft YaHei", "Microsoft JhengHei", sans-serif';
      g.fillText(ch,48,48,n);
    }
    const pixels=g.getImageData(0,0,96,96).data;
    let x0=96,x1=0,y0=96,y1=0;
    for(let y=0;y<96;y++)for(let x=0;x<96;x++){
      if(pixels[4*(y*96+x)+3]<107)continue;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const rows=[], w=x1-x0+1,h=y1-y0+1;
    const scale=Math.min(1,n/Math.max(w,h));
    for(let y=0;y<R(h*scale);y++){
      const row=[];
      for(let x=0;x<R(w*scale);x++){
        const px=x0+Math.floor((x+.5)/scale),py=y0+Math.floor((y+.5)/scale);
        if(pixels[4*(py*96+px)+3]>=107)row.push(x);
      }
      rows.push(row);
    }
    if(cache.size>1500)cache.clear();
    cache.set(key,rows);
    return rows;
  };
}
function create(){
  const raster=atlas(),screen=document.createElement('canvas');
  screen.width=640;screen.height=360;
  const ctx=screen.getContext('2d',{alpha:false});
  const frame=ctx.createImageData(640,360),rgba=new Uint32Array(frame.data.buffer);
  const idle=new Uint8Array(640*360);
  let artist,title,D,blocks=[],signature,setting,active,game;
  function configure(project,lines,parseTime,duration){
    const key=JSON.stringify([project.arcade,project.title,project.artist,duration,lines.map(x=>[x.time,x.text,x.wordMs])]);
    if(key===signature)return;
    D=duration;setting=normalize(project.arcade);
    title=project.title.trim()||'未命名歌曲';artist=project.artist.trim()||'PLAYER 01';
    blocks=timeline(lines,parseTime,D,setting.mode);
    signature=key;active=null;game=null;
  }
  const fit=(s,n)=>{const a=Array.from(s);return a.length<=n?a:[...a.slice(0,n-1),'…']};
  function surface(p){
   function box(x,y,w,h,c=255){
    x=R(x);y=R(y);w=R(w);h=R(h);
    const a=Math.max(0,x),b=Math.min(640,x+w);
    if(a>=b)return;
    for(let i=Math.max(0,y);i<Math.min(360,y+h);i++)p.fill(c,i*640+a,i*640+b)
   }
   function txt(s,x,y,z=2,center=true,c=255){
    if(center)x-=R((6*s.length-1)*z/2);
    for(const h of s){
     font[h].forEach((mask,j)=>{for(let i=0;i<5;i++)if(mask&(16>>i))box(x+i*z,y+j*z,z,z,c)});
     x+=6*z;
    }
   }
   function glyph(s,x,y,n,c=255){
    let rows=raster(s,n);let w=0;for(let row of rows)w=Math.max(w,(row.at(-1)??0)+1);
    y=R(y-rows.length/2);x=R(x-w/2);
    for(let row of rows){if(y>=0&&y<360)for(let b of row)if(x+b>=0&&x+b<640)p[y*640+x+b]=c;y++}
   }
   function word(s,x,y,n,gap=5,c=255){for(let j=0;j<s.length;j++)glyph(s[j],x+(j-(s.length-1)/2)*(n+gap),y,n,c)}
   function hud(t){
    box(0,0,640,34,0);box(0,328,640,32,0);box(0,31,12,297,0);box(628,31,12,297,0);
    const singer=fit(artist,10), song=fit(title,16);
    word(singer,22+(singer.length-1)*16/2,16,14,2);
    const size=Math.min(19,Math.floor(277/song.length)-3);
    word(song,320,16,size,3);
    for(let j=0;j<3;j++)box(577+j*17,10,11,11)
    box(10,31,620,2);box(10,32,2,296);box(628,32,2,296);
    txt(clock(t),44,337);txt(clock(D),596,337);
    for(let j=0;j<62;j++){let b=(j+.4)/62<=t/D?6:2;box(93+7.45*j-b/2,344-b/2,b,b)}
   }
   return {box,txt,word,glyph,hud};
  }

  function card(t,k,done){
    idle.fill(0);
    const {box,txt,word,hud}=surface(idle);
    const s=done?'ALL CLEAR':labels[k],w=s.length*12+30;
    box(320-w/2,78,w,26);txt(s,320,84,2,true,0);
    const name=fit(title,20),size=Math.min(38,Math.floor(548/name.length)-5);
    word(name,320,157,size,5);
    word(fit(artist,23),320,202,16,3);
    for(let j=0;j<35;j++){
      const height=R(3+6*(1+Math.cos(j*.73-t*4))*(1+Math.sin(j*.42+t*3))*.54);
      for(let h=0;h<height;h++)box(316+(j-17)*11,285-h*4,8,3);
    }
    hud(t);return idle;
  }
  function bricks(E,code){
    const p=new Uint8Array(640*360),{box,hud,txt}=surface(p);

     const mix=(a,b,f)=>a+(b-a)*f;
     const sym=(x,y,d,c=255)=>box(x-d/2,y-d/2,d,d,c);
     const spark=(x,y,r)=>{box(x-r,y-1,2*r+1,2);box(x-1,y-r,2,2*r+1)};
     const events=[],items=[],bases={};
     for(let pitch of [2,3,4,5]){
      p.fill(0)
      for(let y=44;y<188;y+=pitch)for(let x=32;x<608;x+=pitch){
       let last=Math.min(pitch,608-x),h=Math.min(pitch,188-y);
       box(x,y,last-1,h-1);
       if(pitch<=3)box(x,y+h-1,1,1);
       if(pitch===2)box(x+1,y,1,1)
      }
      bases[pitch]=p.slice()
     }
     let plans=E.map(({s,start,end,len,idx},i)=>{
      const n=s.length,pitch=n<=4?5:n<=6?4:n<=8?3:2;
      let size=Math.min(28,Math.floor(576/n/pitch)-2);
      const steps=Math.min(n,Math.max(1,Math.floor((len-.49)/.333)+1));
      let amount=Math.ceil(n/steps);
      if(len<.62)amount=n;
      const groups=Math.ceil(n/amount);
      const B=Math.min(.485,len*.61/Math.max(1,groups-1));
      const times=E[i].taps||Array.from({length:groups},(_,j)=>start+B*j);
      const glyphs=[];

      for(let j=0;j<n;j++){
        let x=32+576*(j+.5)/n;
        const rows=raster(s[j],size),w=Math.max(...rows.map(r=>(r.at(-1)??-1)+1));
        const x0=32+pitch*R((x-32)/pitch-w/2),y0=44+pitch*R(72/pitch-rows.length/2);
        const hit=times[E[i].taps?j:Math.floor(j/amount)];
        if(!j||events.at(-1).t!==hit)events.push({t:hit,a:[],live:true});
        events.at(-1).a.push(x);
        let pixels=[];
        for(let y=0;y<rows.length;y++)for(let b of rows[y]){
          let xx=x0+pitch*b,yy=y0+pitch*y;

          let when=hit+Math.hypot(188-yy,xx-x)/1470*Math.min(1,len);

          pixels.push([when,xx,yy])
        }
        glyphs.push(pixels);
      }
      // Keep the rally alive during sustained notes, with no extra letters.
      let remaining=end-times.at(-1),bounces=Math.max(1,R(remaining/.455));
      for(let b=1;b<bounces;b++){
        const count=Math.min(amount,3);
        events.push({t:times.at(-1)+b*remaining/bounces,a:Array.from({length:count},(_,j)=>70+((code+i*157+b*101)%Math.floor(468/count))+j*468/count),live:false})
      }
      return {pitch,glyphs}
     });
     events.push({t:E.at(-1).end,a:[320],live:false});
     const slots=(a,j,n)=>a[Math.floor(j*a.length/n)];
     function pair(a,b,f){
      let n=Math.max(a.length,b.length);return Array.from({length:n},(_,j)=>mix(slots(a,j,n),slots(b,j,n),f))
     }
     for(let k=0;k<events.length;k++){
      const g=events[k],next=events[k+1]??g,dir=(k+code)%2?1:-1;
      let n=Math.min(g.a.length,next.a.length);
      let v=Array.from({length:n},(_,i)=>Math.min(593,Math.max(47,((g.a[Math.floor((i+.5)*g.a.length/n)]+next.a[Math.floor((i+.5)*next.a.length/n)])/2)+dir*(n>3?10:25)*(1+((code+k*17)%41)/40))));
      g.pad=v;g.catch=(g.t+next.t)/2;
      if(next.a.length>g.a.length&&next.live){
        let t=g.catch,earlier=events[Math.max(0,k-1)];
        items.push({t,start:Math.max(earlier.t,t-.58),from:earlier.a[Math.floor(earlier.a.length/2)],dst:v[Math.floor(n/2)],num:next.a.length})
      }
     }
     function balls(t){
      let k=Math.max(0,events.findLastIndex(e=>e.t<=t)),g=events[k],h=events[k+1]??g;
      let u=sat((t-g.t)/Math.max(.001,h.t-g.t));
      let xs=u<.5?pair(g.a,g.pad,u*2):pair(g.pad,h.a,u*2-1);
      return xs.map(x=>[x,191+106*(1-Math.abs(2*u-1))])
     }
     return {frame(t,i){
      let {pitch,glyphs}=plans[i];
      p.set(bases[pitch]);
      const left=32+ease(1+(t-E[i].end)/Math.min(.105,E[i].len*.12))*576;
      for(let list of glyphs)for(let [when,x,y] of list)if(x>=left&&t>=when)box(x,y,pitch,pitch,0);
      let k=Math.max(0,events.findLastIndex(g=>t>=g.catch)),g=events[k],h=events[k+1]??g;
      const xs=pair(g.pad,h.pad,ease((t-g.catch)/Math.max(.01,h.catch-g.catch)));
      let w=Math.min(72,Math.floor(355/xs.length));
      for(let x of xs){
       box(x-w/2,301,w,7);
       if(Math.min(Math.abs(t-g.catch),Math.abs(t-h.catch))<.043)box(x-w*.36,310,.72*w,1)
      }
      for(let j=k;j<=k+2&&j<events.length;j++){
       let {a,t:hit}=events[j],age=t-hit;
       if(age<0||age>.46)continue;
       for(let x of a){
        if(age<.096)spark(x,192,2+R(6*Math.sin(age/.096*Math.PI)));
        for(let z=0;z<(a.length<5?12:6);z++){
         let side=R((3+z%2)*(1-age/(.18+.04*(z%7))));
         if(side>0)sym(x+Math.sin(71*z+j+code%360)*(5+age*105),191+(z%5*13-18)*age+235*age*age,side)
        }
       }
      }
      for(let item of items){
       let {t:catchAt,start,from,dst,num}=item;
       if(t<start||t>=catchAt+.23)continue;
       if(t<catchAt){
        let u=(t-start)/(catchAt-start),x=mix(from,dst,u),y=mix(201,287,u);
        box(x-25,y-10,50,20);box(x-27,y-8,54,16);box(x-23,y-8,46,16,0);box(x-25,y-6,50,12,0);
        txt('X'+num,x,y-7)
       }else{
        let f=(t-catchAt)/.23;
        for(let j=1;j<10;j++){
         let a=Math.PI*j/10; sym(dst+Math.cos(a)*(14+44*f),293-Math.sin(a)*(14+44*f),R(4*(1-f)))
        }
       }
      }
      for(let j=3;j>=0;j--)for(let [x,y] of balls(t-j/60))sym(x,y,[6,4,2,1][j]);
      hud(t);
      sym(486,16,5);txt('X'+String(balls(t).length).padStart(2,'0'),515,10);
      return p
     }}
  }

  function snake(E,code){
    const cues=[],types=[];
    const arc=(()=>{
    const W=640,H=360,pixels=new Uint8Array(W*H);
    const sat=u=>Math.min(1,Math.max(0,u)),ease=u=>sat(u)**2*(3-2*sat(u)),R=Math.round;
    function box(x,y,w,h,c=255){
     x=R(x);y=R(y);if(w<=0||h<=0||x>=W||x+w<=0)return;
     for(let j=Math.max(y,0);j<Math.min(H,y+h);j++)pixels.fill(c,j*W+Math.max(x,0),j*W+Math.min(x+w,W))
    }
    function sq(x,y,w,c=255){box(x-(w>>1),y-(w>>1),w,w,c)}
    const pen=surface(pixels);
    function glyph(ch,n,x,y,col){pen.glyph(ch,x,y,n,col)}
    function plans(seed=0){
     if(!seed)return ['column','drop','right','rain','elbow','rise'];
     let u=seed;
     function pick(a){u=(Math.imul(u,1664525)+1013904223)>>>0;return a[Math.floor(u/4294967296*a.length)]}
     const list=['drop','rain','rise','right','elbow'],result=[],columnIndex=pick([0,2,4]);
     for(let j=0;j<6;j++){
      if(j===columnIndex){result.push('column');continue}
      const item=pick(list);result.push(item);list.splice(list.indexOf(item),1);
     }
     return result;
    }
    function cell(ch,x,y,s,age,dt){
     let w=R((s-3)*(.18+.82*sat(age/Math.min(.094,dt*.85))));
     sq(R(x),R(y),w);
     if(w===s-3)glyph(ch,s-10,R(x),R(y),0);
    }
    function portal(x,y,vertical,span,f,t){
     let h=R(span*f/2);if(!h)return
     const stroke=(u,v,w,l)=>vertical?box(x+u-w/2,y+v-l/2,w,l):box(x+v-l/2,y+u-w/2,l,w);
     stroke(0,0,h*2,2);for(let a of [-1,1])stroke(a*h,0,3,7)
     if(f>.6)for(let j=0;j<3;j++){let q=(t*3+j/3)%1,b=R(3*(1-q));stroke((j-1)*.56*h,5+q*5,b,b)}
    }
    function drawLine(t,idx,type){
     let [line,x,y,s,entry,first,dt,leave,end]=cues[idx],n=line.length;
     if(t<first-dt*2||t>end+.12)return;
     const column=type==='column',path=[];
     if(column){
      x=455+(idx+code)%5*22;s=32;y=65;
      path.push([x,40],[x,53]);
      for(let k=0;k<n+14;k++)path.push([x,y+k*s])
     }else{
      if(x>300){for(let j=3;j>=0;j--)path.push([x-j*s,y-s])}
      else{for(let j=4;j>=1;j--)path.push([x,y-j*s])}
      for(let j=0;j<n+(['rain','drop','rise'].includes(type)?2:0);j++)path.push([x+j*s,y])
     }
     const last=n+3,ex=x+(n-1)*s,up=type==='rise'||(type==='elbow'&&y>180);
     const vertical=type!=='right',sign=up?-1:1;
     const isRow=['rain','drop','rise'].includes(type);
     const gateY=vertical?(up?45:315):y;
     const gateX=!vertical?(ex>500?613:ex+2*s):(isRow?(x+ex)/2:column?x:ex);
     const span=isRow?s*n+11:s+12;
     let q=Math.max(0,(t-first)/dt+2);
     let got=Math.min(n,Math.max(0,Math.floor((t-first)/dt+1e-6)+1));
     const taps=E[idx].taps,lastHit=taps?.at(-1)??first+(n-1)*dt;
     if(taps&&t>=first){
       got=taps.findLastIndex(v=>v<=t)+1;
       if(got>0&&got<n)q=got+1+sat((t-taps[got-1])/(taps[got]-taps[got-1]));
     }
     leave=Math.max(leave,lastHit);
     let v=sat((t-leave)/Math.max(.001,end-leave));
     if(t>=lastHit){
      q=n+1+(column?0:2)*sat((t-lastHit)/(2.04*dt))
      if(!isRow){
       if(!column)for(let j=1;j<n+14;j++)path.push(vertical?[ex,y+sign*j*s]:[ex+j*s,y]);
       let travel=vertical?Math.abs(gateY-y)+(type==='elbow'?ex-x:0):gateX-x;
       q+=v*(travel/s+.62)
      }
     }
     for(let j=2;j<=n+1;j++){
      if(j>q&&j<=q+3){const [a,b]=path[j];sq(a,b,j-q<=1?6:4)}
     }
     const at=z=>{
      let k=Math.floor(z),u=R((z-k)*8)/8;
      return path[k].map((p,i)=>p+(path[k+1][i]-p)*u)
     };
     if(!got){const [a,b]=at(q);sq(a,b,R((s-3)*sat((t-first+2*dt+.04)/.15)))}
     else{
      if(got<n){
       let r=sat(q-(got+1));
       if(r>.24&&r<1){const [a,b]=at(got+1+.45+.55*r);sq(a,b,9)}
      }
      let start=Math.max(2,q-n+1),base=Math.floor(start),corner=-1;
      for(let k=base+1;k<base+got;k++)
       if(path[k-1][0]!==path[k+1][0]&&path[k-1][1]!==path[k+1][1]){corner=k;break}
      for(let j=0;j<got;j++){
       let frac=corner>=0?sat(2*(start-base)-(base+j<corner?1:0)):start-base;
       let [a,b]=at(base+j+frac);
       if(isRow&&v>0){
        const offset=type==='rain'?j*.47/Math.max(1,n-1):0;
        const k=sat((v-offset)/(type==='rain'?.53:1))
        b=y+(gateY+sign*(s*.5+3)-y)*(.34*k+.66*k*k);
       }
       cell(line[j],a,b,s,j===0?.2:t-(taps?.[j]??first+j*dt),dt);
      }
     }
     if(t>=leave-.32){
      if(vertical)box(gateX-span/2,up?33:gateY,span,up?gateY-33:328-gateY,0);
      else box(gateX,y-s,628-gateX,2*s,0);
      portal(gateX,gateY,vertical,span,Math.min(ease((t-leave+.32)/.28),ease((end+.12-t)/.17)),t)
     }
    }
    return {drawLine,pixels,plans}
    })();
     const {hud}=surface(arc.pixels);
     let rnd=code,random=n=>((rnd=(Math.imul(rnd,1664525)+1013904223)>>>0)%n);
     for(let i=0;i<E.length;i++){
      const {s,start,len,end}=E[i],n=s.length,upper=i%2===0;
      let type=arc.plans(code+3127+Math.floor(i/6)*203)[i%6];
      if(type==='column'&&(!upper||n>7))type='rain';
      if(!upper&&type==='rise'&&n>=8)type='drop';
      if(upper&&type==='right'&&n>=9)type='rise';
      if(!upper&&types[i-1]==='column'&&type==='right')type='elbow';
      if(type==='elbow'&&!upper&&n>=8)type='rain';
      types.push(type);
      let step=n<=6?38:n<=8?34:n===9?30:26;
      if(type==='column')step=32;
      let width=step*(n-1);
      let x=upper?Math.max(322,565-width-random(63)):65+random(58);
      let y=upper?103+random(25):230+random(38);
      let dt=Math.min(.29,len*.53/(n+1));
      if(i)dt=Math.min(dt,E[i-1].len*.19);
      const tail=i===E.length-1?0:Math.min(.95,E[i+1].len*.51);
      let off=end+tail;
      const leave=off-Math.min(.72,len*.23);
      cues.push([s,x,y,step,1,start,dt,leave,off])
     }
     return {frame(t,i,lo=0,hi=E.length-1){
      arc.pixels.fill(0);
      for(let j=Math.max(lo,i-1);j<=Math.min(hi,i+1);j++)arc.drawLine(t,j,types[j]);
      hud(t);return arc.pixels
     }}
  }

  function push(E,code){
    const game=(()=>{
    const w=640,h=360,dir=[[1,0],[0,1],[-1,0],[0,-1]],R=Math.round;
    const sat=x=>Math.max(0,Math.min(1,x)),ease=x=>x*(.16+.84*x*(3-2*x));
    let px=new Uint8Array(w*h);
    function rect(x,y,b,l,c=255){
     for(let j=y;j<y+l;j++)px.fill(c,j*w+x,j*w+x+b)
    }
    const pen=surface(px);
    function stamp(ch,n,x,y,c=255){pen.glyph(ch,x,y,n,c)}
    function base(m){
     px.fill(0);
     m.board.forEach((line,b)=>[...line].forEach((ch,a)=>{
      let x=32+a*32,y=36+b*32;
      if(ch=='_')rect(x+15,y+15,2,2);
      if(ch!='#')return;
      for(let j=0;j<3;j++){
       const yy=y+[0,11,21][j];
       for(let i=0;i<32;i++){
        let k=(i+((j+b)%2)*8)%16;
        if(k>0)rect(x+i,yy+1,1,k==15?6:8+(i%2))
       }
      }
     }));
     for(const [a,b] of m.targets){
      let x=48+a*32,y=52+b*32;
      for(let i of [-1,1])for(let k of [-1,1]){
       rect(x+10*i-1,y+10*k-1,2,2)
       rect(x+8*i-1,y+10*k-1,2,2)
       rect(x+10*i-1,y+8*k-1,2,2)
      }
      rect(x-4,y-1,8,2);rect(x-1,y-4,2,8)
     }
     return px.slice()
    }
    function box(x,y,ch,mode){
     rect(x-15,y-15,30,30,0);rect(x-14,y-14,28,28)
     if(mode==2){stamp(ch,23,x,y,0);return}
     rect(x-12,y-12,24,24,0)
     if(mode==1){stamp(ch,20,x,y);return}
     rect(x-10,y-10,20,20);rect(x-9,y-9,18,18,0)
     for(let k=-9;k<8;k++){rect(x+k,y+k,2,2);rect(x+k,y-k-2,2,2)}
    }
    const symbol=['      ##    ','      ###   ','      ##### ','      ######','      ##  ##','      ##   #','      ##    ','      ##    ','      ##    ','   #####    ',' #######    ','########    ','#######     ',' #####      '];
    function note(x,y){
     rect(x-12,y-14,24,28,0);
     for(let j=0;j<14;j++)for(let i=0;i<12;i++)if(symbol[j][i]=='#')rect(x-12+i*2,y-14+j*2,2,2)
    }
    function schedule(m){
     let now=.06
     m.times=m.events.map(([routes,actions],i)=>{
      const hops=Math.max(...routes.map(p=>p.length))-1;
      const span=hops*(m.count==1?.112:.108);
      const push=Math.max(...actions.map(a=>a[3]))===2?.35:(m.count==1?.24:.302);
      let contact=now+Math.max(span+.076,i?.185:.23)
      if(m.count>1)contact=Math.max(contact,now+.28)
      let hit=contact+push
      let times={begin:now,hops,contact,hit}
      now=hit+.055
      return times
     })
     m.len=Math.ceil((now+.93)*4)/4
    }
    if(!maps[0].times)maps.forEach(schedule)
    const mix=(p,q,u)=>p.map((x,i)=>x+(q[i]-x)*u)
    function state(m,t){
     let crates=m.boxes.slice(),modes=crates.map(()=>0),notes=[],shifts=[];
     for(let k=0;k<m.events.length;k++){
      const [ways,actions]=m.events[k],{begin,hops,contact,hit}=m.times[k];
      const v=sat((t-begin)/(contact-begin-.058))*hops;
      const a=Math.floor(v),f=ease(v-a);
      notes=ways.map(p=>a+1>=p.length?p[p.length-1]:mix(p[a],p[a+1],f));
      shifts=notes.map(()=>[0,0]);
      const u=ease(sat((t-contact)/(hit-contact)))
      for(const [j,i,d,dep] of actions){
       const vector=dir[d],p=ways[i].at(-1);
       if(t>=contact-.038)modes[j]=t>=hit?2:1;
       crates[j]=mix(m.boxes[j],m.targets[j],u)
       if(t>=contact)notes[i]=p.map((x,z)=>x+u*dep*vector[z])
       const grip=ease(sat(Math.min(1+(t-contact)/.05,1+(hit-t)/.048)))
       shifts[i]=[R(5*grip*vector[0]),R(3*grip*vector[1])]
      }
      if(t<hit+.052)break
     }
     return {crates,notes,modes,shifts}
    }
    const cache=new Map()
    function frame(m,t,clock){
     if(!cache.has(m.id))cache.set(m.id,base(m));px.set(cache.get(m.id));
     const {crates,notes,modes,shifts}=state(m,t);
     crates.forEach(([x,y],j)=>{
       const cue=m.taps?.[j],state=typeof cue==="number"?(clock>=cue?2:0):modes[j];
       box(R(48+x*32),R(52+y*32),m.text[j],state)
     })
     notes.forEach(([x,y],i)=>note(R(48+x*32)+shifts[i][0],R(52+y*32)+shifts[i][1]))
     return px
    }
    return {frame,state,maps,px}
    })();

    const {hud}=surface(game.px);
    let appearances=new Map(),seen=new Map();
     const plans=E.map(({s,start,len,idx},i)=>{
      let n=s.length;
      const rank=m=>{
       let gap=m.boxes.length-n;
       if(gap<0||n>=9&&gap>0)return 1e6;
       let last=i-(seen.get(m.id)??-50);
       let target=len<1.75?4:len<2.7?3:len>3.25?1:2;
       return (last<2?25:last<5?5:0)+gap*2.1+Math.abs(m.count-target)*1.3+(appearances.get(m.id)??0)*2.45+((Math.imul(code^m.id,2654435761)>>>8)%149)*.021;
      }
      const m={...maps.filter(m=>m.boxes.length>=n).sort((a,b)=>rank(a)-rank(b))[0]};
      appearances.set(m.id,(appearances.get(m.id)??0)+1);seen.set(m.id,i);
      m.text=tokens(s,m.boxes.length);
      const pace=m.times.at(-1).hit/(len-Math.min(1.4,len*.38));
      if(E[i].taps)m.taps=tokens(E[i].taps,m.boxes.length);
      return {m,pace}
     });
     return {frame(t,i){
       const {m,pace}=plans[i];
       let p=game.frame(m,(t-E[i].start)*pace,t);
       hud(t);return p
     }}
  }

  function drop(E,code){
    const motion=(()=>{

    function random(seed){
     let s=seed>>>0;
     return limit=>{
      let x=s=(s+0x6d2b79f5)>>>0;
      x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61)
      return Math.floor(((x^x>>>14)>>>0)/4294967296*limit)
     }
    }
    function tiles(piece,state){
     const [x,y,q]=state;
     return piece.cells.map(([col,row])=>{
      let dx=col-piece.pivot,dy=row-piece.r;
      for(let i=0;i<q;i++)[dx,dy]=[-dy,dx]
      return [col,row,x+dx,y+dy]
     })
    }
    function valid(piece,s,n,filled){
     return tiles(piece,s).every(([i,j,x,y])=>x>=0&&x<n&&y>=0&&y<8&&!filled.has(x+8*y))
    }
    function back(s,action){
     let [x,y,q]=s;
     if(action==='<')x++;
     if(action==='>')x--;
     if(action==='v')y++;
     if(action==='T')q=(q+3)%4;
     if(action==='t')q=(q+1)%4;
     return [x,y,q]
    }
    function route(piece,rng,n,filled,last){
     const budget=piece.hit-piece.born>31?7:5;
     let best=null;
     for(let tryNo=0;tryNo<36;tryNo++){
      const drops=1+rng(2),turns=rng(5)===0?2:1;
      const shift=1+rng(Math.min(budget-drops-turns,4));
      const op=rng(2)?'T':'t';
      const dir=rng(2)?'<':'>';
      const keys=[...('v'.repeat(drops)+op.repeat(turns)+dir.repeat(shift))]
      for(let k=keys.length-1;k>0;k--){let j=rng(k+1);[keys[k],keys[j]]=[keys[j],keys[k]]}
      let cur=[piece.pivot,6-drops,0];
      const frames=[cur];
      if(!valid(piece,cur,n,filled))continue;
      for(let k=keys.length-1;k>=0;k--){
       cur=back(cur,keys[k]);
       if(!valid(piece,cur,n,filled))break;
       frames.unshift(cur)
      }
      if(frames.length!==keys.length+1)continue;
      const score=rng(40)+Math.min(shift,2)*4+(turns===1?4:0)-(keys.join('')===last?60:0)-(cur[0]===piece.pivot?5:0)
      if(!best||score>best.score)best={frames,keys,score};
      if(best.score>44)break
     }
     if(!best){
      // A vertically aligned translation using the column already checked by the tiler.
      const [x,y]=[piece.pivot,6]
      best={frames:[[x,y,0],[x,5,0],[x,4,0]],keys:['v','v']}
     }
     const {keys,frames}=best;
     const start=piece.born,end=piece.hit;
     const poses=[[start,frames[0],'']],buttons=[];
     let step=(end-5-start)/(keys.length+1);
     for(let j=0;j<keys.length;j++){
      const tick=Math.round(start+(j+1)*step)+(step>=4?rng(3)-1:0)
      poses.push([tick,frames[j+1],keys[j]]);
      if(keys[j]!=='v')buttons.push([tick,keys[j]])
     }
     const height=frames.at(-1)[1]
     for(let y=height;y>=piece.r;y--){
       if(!valid(piece,[piece.pivot,y,0],n,filled))throw Error('blocked drop')
     }
     for(let k=0;k<5;k++){
      const f=[.12,.36,.68,.9,1][k];
      const y=k===4?piece.r:Math.max(piece.r+1,Math.round(height+(piece.r-height)*f))
      poses.push([end-4+k,[piece.pivot,y,0],'D'])
     }
     buttons.push([end-4,'D'])
     return {poses,buttons,height,keys:keys.join('')}
    }
    function make(seed){
     if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('invalid seed')
     const rng=random(seed)
     const boards=stages.map(v=>{
      const index=rng(v.layouts.length);
      const filled=new Set(),parts=[],owner=[];
      const due=v.lock.map(a=>a.slice());
      for(const [k,[born,hit,r,left,right]] of v.events.entries()){
       const [low,high]=v.layouts[index][k];
       const cells=low.map(x=>[x,r]).concat(high.map(x=>[x,r+1]));
       const piece={born,hit,r,cells,pivot:low[Math.floor((low.length-1)/2)],left:low[0],width:low.length}
       Object.assign(piece,route(piece,rng,v.n,filled,parts.at(-1)?.keys))
       for(const [x,y] of cells){
        if(filled.has(x+8*y)||y>0&&!filled.has(x+8*(y-1)))throw Error('unsupported')
        filled.add(x+8*y);owner[x+8*y]=k
       }
       parts.push(piece)
      }
      if(filled.size!==3*v.n)throw Error('gap')
      return {n:v.n,start:v.start,finish:v.lock.map(row=>row.at(-1)),clear:v.clear,index,parts,owner,due}
     })
     return {version:1,seed,boards,all:boards.flatMap(b=>b.parts)}
    }
    function pose(p,f){
     for(let i=p.poses.length-1;i>=0;i--)if(f>=p.poses[i][0])return p.poses[i][1]
     return p.poses[0][1]
    }
    function key(p,f){
     for(let i=0;i<p.buttons.length;i++){
      let [s,k]=p.buttons[i]
      if(f>=s&&f<Math.min(s+5,(p.buttons[i+1]?.[0]??Infinity)-1))return k==='t'?'T':k
     }
     return ''
    }
    return {make,tiles,pose,key}
    })();

    const render=(()=>{
    const W=640,H=360,pix=new Uint8Array(W*H),glyphs={};
    for(let [name,[w,h,b64]] of Object.entries(sprites)){
     const pack=atob(b64),stride=Math.ceil(w/8),rows=[];
     for(let y=0;y<h;y++){
      const row=new Uint8Array(w);
      for(let x=0;x<w;x++)if(pack.charCodeAt(y*stride+(x>>3))&(128>>(x&7)))row[x]=255;
      rows.push(row)
     }
     glyphs[name]=rows
    }
    function paste(id,x,y){for(let row of glyphs[id])pix.set(row,y++*W+x)}
    function rect(x,y,w,h,c=255){
     for(let j=y;j<y+h;j++)pix.fill(c,W*j+x,W*j+x+w)
    }
    function edge(x,y,n){rect(x,y,n,n);rect(x+2,y+2,n-4,n-4,0)}
    function text(s,x,y,k=2){
     x-=Math.round((6*s.length-1)*k*.5)
     for(let ch of s){
      font[ch].forEach((row,j)=>{for(let i=0;i<5;i++)if(row&(16>>i))rect(x+i*k,y+j*k,k,k)})
      x+=6*k
     }
    }
    function star(x,y,n){rect(x-n,y,2*n+1,1);rect(x,y-n,1,2*n+1)}
    const pen=surface(pix);
    function frame(plan,tick,stamp,stage,points0,last){
     const f=Math.min(959,Math.max(0,Math.floor(tick))),v=plan.boards[0];
     paste('base8',0,0);
     const singer=fit(artist,10),name=fit(title,16);
     pen.word(singer,23+(singer.length-1)*8,15,14,2);
     const size=Math.min(19,Math.floor(277/name.length)-3);
     pen.word(name,320,15,size,3);
     pen.txt(clock(D),596,342);
     let lines=v.finish.filter(z=>z<=f).length
     const hits=plan.all.filter(p=>f>=p.hit).length;
     const points=(points0+hits*100+300*lines+1000*Number(f>=v.clear+12))%100000;
     text(String(points).padStart(5,'0'),76,183,3);
     text(String((stage*3+lines)%100).padStart(2,'0'),76,260,4);
     if(f<v.clear+17)for(let k=0;k<lines;k++)rect(24+43*k,298,16,16)
     text(String((stage+1)%100).padStart(2,'0'),564,215,4);
     const next=plan.all.find(p=>p.born>f)
     if(next){
      const cells=motion.tiles(next,motion.pose(next,next.born)),xs=cells.map(c=>c[2]),ys=cells.map(c=>c[3]);
      const a=Math.min(...xs)+Math.max(...xs),b=Math.min(...ys)+Math.max(...ys)
      for(let [i,j,x,y] of cells){
       let u=564+(2*x-a)*11,z=104+(b-2*y)*11;
       rect(u-10,z-8,20,16);rect(u-8,z-10,16,20);rect(u-8,z-8,16,16,0);rect(u-7,z-7,14,14);rect(u-5,z-5,6,2,0)
      }
     }else{star(564,104,10);star(580,92,4);star(547,115,4)}
     const current=v.parts.find(p=>p.born<=f&&f<=p.hit)
     const key=current?motion.key(current,f):''
     Array.from('<>TD').forEach((k,j)=>paste(k+(k===key?'1':'0'),498+j*34,276))
     text(clock(stamp),41,342)
     for(let j=0;j<72;j++)if((j+.4)/72<=stamp/D)rect(76+j*6,346,5,6)
     const X=i=>320+(2*i+1-v.n)*19,Y=j=>313-38*j
     const row=v.start.filter(k=>k<=f).length-1;
     for(let p of v.parts){
      if(f<p.born)continue;
      if(f>=p.hit-4&&f<p.hit+2){
       const left=X(p.left)-16,right=left+(p.width-1)*38+32,top=Y(p.height)-12
       for(let x of [left,right]){
        rect(x,top,1,Y(p.r)-top)
        rect(x+(x===left?-3:3),top+15,1,Y(p.r)-top-24)
       }
      }
      for(let [i,r,c,y] of motion.tiles(p,motion.pose(p,f))){
       let xx=X(c),yy=Y(y),age=f-v.clear-Math.floor(Math.abs(i-(v.n-1)/2)*2)-r
       if(age>=0){
        if(age<=2)rect(xx-17,yy-17,34,34)
        else if(age<8){let radius=(8-age)*3;edge(xx-radius,yy-radius,radius*2)}
        if(age>=5&&age<=12)for(let dx of [-1,1])for(let dy of [-1,1]){
         let side=3-Math.floor((age-5)/3);rect(xx+dx*(age+5),yy+dy*(age+5),side,side)
        }
       }else{
        if(r>p.r&&f<v.due[r][i])paste('note',xx-18,yy-18);
        else{
          rect(xx-18,yy-18,36,36,0);
          rect(xx-16,yy-17,32,34);rect(xx-17,yy-16,34,32);
          if(r<row)rect(xx-15,yy-15,30,30,0);
          const at=v.taps?.[r]?.[i];
          if(typeof at!=="number"||stamp>=at)pen.glyph(v.lines[r][i],xx,yy,24,r<row?255:0);
        }
       }
      }
      const age=f-p.hit
      if(age>=0&&age<=6){
       for(let x of [X(p.left)-18,X(p.left+p.width-1)+18])rect(x-1,Y(p.r)+13-age*2,2,age<4?5:2)
       rect(X(p.left)-16,Y(p.r)+17,38*p.width-6,2)
      }
     }
     if((f>=v.clear+13&&f<v.clear+29)){
      if(last){text('ALL CLEAR',320,154,5);star(176,172,5);star(464,172,5)}
      else{text('3 LINES',320,152,3);text('+1000',320,184,3)}
     }
     return pix
    }
    return frame
    })();

    const plans=[];
    for(let i=0;i<E.length;i+=3){
      const plan=motion.make((code+i*607)>>>0),v=plan.boards[0];
      v.lines=[0,1,2].map(r=>tokens(E[i+r]?.s??[],v.n));
      v.taps=[0,1,2].map(r=>E[i+r]?.taps?tokens(E[i+r].taps,v.n):null);
      // Only clear the rows that actually played on a partial final board.
      const rows=Math.min(3,E.length-i);
      if(rows<3){
        v.finish.length=rows;
        plan.all=v.parts=v.parts.filter(part=>part.r<rows);
        for(const part of v.parts)part.cells=part.cells.filter(([,row])=>row<rows);
      }
      plans.push(plan);
    }
    return {frame(t,i){
      const stage=Math.floor(i/3),r=i%3,p=plans[stage],v=p.boards[0],e=E[i],age=t-e.start;
      const last=i===E.length-1;
      const clear=r===2||last?Math.min(.37,.21*e.len):0;
      const play=(e.len-clear)*.655;
      let f=v.start[r]+(v.finish[r]-v.start[r])*sat(age/play);
      if(age>=play){
        const a=sat((age-play)/(e.len-play-clear));
        f=v.finish[r]+a*((r===2?v.clear:v.start[r+1])-1-v.finish[r]);
      }
      if(clear&&age>=e.len-clear)f=v.clear+30*sat((age-e.len+clear)/clear);
      return render(p,f,t,stage,stage*(100*v.parts.length+1900),last)
    }};
  }

  function render(out,time){
    const t=Math.max(0,Math.min(D,time));
    const index=blocks.findLastIndex(b=>b.start<=t),block=blocks[index];
    let pixels;
    if(!block||t>=block.end){
      pixels=card(t,blocks[index+1]?.k??Math.max(0,modes.indexOf(setting.mode)),!!block&&index===blocks.length-1);
    }else{
      if(active!==block){
        const code=(setting.seed+Math.imul(index,0x9e3779b9))>>>0;
        game=[bricks,snake,push,drop][block.k](block.E,code);
        active=block;
      }
      pixels=game.frame(t,block.E.findLastIndex(e=>e.start<=t));
    }
    for(let i=0;i<pixels.length;i++)rgba[i]=pixels[i]?0xffffffff:0xff000000;
    ctx.putImageData(frame,0,0);
    out.save();out.imageSmoothingEnabled=false;
    out.drawImage(screen,0,0,out.canvas.width,out.canvas.height);out.restore();
  }
  return {configure,render};
}
const api={create,normalize,timeline,seed};
if(typeof module!=='undefined')module.exports=api;else root.ArcadeStudio=api;
const font={"0":[14,17,19,21,25,17,14],"1":[4,12,4,4,4,4,14],"2":[14,17,1,2,4,8,31],"3":[30,1,1,14,1,1,30],"4":[2,6,10,18,31,2,2],"5":[31,16,16,30,1,1,30],"6":[14,16,16,30,17,17,14],"7":[31,1,2,4,8,8,8],"8":[14,17,17,14,17,17,14],"9":[14,17,17,15,1,1,14],"M":[17,27,21,21,17,17,17],"I":[14,4,4,4,4,4,14],"O":[14,17,17,17,17,17,14],"X":[17,17,10,4,10,17,17],":":[0,4,4,0,4,4,0],"/":[1,1,2,4,8,16,16],"*":[10,31,31,31,14,4,0],"+":[0,4,4,31,4,4,0],"A":[14,17,17,31,17,17,17],"E":[31,16,16,30,16,16,31],"G":[15,16,16,23,17,17,15],"T":[31,4,4,4,4,4,4],"S":[15,16,16,14,1,1,30],"C":[15,16,16,16,16,16,15],"L":[16,16,16,16,16,16,31],"R":[30,17,17,30,20,18,17],"K":[17,18,20,24,20,18,17],"N":[17,25,21,19,17,17,17]," ":[0,0,0,0,0,0,0],"B":[30,17,17,30,17,17,30],"D":[30,17,17,17,17,17,30],"P":[30,17,17,30,16,16,16],"V":[17,17,17,17,17,10,4],"U":[17,17,17,17,17,17,14],"F":[31,16,16,30,16,16,16],"H":[17,17,17,31,17,17,17],"-":[0,0,0,31,0,0,0],"Y":[17,17,10,4,4,4,4],"W":[17,17,17,21,21,21,10],".":[0,0,0,0,0,6,6],"J":[7,2,2,2,2,18,12],"Q":[14,17,17,17,21,18,13],"Z":[31,1,2,4,8,16,31],">":[0,16,8,4,8,16,0],"<":[0,1,2,4,2,1,0],"!":[4,4,4,4,4,0,4]};
const maps=[
{"id":1,"count":1,"board":["      #####       ","    ###___###     ","    #_______#     ","#####_______######","#________________#","##______________##"," #####_____###### ","     ##__###      ","      ####        "],"boxes":[[6,3],[7,3],[8,3],[9,3],[10,3],[12,4]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[5,2],[6,2]]],[[0,0,1,1]]],[[[[6,3],[6,2],[7,2]]],[[1,0,1,1]]],[[[[7,3],[7,2],[8,2]]],[[2,0,1,1]]],[[[[8,3],[8,2],[9,2]]],[[3,0,1,1]]],[[[[9,3],[9,2],[10,2]]],[[4,0,1,1]]],[[[[10,3],[11,3],[11,4],[11,5],[12,5],[13,5],[13,4]]],[[5,0,2,1]]]]},
{"id":2,"count":2,"board":["      #####       ","   ####___#####   ","  ##__________##  ","###____________###","#________________#","###____________###","  ###________###  ","    ####__####    ","       ####       "],"boxes":[[4,4],[7,5],[8,3],[9,5],[10,3],[11,5]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[3,3],[3,4]],[[8,6],[7,6]]],[[0,0,0,2],[1,1,3,1]]],[[[[5,4],[5,3],[6,3],[7,3],[7,2],[8,2]],[[7,5],[8,5],[8,6],[9,6]]],[[2,0,1,1],[3,1,3,1]]],[[[[8,3],[9,3],[9,2],[10,2]],[[9,5],[10,5],[10,6],[11,6]]],[[4,0,1,1],[5,1,3,1]]]]},
{"id":3,"count":3,"board":["  ######  ######  "," ##____####____## "," #______________# "," #______________# "," ##____________## "," #______________# "," #_____##_______# "," ###__######__### ","   ####    ####   "],"boxes":[[6,5],[7,3],[9,4],[9,3],[10,5],[12,4]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[5,6],[6,6]],[[8,2],[7,2]],[[10,3],[10,4]]],[[0,0,3,1],[1,1,1,1],[2,2,2,1]]],[[[[6,5],[7,5],[8,5],[9,5],[9,6],[10,6]],[[7,3],[8,3],[8,2],[9,2]],[[9,4],[10,4],[11,4],[11,5],[12,5],[13,5],[13,4]]],[[3,1,1,1],[4,0,3,1],[5,2,2,1]]]]},
{"id":4,"count":4,"board":["     #########    ","   ###___#___##   "," ###__________### ","##______________##","#________________#","##______________##"," ###__________### ","   ##___###___#   ","    ##### #####   "],"boxes":[[3,4],[6,2],[7,5],[10,4],[9,3],[10,5],[12,4]],"targets":[[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[1,4],[2,4]],[[7,1],[6,1]],[[7,7],[7,6]],[[11,3],[11,4]]],[[0,0,0,2],[1,1,1,2],[2,2,3,1],[3,3,2,2]]],[[[[4,4]],[[6,3],[7,3],[8,3],[8,2],[9,2]],[[7,5],[8,5],[9,5],[9,6],[10,6]],[[9,4],[10,4],[11,4],[11,5],[12,5],[13,5],[13,4]]],[[4,1,1,1],[5,2,3,1],[6,3,2,1]]]]},
{"id":5,"count":1,"board":["  ######          "," ##____###        "," #_______####     "," #__________###   "," ###__________### ","   ###__________##","     ###_________#","       #####____##","           ###### "],"boxes":[[6,2],[7,3],[8,3],[10,4],[10,5],[11,5]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[5,1],[6,1]]],[[0,0,1,2]]],[[[[6,3],[6,2],[7,2]]],[[1,0,1,1]]],[[[[7,3],[7,2],[8,2]]],[[2,0,1,1]]],[[[[8,3],[9,3],[10,3],[11,3],[11,4]]],[[3,0,2,1]]],[[[[10,4],[11,4],[12,4],[12,5],[12,6],[11,6],[10,6]]],[[4,0,3,1]]],[[[[10,5],[10,6],[11,6]]],[[5,0,3,1]]]]},
{"id":6,"count":2,"board":[" ##### #####      ","##___###___#      ","#__________##     ","##__________###   "," ##___________##  ","  ###__________###","    ##___________#","     #######___###","           #####  "],"boxes":[[4,2],[6,4],[6,3],[7,5],[8,3],[9,5]],"targets":[[4,4],[5,4],[6,4],[7,4],[8,4],[9,4]],"events":[[[[[3,1],[4,1]],[[7,3],[7,4]]],[[0,0,1,2],[1,1,2,1]]],[[[[4,3],[5,3],[5,2],[6,2]],[[6,4],[6,5],[6,6],[7,6]]],[[2,0,1,1],[3,1,3,1]]],[[[[6,3],[7,3],[7,2],[8,2]],[[7,5],[8,5],[8,6],[9,6]]],[[4,0,1,1],[5,1,3,1]]]]},
{"id":7,"count":3,"board":["       ####       ","      ##__##      ","    ###____###    ","  ###________###  "," ##____________## "," #______________# "," ####________#### ","    #________#    ","    ##########    "],"boxes":[[4,5],[7,3],[10,5],[9,6],[10,3],[12,5]],"targets":[[6,5],[7,5],[8,5],[9,5],[10,5],[11,5]],"events":[[[[[3,4],[3,5]],[[8,2],[7,2]],[[11,6],[11,5]]],[[0,0,0,2],[1,1,1,2],[2,2,2,2]]],[[[[5,5],[5,6],[6,6],[7,6],[8,6],[8,7],[9,7]],[[7,4],[8,4],[9,4],[9,3],[9,2],[10,2]],[[9,5],[10,5],[11,5],[11,4],[12,4],[13,4],[13,5]]],[[3,0,3,1],[4,1,1,2],[5,2,2,1]]]]},
{"id":8,"count":4,"board":[" #### ####   #### ","##__###__#####__##","#________________#","#________________#","##______________##"," #______________# "," ##____________## ","  #__########__#  ","  ####      ####  "],"boxes":[[4,4],[7,2],[8,5],[11,4],[10,3],[11,5],[13,4]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4],[12,4]],"events":[[[[[3,5],[3,4]],[[8,1],[7,1]],[[9,6],[8,6]],[[12,3],[12,4]]],[[0,0,0,2],[1,1,1,2],[2,2,3,1],[3,3,2,2]]],[[[[5,4]],[[7,3],[8,3],[9,3],[9,2],[10,2]],[[8,5],[9,5],[10,5],[10,6],[11,6]],[[10,4],[11,4],[12,4],[12,5],[13,5],[14,5],[14,4]]],[[4,1,1,1],[5,2,3,1],[6,3,2,1]]]]},
{"id":9,"count":1,"board":["  ########        "," ##______##       ","##________##      ","#__________#      ","###_______####    ","  ###__#_____###  ","    #__________#  ","    #######____#  ","          ######  "],"boxes":[[2,3],[5,2],[6,2],[7,2],[8,2]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3]],"events":[[[[[1,3]]],[[0,0,0,2]]],[[[[3,3],[3,2],[4,2],[4,1],[5,1]]],[[1,0,1,1]]],[[[[5,2],[5,1],[6,1]]],[[2,0,1,1]]],[[[[6,2],[6,1],[7,1]]],[[3,0,1,1]]],[[[[7,2],[7,1],[8,1]]],[[4,0,1,1]]]]},
{"id":10,"count":2,"board":["   #####   ###### ","  ##___#####____##","  #______##______#","  #____________###","  ##____________# ","   ####_________# ","   ###_____#___## ","   #___#___#___#  ","   #############  "],"boxes":[[6,4],[10,4],[10,5],[13,4],[12,3],[13,6]],"targets":[[8,4],[9,4],[10,4],[11,4],[12,4],[13,4]],"events":[[[[[4,4],[5,4]],[[11,3],[11,4]]],[[0,0,0,2],[1,1,2,1]]],[[[[7,4],[7,5],[8,5],[9,5],[9,6],[10,6]],[[10,4],[11,4],[12,4],[12,5],[13,5],[14,5],[14,4]]],[[2,0,3,1],[3,1,2,2]]],[[[[10,5],[11,5],[12,5],[12,6],[12,7],[13,7]],[[12,4],[13,4],[13,3],[13,2],[12,2]]],[[4,1,1,1],[5,0,3,2]]]]},
{"id":11,"count":3,"board":["  ##### #####     "," ##___###___##### ","##_______#______##","#________________#","###____________###"," #_______________#"," ##_______#_____##","  ##__####___#### ","   ####  #####    "],"boxes":[[2,3],[5,4],[8,3],[7,4],[9,5],[12,5],[12,3],[14,5]],"targets":[[4,3],[5,3],[6,3],[7,3],[10,5],[11,5],[12,5],[13,5]],"events":[[[[[1,3]],[[6,5],[5,5]],[[9,4],[9,3]]],[[0,0,0,2],[1,1,3,1],[2,2,2,2]]],[[[[3,3],[3,4],[4,4],[5,4],[6,4],[6,5],[7,5]],[[5,4],[6,4],[6,5],[7,5],[8,5]],[[7,3],[8,3],[9,3],[10,3],[11,3],[11,4],[12,4],[13,4],[13,5]]],[[3,0,3,1],[4,1,0,1],[5,2,2,1]]],[[[[7,4]],[[9,5],[9,4],[10,4],[11,4],[11,3],[11,2],[12,2]],[[12,5],[13,5],[13,6],[14,6],[15,6],[15,5]]],[[6,1,1,2],[7,2,2,1]]]]},
{"id":12,"count":4,"board":[" ###############  "," #_____________#  ","##_____________###","#________________#","##_____________###"," #_____________#  "," #____##___#___#  "," #__####__###__#  "," ####  #### ####  "],"boxes":[[3,3],[6,2],[7,4],[10,3],[9,2],[10,5],[12,3]],"targets":[[5,3],[6,3],[7,3],[8,3],[9,3],[10,3],[11,3]],"events":[[[[[1,3],[2,3]],[[5,1],[6,1]],[[8,5],[7,5]],[[11,2],[11,3]]],[[0,0,0,2],[1,1,1,1],[2,2,3,1],[3,3,2,2]]],[[[[4,3]],[[6,2],[7,2],[8,2],[8,1],[9,1]],[[7,4],[8,4],[9,4],[9,5],[9,6],[10,6]],[[9,3],[10,3],[11,3],[11,4],[12,4],[13,4],[13,3]]],[[4,1,1,1],[5,2,3,2],[6,3,2,1]]]]},
{"id":13,"count":1,"board":["         ####     ","       ###__####  ","    ####_______#  ","  ###__________#  "," ##___________##  ","##__________###   ","#_________###     ","#_____#####       ","#######           "],"boxes":[[5,5],[6,5],[7,5],[8,5],[10,4],[10,3]],"targets":[[5,4],[6,4],[7,4],[8,4],[9,4],[10,4]],"events":[[[[[4,6],[5,6]]],[[0,0,3,1]]],[[[[5,5],[5,6],[6,6]]],[[1,0,3,1]]],[[[[6,5],[6,6],[7,6]]],[[2,0,3,1]]],[[[[7,5],[7,6],[8,6]]],[[3,0,3,1]]],[[[[8,5],[9,5],[10,5],[11,5],[11,4]]],[[4,0,2,1]]],[[[[10,4],[11,4],[11,3],[11,2],[10,2]]],[[5,0,1,1]]]]},
{"id":14,"count":2,"board":[" ####        #### ","##__##      ##__##","#____########____#","##______________##"," #______________# "," #______________# "," ###__________### ","   ##_______###   ","    #########     "],"boxes":[[5,4],[7,5],[7,4],[8,6],[9,4],[11,5],[11,4],[13,5]],"targets":[[5,5],[6,5],[7,5],[8,5],[9,5],[10,5],[11,5],[12,5]],"events":[[[[[4,3],[5,3]],[[8,4],[8,5]]],[[0,0,1,1],[1,1,2,1]]],[[[[5,4],[6,4],[6,3],[7,3]],[[7,5],[7,6],[7,7],[8,7]]],[[2,0,1,1],[3,1,3,1]]],[[[[7,4],[8,4],[8,3],[9,3]],[[8,6],[9,6],[10,6],[11,6],[12,6],[12,5]]],[[4,0,1,1],[5,1,2,1]]],[[[[9,4],[10,4],[10,3],[11,3]],[[11,5],[12,5],[12,4],[13,4],[14,4],[14,5]]],[[6,0,1,1],[7,1,2,1]]]]},
{"id":15,"count":3,"board":["  #######         ","  #_____#####     ","  #_________####  ","######_________###","#________________#","###_________######","  ####__________# ","     ######_____# ","          ####### "],"boxes":[[4,4],[7,3],[10,4],[9,5],[10,3],[13,4]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[3,5],[3,4]],[[7,1],[7,2]],[[12,4],[11,4]]],[[0,0,0,2],[1,1,1,1],[2,2,2,2]]],[[[[5,4],[5,5],[6,5],[7,5],[8,5],[8,6],[9,6]],[[7,3],[8,3],[9,3],[9,2],[10,2]],[[9,4],[10,4],[11,4],[12,4],[12,3],[13,3],[14,3],[14,4]]],[[3,0,3,1],[4,1,1,1],[5,2,2,2]]]]},
{"id":16,"count":4,"board":["  ##############  ","  #____________#  ","  #__#______#__#  ","###____________###","#________________#","###____________###","  #__#______#__#  ","  #____________#  ","  ##############  "],"boxes":[[3,4],[6,2],[7,6],[10,4],[9,2],[10,6],[13,4]],"targets":[[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[1,4],[2,4]],[[5,1],[6,1]],[[8,7],[7,7]],[[11,5],[11,4]]],[[0,0,0,2],[1,1,1,2],[2,2,3,2],[3,3,2,2]]],[[[[4,4]],[[6,3],[7,3],[8,3],[8,2],[8,1],[9,1]],[[7,5],[8,5],[9,5],[9,6],[9,7],[10,7]],[[9,4],[10,4],[11,4],[12,4],[12,5],[13,5],[14,5],[14,4]]],[[4,1,1,2],[5,2,3,2],[6,3,2,2]]]]},
{"id":17,"count":1,"board":[" #########        ","##_______###      ","#__________#      ","##________##      "," ###______######  ","   ####________###","      #__________#","      ##________##","       ########## "],"boxes":[[4,2],[5,2],[6,2],[8,3],[9,4],[11,6],[13,6]],"targets":[[4,3],[5,3],[6,3],[7,3],[9,6],[10,6],[11,6]],"events":[[[[[3,1],[4,1]]],[[0,0,1,1]]],[[[[4,2],[4,1],[5,1]]],[[1,0,1,1]]],[[[[5,2],[5,1],[6,1]]],[[2,0,1,1]]],[[[[6,2],[7,2],[8,2],[9,2],[9,3]]],[[3,0,2,1]]],[[[[8,3],[9,3]]],[[4,0,1,2]]],[[[[9,5],[10,5],[11,5],[12,5],[12,6]]],[[5,0,2,1]]],[[[[11,6],[12,6],[12,7],[13,7],[14,7],[14,6]]],[[6,0,2,2]]]]},
{"id":18,"count":2,"board":["       #########  ","   #####__##___#  ","  ##__________##  ","###____________###","#________________#","####______#_____##","   #_________#### ","   #____######    ","   ######         "],"boxes":[[7,6],[10,4],[9,5],[10,3],[13,4]],"targets":[[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[6,7],[7,7]],[[11,3],[11,4]]],[[0,0,3,2],[1,1,2,2]]],[[[[7,5],[8,5],[8,6],[9,6]],[[9,4],[9,3],[9,2],[10,2]]],[[2,0,3,1],[3,1,1,1]]],[[[[9,5]],[[10,3],[11,3],[12,3],[13,3],[14,3],[14,4]]],[[4,1,2,2]]]]},
{"id":19,"count":3,"board":["       ####       ","     ###__###     ","     #______#     ","   ###______###   ","   #__________#   ","  ##__________##  ","###____________###","#________________#","##################"],"boxes":[[6,6],[7,3],[10,4],[9,6],[10,3],[12,4]],"targets":[[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[7,7],[6,7]],[[6,2],[7,2]],[[11,5],[11,4]]],[[0,0,3,2],[1,1,1,1],[2,2,2,2]]],[[[[6,5],[7,5],[8,5],[8,6],[8,7],[9,7]],[[7,3],[8,3],[9,3],[9,2],[10,2]],[[9,4],[10,4],[11,4],[11,5],[12,5],[13,5],[13,4]]],[[3,0,3,2],[4,1,1,1],[5,2,2,1]]]]},
{"id":20,"count":4,"board":["#####        #####","#___##########___#","#________________#","##______________##"," ##____________## ","  ##__________##  ","   ##________##   ","    ##______##    ","     ########     "],"boxes":[[4,4],[6,6],[7,3],[10,4],[9,6],[10,3],[12,4]],"targets":[[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4]],"events":[[[[[3,3],[3,4]],[[7,7],[6,7]],[[6,2],[7,2]],[[11,3],[11,4]]],[[0,0,0,1],[1,1,3,2],[2,2,1,1],[3,3,2,2]]],[[[[4,4]],[[6,5],[7,5],[8,5],[8,6],[8,7],[9,7]],[[7,3],[8,3],[9,3],[9,2],[10,2]],[[9,4],[10,4],[11,4],[11,5],[12,5],[13,5],[13,4]]],[[4,1,3,2],[5,2,1,1],[6,3,2,1]]]]},
{"id":21,"count":1,"board":["  ##############  "," ##____________## "," #______________# "," ##____________## ","  #____________#  ","  #____####____#  ","  #____####____#  ","  #____________#  ","  ##############  "],"boxes":[[6,3],[7,3],[8,3],[9,3],[10,3],[11,3]],"targets":[[6,2],[7,2],[8,2],[9,2],[10,2],[11,2]],"events":[[[[[6,5],[6,4]]],[[0,0,3,1]]],[[[[6,3],[6,4],[7,4]]],[[1,0,3,1]]],[[[[7,3],[7,4],[8,4]]],[[2,0,3,1]]],[[[[8,3],[8,4],[9,4]]],[[3,0,3,1]]],[[[[9,3],[9,4],[10,4]]],[[4,0,3,1]]],[[[[10,3],[10,4],[11,4]]],[[5,0,3,1]]]]},
{"id":22,"count":2,"board":[" #### ####   #### "," #__###__## ##__# "," #____#___###___# "," ##___#____#___## ","  #____________#  ","  ##__________##  ","   #__________#   ","   ##________##   ","    ##########    "],"boxes":[[5,5],[9,5],[8,6],[9,3],[10,6],[12,5]],"targets":[[6,5],[7,5],[8,5],[9,5],[10,5],[11,5]],"events":[[[[[4,4],[4,5]],[[10,4],[10,5]]],[[0,0,0,1],[1,1,2,2]]],[[[[5,5],[5,6],[6,6],[7,6],[7,7],[8,7]],[[8,5],[8,4],[8,3],[8,2],[9,2]]],[[2,0,3,1],[3,1,1,2]]],[[[[8,6],[9,6],[9,7],[10,7]],[[9,4],[10,4],[11,4],[12,4],[13,4],[13,5]]],[[4,0,3,1],[5,1,2,1]]]]},
{"id":23,"count":3,"board":["   #########      "," ###_______###    "," #_______#___##   "," #____________##  "," ###___________## ","   ###__________# ","     ##___#_____# ","      ##______### ","       ########   "],"boxes":[[4,3],[6,4],[9,3],[8,2],[7,5],[11,5],[11,6],[14,5]],"targets":[[5,3],[6,3],[7,3],[8,3],[9,5],[10,5],[11,5],[12,5]],"events":[[[[[2,3],[3,3]],[[6,5]],[[11,3],[10,3]]],[[0,0,0,1],[1,1,3,1],[2,2,2,2]]],[[[[4,3],[4,2],[5,2],[6,2],[7,2],[7,1],[8,1]],[[6,4],[6,5]],[[8,3],[9,3],[10,3],[11,3],[12,3],[12,4],[12,5]]],[[3,0,1,1],[4,1,0,2],[5,2,2,1]]],[[[[8,2]],[[8,5],[8,6],[9,6],[9,7],[10,7],[11,7]],[[11,5],[12,5],[13,5],[13,6],[14,6],[15,6],[15,5]]],[[6,1,3,1],[7,2,2,2]]]]},
{"id":24,"count":4,"board":[" ##############   ","##_____##_____### ","#_______________##","#________________#","###____________###","#________________#","##_______________#"," ###_____##_____##","   ############## "],"boxes":[[3,3],[6,2],[7,5],[10,3],[8,5],[10,4],[11,6],[13,5]],"targets":[[5,3],[6,3],[7,3],[8,3],[9,5],[10,5],[11,5],[12,5]],"events":[[[[[1,3],[2,3]],[[5,1],[6,1]],[[8,6],[7,6]],[[11,4],[11,3]]],[[0,0,0,2],[1,1,1,1],[2,2,3,2],[3,3,2,2]]],[[[[4,3],[4,4],[5,4],[6,4],[7,4],[7,5]],[[6,2],[7,2],[8,2],[9,2],[10,2],[10,3]],[[7,4],[8,4],[9,4],[9,5],[10,5],[11,5],[12,5],[12,6],[12,7],[11,7]],[[9,3],[10,3],[11,3],[12,3],[13,3],[14,3],[14,4],[14,5]]],[[4,0,0,1],[5,1,1,1],[6,2,3,1],[7,3,2,1]]]]},
{"id":26,"count":2,"board":["   ############   "," ###__________### ","##______________##","#________________#","#________________#","#________________#","##______________##"," ###__________### ","   ############   "],"boxes":[[4,5],[7,4],[6,2],[7,5],[8,2],[9,6],[10,2],[11,6],[13,4]],"targets":[[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4],[12,4]],"events":[[[[[4,7],[4,6]],[[8,5],[8,4]]],[[0,0,3,1],[1,1,2,2]]],[[[[4,5],[5,5],[6,5],[6,6],[7,6]],[[6,4],[7,4],[7,3],[7,2],[7,1],[6,1]]],[[2,1,1,2],[3,0,3,1]]],[[[[7,5],[8,5],[8,6],[8,7],[9,7]],[[6,3],[7,3],[7,2],[7,1],[8,1]]],[[4,1,1,2],[5,0,3,2]]],[[[[9,5],[10,5],[10,6],[10,7],[11,7]],[[8,3],[9,3],[9,2],[9,1],[10,1]]],[[6,1,1,2],[7,0,3,2]]],[[[[11,5],[12,5],[13,5],[14,5],[14,4]],[[10,3]]],[[8,0,2,1]]]]},
{"id":31,"count":3,"board":[" ############     "," #__________####  ","##_____________#  ","#______________###","#________________#","###______________#","  #_____________##","  ####__________# ","     ############ "],"boxes":[[4,2],[5,4],[7,3],[7,2],[9,3],[7,5],[9,4],[10,6],[13,5]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3],[8,5],[9,5],[10,5],[11,5]],"events":[[[[[5,1],[4,1]],[[4,5],[5,5]],[[8,4],[8,3]]],[[0,0,1,1],[1,1,3,1],[2,2,2,1]]],[[[[4,2],[5,2],[6,2],[6,1],[7,1]],[[5,4],[6,4],[6,5]],[[7,3],[8,3],[8,2],[9,2],[10,2],[10,3]]],[[3,0,1,1],[4,2,2,1],[5,1,0,1]]],[[[[7,2],[8,2],[9,2],[9,3]],[[7,5],[7,6],[8,6],[9,6],[9,7],[10,7]],[[9,3],[10,3],[11,3],[12,3],[13,3],[14,3],[14,4],[14,5]]],[[6,0,1,1],[7,1,3,1],[8,2,2,2]]]]},
{"id":35,"count":3,"board":[" ################ ","##______________##","#________________#","#________________#","##______________##","#________________#","#________________#","##______________##"," ################ "],"boxes":[[3,3],[5,2],[8,3],[7,2],[10,3],[6,5],[9,6],[10,4],[12,5]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3],[8,5],[9,5],[10,5],[11,5]],"events":[[[[[2,4],[2,3]],[[4,1],[5,1]],[[9,4],[9,3]]],[[0,0,0,1],[1,1,1,1],[2,2,2,2]]],[[[[3,3],[3,4],[4,4],[5,4],[5,5]],[[5,2],[6,2],[6,1],[7,1]],[[7,3],[8,3],[9,3],[9,2],[10,2],[11,2],[11,3]]],[[3,1,1,1],[4,2,2,2],[5,0,0,2]]],[[[[7,5],[7,6],[8,6],[8,7],[9,7]],[[7,2],[8,2],[9,2],[10,2],[10,3]],[[9,3],[10,3],[11,3],[12,3],[13,3],[13,4],[13,5]]],[[6,0,3,1],[7,1,1,1],[8,2,2,1]]]]},
{"id":38,"count":2,"board":["   ############   "," ###__________### ","##______________##","#________________#","#________________#","#________________#","##______________##"," ###__________### ","   ############   "],"boxes":[[3,4],[5,5],[6,3],[7,6],[8,5],[9,2],[10,6],[13,4],[12,6],[15,4]],"targets":[[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4],[12,4],[13,4]],"events":[[[[[2,5],[2,4]],[[4,6],[5,6]]],[[0,0,0,1],[1,1,3,1]]],[[[[3,4],[3,3],[4,3],[5,3],[5,2],[6,2]],[[5,5],[6,5],[6,6],[6,7],[7,7]]],[[2,0,1,1],[3,1,3,2]]],[[[[6,3],[7,3],[8,3],[8,2],[8,1],[9,1]],[[7,5],[7,6],[8,6]]],[[4,1,3,1],[5,0,1,2]]],[[[[9,3],[10,3],[11,3],[12,3],[13,3],[14,3],[14,4]],[[8,5],[9,5],[9,6],[9,7],[10,7]]],[[6,1,3,2],[7,0,2,2]]],[[[[12,4],[13,4],[14,4],[14,5],[15,5],[16,5],[16,4]],[[10,5],[11,5],[11,6],[11,7],[12,7]]],[[8,1,3,2],[9,0,2,2]]]]},
{"id":43,"count":3,"board":[" ############     "," #__________####  ","##_____________#  ","#______________###","#________________#","###______________#","  #_____________##","  ####__________# ","     ############ "],"boxes":[[3,3],[5,5],[8,3],[7,2],[10,3],[6,5],[9,4],[10,6],[12,5],[14,5]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3],[8,5],[9,5],[10,5],[11,5],[12,5]],"events":[[[[[1,3],[2,3]],[[4,6],[5,6]],[[9,2],[9,3]]],[[0,0,0,1],[1,1,3,2],[2,2,2,2]]],[[[[3,3],[3,4],[4,4],[5,4],[5,5]],[[5,4],[6,4],[7,4],[8,4],[8,3],[8,2],[8,1],[7,1]],[[7,3],[8,3],[9,3],[9,2],[10,2],[11,2],[11,3]]],[[3,1,1,1],[4,2,2,2],[5,0,0,2]]],[[[[7,5],[7,6],[8,6],[9,6],[9,7],[10,7]],[[7,2],[8,2],[9,2],[9,3]],[[9,3],[10,3],[11,3],[12,3],[13,3],[13,4],[13,5]]],[[6,1,1,1],[7,0,3,1],[8,2,2,1]]],[[[[10,6]],[[9,4]],[[12,5],[13,5],[13,6],[14,6],[15,6],[15,5]]],[[9,2,2,2]]]]},
{"id":47,"count":3,"board":[" ################ ","##______________##","#________________#","#________________#","##______________##","#________________#","#________________#","##______________##"," ################ "],"boxes":[[4,2],[5,5],[8,3],[7,5],[8,2],[9,5],[9,6],[10,3],[12,5],[14,5]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3],[8,5],[9,5],[10,5],[11,5],[12,5]],"events":[[[[[3,1],[4,1]],[[5,7],[5,6]],[[9,4],[9,3]]],[[0,0,1,1],[1,1,3,2],[2,2,2,2]]],[[[[4,2],[5,2],[6,2],[7,2],[7,1],[8,1]],[[5,4],[6,4],[6,5],[6,6],[7,6]],[[7,3],[8,3],[9,3],[9,4],[10,4],[10,5]]],[[3,1,3,2],[4,0,1,1],[5,2,2,1]]],[[[[8,2],[9,2],[10,2]],[[7,4],[7,5],[7,6],[8,6],[8,7],[9,7]],[[9,5],[10,5],[11,5],[11,6],[12,6],[13,6],[13,5]]],[[6,1,3,1],[7,0,1,2],[8,2,2,1]]],[[[[10,4]],[[9,6]],[[12,5],[13,5],[13,6],[14,6],[15,6],[15,5]]],[[9,2,2,2]]]]},
{"id":50,"count":2,"board":["   ############   "," ###__________### ","##______________##","#________________#","#________________#","#________________#","##______________##"," ###__________### ","   ############   "],"boxes":[[2,4],[6,4],[5,3],[6,5],[7,5],[8,3],[9,6],[11,4],[11,5],[13,4],[15,4]],"targets":[[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[10,4],[11,4],[12,4],[13,4]],"events":[[[[[1,3],[1,4]],[[7,3],[7,4]]],[[0,0,0,1],[1,1,2,2]]],[[[[2,4],[2,3],[3,3],[4,3],[4,2],[5,2]],[[5,4],[5,5],[5,6],[6,6]]],[[2,0,1,1],[3,1,3,1]]],[[[[5,3],[6,3],[7,3],[7,2],[8,2]],[[6,5],[6,6],[7,6]]],[[4,1,3,1],[5,0,1,1]]],[[[[8,3],[9,3],[10,3],[11,3],[12,3],[12,4]],[[7,5],[8,5],[8,6],[8,7],[9,7]]],[[6,1,3,2],[7,0,2,1]]],[[[[11,4],[12,4],[12,5],[13,5],[14,5],[14,4]],[[9,5],[10,5],[10,6],[11,6]]],[[8,1,3,1],[9,0,2,1]]],[[[[13,4],[14,4],[14,5],[15,5],[16,5],[16,4]],[[11,5]]],[[10,0,2,2]]]]},
{"id":55,"count":3,"board":[" ############     "," #__________####  ","##_____________#  ","#______________###","#________________#","###______________#","  #_____________##","  ####__________# ","     ############ "],"boxes":[[4,2],[5,4],[7,3],[7,2],[10,3],[6,5],[9,4],[10,6],[13,5],[12,6],[13,4]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3],[8,5],[9,5],[10,5],[11,5],[12,5],[13,5]],"events":[[[[[3,1],[4,1]],[[5,6],[5,5]],[[9,3],[8,3]]],[[0,0,1,1],[1,1,3,1],[2,2,2,1]]],[[[[4,2],[5,2],[6,2],[6,1],[7,1]],[[5,4],[5,5]],[[7,3],[8,3],[9,3],[9,2],[10,2],[11,2],[11,3]]],[[3,0,1,1],[4,2,2,2],[5,1,0,2]]],[[[[7,2],[8,2],[9,2],[9,3]],[[7,5],[7,6],[8,6],[9,6],[9,7],[10,7]],[[9,3],[10,3],[11,3],[12,3],[13,3],[14,3],[14,4],[14,5]]],[[6,0,1,1],[7,1,3,1],[8,2,2,2]]],[[[[9,4]],[[10,6],[11,6],[11,7],[12,7]],[[12,5],[12,4],[12,3],[13,3]]],[[9,1,3,1],[10,2,1,1]]]]},
{"id":59,"count":3,"board":[" ################ ","##______________##","#________________#","#________________#","##______________##","#________________#","#________________#","##______________##"," ################ "],"boxes":[[2,3],[5,4],[8,3],[7,2],[10,3],[6,5],[9,4],[10,6],[12,5],[12,4],[14,5]],"targets":[[4,3],[5,3],[6,3],[7,3],[8,3],[8,5],[9,5],[10,5],[11,5],[12,5],[13,5]],"events":[[[[[1,2],[1,3]],[[5,6],[5,5]],[[9,2],[9,3]]],[[0,0,0,2],[1,1,3,1],[2,2,2,2]]],[[[[3,3],[3,4],[4,4],[5,4],[5,5]],[[5,4],[6,4],[7,4],[8,4],[8,3],[8,2],[8,1],[7,1]],[[7,3],[8,3],[9,3],[9,2],[10,2],[11,2],[11,3]]],[[3,1,1,1],[4,2,2,2],[5,0,0,2]]],[[[[7,5],[7,6],[8,6],[9,6],[9,7],[10,7]],[[7,2],[8,2],[9,2],[9,3]],[[9,3],[10,3],[11,3],[12,3],[13,3],[13,4],[13,5]]],[[6,1,1,1],[7,0,3,1],[8,2,2,1]]],[[[[10,6]],[[9,4],[10,4],[11,4],[11,3],[12,3]],[[12,5],[13,5],[13,6],[14,6],[15,6],[15,5]]],[[9,1,1,1],[10,2,2,1]]]]}
];
const stages=[{"n":8,"clear":838,"start":[480,602,697],"events":[[480,506,0,0,2],[509,534,0,2,5],[537,562,0,5,8],[602,628,1,0,4],[632,658,1,4,8],[697,722,2,0,3],[725,750,2,3,5],[753,778,2,5,8]],"layouts":[[[[0,1],[]],[[2,3,4],[]],[[5,6,7],[7]],[[0,1,2,3],[]],[[4,5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[]],[[0,1,2],[0]],[[4,5,6,7],[]],[[1,2],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[]],[[0,1,2],[2]],[[4,5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[7]],[[0,1,2],[]],[[4,5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[7]],[[0,1,2],[0]],[[4,5,6],[]],[[1,2],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[7]],[[0,1,2],[0]],[[4,5,6],[5]],[[1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[7]],[[0,1,2],[2]],[[4,5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[]],[[2,3,4],[3]],[[5,6,7],[7]],[[0,1,2],[2]],[[4,5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[]],[[2,3,4],[4]],[[5,6,7],[]],[[0,1,2,3],[]],[[5,6,7],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[]],[[2,3,4],[4]],[[5,6,7],[]],[[0,1,2,3],[]],[[5,6,7],[7]],[[0,1,2],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[]],[[2,3,4],[4]],[[5,6,7],[5]],[[0,1,2,3],[]],[[6,7],[7]],[[0,1,2],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[]],[[2,3,4],[4]],[[5,6,7],[7]],[[0,1,2,3],[]],[[5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[]],[[5,6,7],[]],[[1,2,3],[2]],[[4,5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[]],[[5,6,7],[7]],[[1,2,3],[]],[[4,5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[]],[[5,6,7],[7]],[[1,2,3],[2]],[[4,5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[]],[[5,6,7],[7]],[[1,2,3],[2]],[[4,5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[3]],[[5,6,7],[]],[[1,2],[2]],[[4,5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[3]],[[5,6,7],[7]],[[1,2],[]],[[4,5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[3]],[[5,6,7],[7]],[[1,2],[2]],[[4,5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[3]],[[5,6,7],[7]],[[1,2],[2]],[[4,5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[]],[[1,2,3],[]],[[5,6,7],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[]],[[1,2,3],[]],[[5,6,7],[7]],[[0,1,2],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[]],[[1,2,3],[2]],[[5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[]],[[1,2,3],[2]],[[5,6,7],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[]],[[1,2,3],[2]],[[5,6,7],[7]],[[0,1],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[5]],[[1,2,3],[]],[[6,7],[7]],[[0,1,2],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[5]],[[1,2,3],[2]],[[6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[5]],[[1,2,3],[2]],[[6,7],[7]],[[0,1],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[7]],[[1,2,3],[]],[[5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[7]],[[1,2,3],[2]],[[5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0]],[[2,3,4],[4]],[[5,6,7],[7]],[[1,2,3],[2]],[[5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[]],[[5,6,7],[]],[[2,3],[2]],[[4,5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[]],[[5,6,7],[7]],[[2,3],[]],[[4,5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[]],[[5,6,7],[7]],[[2,3],[2]],[[4,5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[]],[[5,6,7],[7]],[[2,3],[2]],[[4,5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[3]],[[5,6,7],[]],[[2],[2]],[[4,5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[3]],[[5,6,7],[7]],[[2],[2]],[[4,5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[3]],[[5,6,7],[7]],[[2],[2]],[[4,5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[]],[[2,3],[]],[[5,6,7],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[]],[[2,3],[]],[[5,6,7],[7]],[[0,1,2],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[]],[[2,3],[2]],[[5,6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[]],[[2,3],[2]],[[5,6,7],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[]],[[2,3],[2]],[[5,6,7],[7]],[[0,1],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[5]],[[2,3],[]],[[6,7],[7]],[[0,1,2],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[5]],[[2,3],[2]],[[6,7],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[5]],[[2,3],[2]],[[6,7],[7]],[[0,1],[]],[[3,4],[]],[[5,6],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[7]],[[2,3],[]],[[5,6],[5]],[[0,1,2],[]],[[3,4],[]],[[6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[7]],[[2,3],[2]],[[5,6],[]],[[0,1],[]],[[3,4],[]],[[5,6,7],[]]],[[[0,1],[0,1]],[[2,3,4],[4]],[[5,6,7],[7]],[[2,3],[2]],[[5,6],[5]],[[0,1],[]],[[3,4],[]],[[6,7],[]]]],"lock":[[506,506,534,534,534,562,562,562],[628,628,628,628,658,658,658,658],[722,722,722,750,750,778,778,778]]}];
const sprites={"base8":[640,360,"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAGBn/mBn/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAYGf+YGf+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAB4ZgBgYGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAHhmAGBgYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAZmYAGYBgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAABmZgAZgGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAP/gAAGHn+AYAYAAAH/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAB/+AAAYef4BgBgAAAf/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/wAAAMAAAABgZgAZgGAAAAADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//AAABgAAAAGBmABmAYAAAAAGAAAAAAAH//+AH///8AP/+AH///8AAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAMAAAAAYGYAYGBgAAAAAMAAAAAAAf//4Af///wA//4Af///wAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAABgAAAABgZgBgYGAAAAAAYAAAAAAB///gB////AD//gB////AAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAMAAAAAGBn/mBgYAAAAAAwAAAAAAP//8AP///4Af/8AP///4AAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAYGf+YGBgAAAAABgAAAAAA///wA////gB//wA////gAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAD4AA+D4AAAD4AA+AAPgAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAPrWr4PrWtQPrWr4Vq+tQAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAB8AAfB8AAAB8AAfAAHwAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAHwAB8HwAAAHwAB8AAfAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAfAAHwfAAAAfAAHwAB8AAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgPgAAAAAAAAAAAAAAHwBgAAAAAB8AAfB8AAAB8AAfAAHwAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGA+AAAAAAAAAAAAAAAfAGAAAAAAPgAD4PgAAAPgAD4AA+AAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAYD4AAAAAAAAAAAAAAB8AYAAAAAA+AAPg+AAAA+AAPgAD4AAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAABgPgAAAAAAAAAAAAAAHwBgAAAAAD4AA+D4AAAD4AA+AAPgAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAGA+AAAAAAAAAAAAAAAfAGAAAAAAPgAD4PgAAAPgAD4AA+AAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAYAAAAAAAAAAAAAAAAAAAYAAAAAB///gB///gB////AAHwAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAABgAAAAAAAAAAAAAAAAAABgAAAAAH///UH//+AH///8AAfAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAGAAAAAAAAAAAAAAAAAAAGAAAAAAf//4Af//4Af///wAB8AAAAP/AAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAAAP/AAAYAAAAAAAAAAAAAAAAAAAYAAAAAB///gB///gB////AAHwAAAA/8AAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAA/8AABgAAAAAAAAAAAAAAAAAABgAAAAAP//8AP//8AP///4AA+AAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAGAAAAAAAAAAAAAAAAAAAGAAAAAA+AAPg+AAAA+AAPgAD4AAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAYAAAAAAAAAAAAAAAAAAAYAAAAAD61q+D61qAD61q+AAPgAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AABgAAAAAAAAAAAAAAAAAABgAAAAAPgAD4PgAAAPgAD4AA+AAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAB8AAfB8AAAB8AAfAAHwAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAHwAB8HwAAAHwAB8AAfAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAfAAHwfAAAAfAAHwAB8AAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAB8AAfB8AAAB8AAfAAHwAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAPgAD4PgAAAPgAD4AA+AAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAA+AAPg+AAAA+AAPgAD4AAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAD4AA+D4AAAD4AA+AAPgAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAP//8AP///4PgAD4AA+AAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAABgAAAAAAAAAAAAAAAAAABgAAAAB///1B////B8AAfAAHwAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAGAAAAAAAAAAAAAAAAAAAGAAAAAH//+AH///8HwAB8AAfAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAYAAAAAAAAAAAAAAAAAAAYAAAAAf//4Af///wfAAHwAB8AAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AABgAAAAAAAAAAAAAAAAAABgAAAAB///gB////B8AAfAAHwAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAYAAAAAAAAAAAAAAAAAAAYAAAAArWtQArWtagqAAKgACoAAAAA//gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/8AABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/wAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AABgAAAAAAAAAAAAAAAAAABgAAAAAD///AD///AAH//AD///AAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAP//8AP//8AAf/8AP//8AAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAA///wA///wAB//wA///wAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAH//+AH//+AAP/+AH//+AAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAf//4Af//4AA//4Af//4AAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAB8AAfB8AAfB8AAfB8AAfAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAH1rV8H1rV8H1rV8H1rV8AAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAA+AAPg+AAPg+AAPg+AAPgAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAD4AA+D4AA+D4AA+D4AA+AAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAPgAD4PgAD4PgAD4PgAD4AAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAGAAAAAAAAAAAAAAAAAAAGAAAAAA+AAPg+AAPg+AAPg+AAPgAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAYAAAAAAAAAAAAAAAAAAAYAAAAAHwAB8HwAB8HwAB8HwAB8AAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAABgAAAAAAAAAAAAAAAAAABgAAAAAfAAHwfAAHwfAAHwfAAHwAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAGAAAAAAAAAAAAAAAAAAAGAAAAAB8AAfB8AAfB8AAfB8AAfAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAYAAAAAAAAAAAAAAAAAAAYAAAAAHwAB8HwAB8HwAB8HwAB8AAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAABgAAAAAAAAAAAAAAAAAABgAAAAA+AAPg///wA+AAPg///wAAAD/wAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAD/wAAGAAAAAAAAAAAAAAAAAAAGAAAAAD4AA+D///qD4AA+D///qAAAP/AAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAAAP/AAAYAAAAAAAAAAAAAAAAAAAYAAAAAPgAD4P//8APgAD4P//8AAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAABgAAAAAAAAAAAAAAAAAABgAAAAA+AAPg///wA+AAPg///wAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAGAAAAAAAAAAAAAAAAAAAGAAAAAHwAB8H//+AHwAB8H//+AAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAYAAAAAAAAAAAAAAAAAAAYAAAAAfAAHwfB8AAfAAHwfAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAB8AAfB9X1AB8AAfB9a1AAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAHwAB8HwfAAHwAB8HwAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAA+AAPg+D4AA+AAPg+AAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAD4AA+D4PgAD4AA+D4AAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAPgAD4PgB8APgAD4PgAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAA+AAPg+FXwA+AAPg+AAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAHwAB8HwA+AHwAB8HwAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAfAAHwfAD4AfAAHwfAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAYAAAAAAAAAAAAAAAAAAAYAAAAB8AAfB8APgB8AAfB8AAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAABgAAAAAAAAAAAAAAAAAABgAAAAH//+AHwAB8AP/+AHwAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAGAAAAAAAAAAAAAAAAAAAGAAAAA///6g+AFfgr//6g+AAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAYAAAAAAAAAAAAAAAAAAAYAAAAD///AD4AA+AH//AD4AAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAABgAAAAAAAAAAAAAAAAAABgAAAAP//8APgAD4Af/8APgAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAGAAAAAAAAAAAAAAAAAAAGAAAAA///wA+AAPgB//wA+AAAAAAAP/4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//AAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/8AABgAAAAAAAAAAAAAAAAAABgAAAAVrWoAVAAFQArWoAVAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAB/////////////////4AAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAP////////////////AAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAB///////////////4AAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAA/8AAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAA/8AABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAD/wAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAD/wAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAGAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgPgAAAAAAAAAAAAAAHwBgAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGA+AAAAAAAAAAAAAAAfAGAAAAAAAAAAP8P8Pw/w/8AAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYD4AAAAAAAAAAAAAAB8AYAAAAAAAAAA/w/w/D/D/wAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgPgAAAAAAAAAAAAAAHwBgAAAAAAAAAMAMAMDMDMAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAGA+AAAAAAAAAAAAAAAfAGAAAAAAAAAAwAwAwMwMwAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAYAAAAAAAAAAAAAAAAAAAYAAAAAAAAADADADAzAzAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAABgAAAAAAAAAAAAAAAAAABgAAAAAAAAAMAMAMDMDMAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAGAAAAAAAAAAAAAAAAAAAGAAAAAD/wAAPwwAwM/w/wAAH/gAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAYAAAAAAAAAAAAAAAAAAAYAAAAAf/AAA/DADAz/D/AAAf/AAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAwAAAAAAAAAAAAAAAAAADAAAAADAAAAADMAMDMwMAAAAAGAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAABgAAAAAAAAAAAAAAAAAAYAAAAAYAAAAAMwAwMzAwAAAAAMAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAADAAAAAAAAAAAAAAAAAADAAAAADAAAAAAzADAzDDAAAAAAYAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAGAAAAAAAAAAAAAAAAAAYAAAAAYAAAAADMAMDMMMAAAAAAwAAD/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/wAAAMAAAAAAAAAAAAAAAAADAAAAABgAAAA/wP8PwwM/8AAAADAAAP/4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//AAAAf/////////////////4AAAAAGAAAAD/A/w/DAz/wAAAAMAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAA//////////////////AAAAAAYAAAAAAAAAAAAAAAAAAAwAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAf////////////////AMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAP/AAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAAAP/AAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAA/8AAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAA/8AAAAD////////////////wAAAAAAYAAAAAAAAAAAAAAAAAAAwAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAP////////////////AAAAAABgAAAAAAAAAAAAAAAAAADAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAABgB/5gZ/5gAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAGAH/mBn/mAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAYAYAYGYAYAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAABgBgBgZgBgAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAGAGAGBmAGAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAA//gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/8AAAAAAAAYAYAYGYAYAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAD/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/wAAAAAAABgB/hgZ/hgAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAGAH+GBn+GAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAYAYAYGYAYAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAABgBgBgZgBgAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAGAGABmGAGAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAYAYAGYYAYAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAB/5/4GB/5/4AAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAH/n/gYH/n/gAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAADAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAAAAAAAAAAAAAAAAAAMAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAwAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAGAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAwAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAAGAAAD/wAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAD/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAH//////////////////wAAAP/AAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAAAP/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/////////////////+AAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAH4YGf+H+AAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAfhgZ/4f4AAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAYHhmAGAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYABgeGYAYAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAGBmZgBgAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAYGZmAGAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//8AYABgYef4H4Af//4AAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///wBgAGBh5/gfgB///gAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAYGBmAABgAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYABgYGYAAGAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAGBgZgAAYAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGAAYGBmAABgAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf+H4YGf+f4AAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAA////////////////8AAAAAAAAAAAB/4fhgZ/5/gAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAD////////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/8AAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAA/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/wAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAD/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/AAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAAAP/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/8AAAAAAYAAAAAGAAAAABgAAAAAYAAAAAGAAAAABgAAAAAYAAAAAA/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//wAAAB//4AAAA//8AAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//AAAAH//gAAAD//wAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAMAAAAYAGAAAAMADAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAwAAABgAYAAAAwAMAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMADAAAAGABgAAADAAwAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAMAAAAYAGAAAAMADAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAwAAABgAYAAAAwAMAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMADAAAAGABgAAADAAwAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAMAAAAYAGAAAAMADAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAwAAABgAYAAAAwAMAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMADAAAAGABgAAADAAwAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAMAAAAYAGAAAAMADAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAwAAABgAYAAAAwAMAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMADAAAAGABgAAADAAwAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//8AAAAf/+AAAAP//AAAAA//gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//wAAAB//4AAAA//8AAAAD/+AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAf/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAv0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC5QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAChQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/QAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//wAAAAP8AAAAD/AAAAA/wAAAAP8AAAAD/AAAAA/wAAAAP8AAAAD//8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/////////////////////////////////////////////////////4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/////////////////////////////////////////////////////gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],"note":[36,36,"AAAAAAAP////AB////+AOAAAAcBwAAAA4GAAAABgYAAAAGBgAAAAYGAAAABgYAA4AGBgAD4AYGAAPgBgYAA/gGBgAD+AYGAAP4BgYAA5gGBgADmAYGAAOABgYAA4AGBgADgAYGAAOABgYA/4AGBgD/gAYGAf+ABgYB/wAGBgH/AAYGAP8ABgYAAAAGBgAAAAYGAAAABgYAAAAGBwAAAA4DgAAAHAH////4AP////AAAAAAAA"],"<0":[30,30,"AAAAAAf//8AP///gHAAAcDgAADhwAAAcYAAADGAAAAxgAOAMYAHgDGAD4AxgB+AMYA/gDGAf4AxgP+AMYH/gDGA/4AxgH+AMYA/gDGAH4AxgA+AMYAHgDGAA4AxgAAAMYAAADHAAABw4AAA4HAAAcA///+AH///A"],"<1":[30,30,"AAAAAAf//8AP///gH///8D////h////8f////H////x//x/8f/4f/H/8H/x/+B/8f/Af/H/gH/x/wB/8f4Af/H/AH/x/4B/8f/Af/H/4H/x//B/8f/4f/H//H/x////8f////H////w////4H///8A///+AH///A"],">0":[30,30,"AAAAAAf//8AP///gHAAAcDgAADhwAAAcYAAADGAAAAxgDgAMYA8ADGAPgAxgD8AMYA/gDGAP8AxgD/gMYA/8DGAP+AxgD/AMYA/gDGAPwAxgD4AMYA8ADGAOAAxgAAAMYAAADHAAABw4AAA4HAAAcA///+AH///A"],">1":[30,30,"AAAAAAf//8AP///gH///8D////h////8f////H////x/8f/8f/D//H/wf/x/8D/8f/Af/H/wD/x/8Af8f/AD/H/wB/x/8A/8f/Af/H/wP/x/8H/8f/D//H/x//x////8f////H////w////4H///8A///+AH///A"],"T0":[30,30,"AAAAAAf//8AP///gHAAAcDgAADhwAAAcYAAADGAAAAxgAAAMYH/4DGB/+Axh//wMYcAcDGHAHAxhwBwMYcD/jGHAfwxhwD4MYcAcDGH/iAxgf4AMYH+ADGAAAAxgAAAMYAAADHAAABw4AAA4HAAAcA///+AH///A"],"T1":[30,30,"AAAAAAf//8AP///gH///8D////h////8f////H////x////8f4AH/H+AB/x+AAP8fj/j/H4/4/x+P+P8fj8AfH4/gPx+P8H8fj/j/H4Ad/x/gH/8f4B//H////x////8f////H////w////4H///8A///+AH///A"],"D0":[30,30,"AAAAAAf//8AP///gHAAAcDgAADhwAAAcYAAADGAAAAxgAAAMYAAADGAAAAxgAAAMYP/+DGB//AxgP/gMYB/wDGAP4AxgB8AMYAOADGABAAxgAAAMYAAADGD//gxg//4MYAAADHAAABw4AAA4HAAAcA///+AH///A"],"D1":[30,30,"AAAAAAf//8AP///gH///8D////h////8f////H////x////8f////H////x////8fwAB/H+AA/x/wAf8f+AP/H/wH/x/+D/8f/x//H/+//x////8f////H8AAfx/AAH8f////H////w////4H///8A///+AH///A"]};
})(globalThis);

