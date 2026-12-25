'use strict';
const $=id=>document.getElementById(id), canvas=$('canvas'), ctx=canvas.getContext('2d',{alpha:false});
const state={clips:[],sources:[],selected:-1,style:'cinema',target:30,quality:720,position:0,playing:false,busy:false,token:0,result:null,resultUrl:null,variation:0};
const presets={
cinema:{photo:2.8,video:3.8,maxPhoto:4.4,maxVideo:6.5,average:3.1,rhythm:[.8,1.3,.75,1.1,.55,1.45,.95],moves:['in','panL','out','panR','still']},
dynamic:{photo:.85,video:1.5,maxPhoto:1.9,maxVideo:3.2,average:1.15,rhythm:[.55,1.35,.65,.65,1.65,.45,.95,1.2],moves:['punch','out','panR','in','still','panL']},
travel:{photo:1.65,video:2.7,maxPhoto:3.4,maxVideo:4.8,average:2.1,rhythm:[.7,1.3,.85,.55,1.6,.9,1.1],moves:['panR','in','panL','out','still']},
editorial:{photo:1.15,video:2.0,maxPhoto:2.7,maxVideo:4.4,average:1.55,rhythm:[.65,1.5,.5,.5,1.3,.8,1.65],moves:['out','panL','punch','panR','in','still']}
};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), total=()=>state.clips.reduce((s,c)=>s+c.duration,0), fmt=n=>`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;
const status=s=>$('status').textContent=s;

let music=null,audioCtx=null,audioNode=null,musicAudition=false,auditionToken=0;
function audioContext(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Analyse audio indisponible sur ce navigateur');return audioCtx||(audioCtx=new AC())}
function stopMusic(){auditionToken++;musicAudition=false;if(audioNode){try{audioNode.stop()}catch(_){}try{audioNode.disconnect()}catch(_){}audioNode=null}if($('musicPlayer'))$('musicPlayer').pause();if($('listenMusic'))$('listenMusic').textContent='Écouter l’extrait'}
function startMusic(pos,length){if(!music||length<=0)return;const ac=audioContext();const source=ac.createBufferSource();source.buffer=music.buffer;source.connect(ac.destination);const offset=music.offset+pos;const duration=Math.min(length,music.buffer.duration-offset);if(duration<=0)return;audioNode=source;source.start(0,offset,duration)}

let wavUrl=null,wavKey=null;
function resetAudio(){const el=$('musicPlayer');el.pause();el.removeAttribute('src');el.load();if(wavUrl)URL.revokeObjectURL(wavUrl);wavUrl=null;wavKey=null}
function ensureAudio(){if(!music)throw Error('Aucune musique');const key=[music.file,music.offset,musicLength()];if(wavKey&&wavKey[0]===key[0]&&wavKey[1]===key[1]&&wavKey[2]===key[2])return $('musicPlayer');
 resetAudio();const b=music.buffer,sr=Math.min(44100,b.sampleRate),channels=Math.min(2,b.numberOfChannels),n=Math.floor(musicLength()*sr),data=new ArrayBuffer(44+n*channels*2),v=new DataView(data);const str=(i,s)=>{for(let k=0;k<s.length;k++)v.setUint8(i+k,s.charCodeAt(k))};str(0,'RIFF');v.setUint32(4,data.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,sr,true);v.setUint32(28,sr*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,data.byteLength-44,true);
 const arrays=Array.from({length:channels},(_,i)=>b.getChannelData(i));for(let i=0;i<n;i++){const j=Math.min(b.length-1,Math.floor((music.offset+i/sr)*b.sampleRate));for(let c=0;c<channels;c++)v.setInt16(44+(i*channels+c)*2,Math.round(clamp(arrays[c][j],-1,1)*32767),true)}
 wavUrl=URL.createObjectURL(new Blob([data],{type:'audio/wav'}));wavKey=key;const el=$('musicPlayer');el.src=wavUrl;el.preload='auto';el.muted=false;el.volume=1;return el}
async function nativePlay(pos){try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(_){}const el=ensureAudio();el.currentTime=pos;await el.play();return el}

// 10 ms energy envelopes, positive spectral-like flux in low and high bands.
function analyseBeats(buffer){
 const sr=buffer.sampleRate,n=Math.min(buffer.length,Math.floor(sr*300)),hop=Math.max(1,Math.round(sr*.01)),dt=hop/sr,frames=Math.floor(n/hop),a=buffer.getChannelData(0),b=buffer.numberOfChannels>1?buffer.getChannelData(1):null;
 if(frames<50)throw Error('Extrait trop court (minimum 0,5 s)');
 const flux=new Float32Array(frames),wave=new Float32Array(frames);let low=0,lastLo=0,lastHi=0,coef=1-Math.exp(-2*Math.PI*180/sr);
 for(let i=0;i<frames;i++){let lo=0,hi=0,peak=0;for(let j=i*hop;j<(i+1)*hop;j++){let v=b?(a[j]+b[j])*.5:a[j];low+=coef*(v-low);lo+=low*low;hi+=(v-low)*(v-low);peak=Math.max(peak,Math.abs(v))}lo=Math.log1p(300*Math.sqrt(lo/hop));hi=Math.log1p(300*Math.sqrt(hi/hop));flux[i]=Math.max(0,lo-lastLo)*.7+Math.max(0,hi-lastHi)*.3;wave[i]=peak;lastLo=lo;lastHi=hi}
 const smooth=new Float32Array(frames);for(let i=1;i<frames-1;i++)smooth[i]=flux[i]*.6+(flux[i-1]+flux[i+1])*.2;
 let mean=smooth.reduce((s,v)=>s+v,0)/frames,variance=smooth.reduce((s,v)=>s+(v-mean)**2,0)/frames;
 const peaks=[];for(let i=2;i<frames-2;i++){if(smooth[i]>=smooth[i-1]&&smooth[i]>smooth[i+1]&&smooth[i]>mean+Math.sqrt(variance)*.35){const last=peaks[peaks.length-1];if(last&&i-last.i<12){if(smooth[i]>last.strength)peaks[peaks.length-1]={i,t:i*dt,strength:smooth[i]}}else peaks.push({i,t:i*dt,strength:smooth[i]})}}
 let best=-Infinity,lag=Math.round(.5/dt),raw=0;const energy=smooth.reduce((s,v)=>s+v*v,0)||1;
 for(let l=Math.round(60/190/dt);l<=Math.round(60/65/dt);l++){let sum=0;for(let i=l;i<frames;i++)sum+=smooth[i]*smooth[i-l];const r=sum/energy,tempo=60/(l*dt),score=r*(1-.12*Math.abs(Math.log2(tempo/120)));if(score>best){best=score;lag=l;raw=r}}
 // Refine autocorrelation lag to sub-frame precision.
 const corr=l=>{let s=0;for(let i=l;i<frames;i++)s+=smooth[i]*smooth[i-l];return s/energy};
 const l0=corr(lag-1),l1=corr(lag),l2=corr(lag+1),den=l0-2*l1+l2,delta=den?Math.max(-.5,Math.min(.5,.5*(l0-l2)/den)):0;
 const period=(lag+delta)*dt;let phase=0,score=-1;
 for(let k=0;k<Math.ceil(period/dt);k++){let s=0;for(const p of peaks){const d=Math.abs(((p.t-k*dt+period/2)%period+period)%period-period/2);if(d<.09)s+=p.strength*(1-d/.09)}if(s>score){score=s;phase=k*dt}}
 const confidence=peaks.length>=4&&raw>.055&&variance>1e-7;
 return {bpm:60/period,phase,peaks,wave,dt,confidence,analysed:frames*dt,energy:energyProfile(wave,dt)};
}

function energyProfile(wave,dt){
 const step=Math.max(1,Math.round(.5/dt)),values=[];
 for(let i=0;i<wave.length;i+=step){let sum=0;const end=Math.min(wave.length,i+step);for(let j=i;j<end;j++)sum+=wave[j]*wave[j];values.push(Math.sqrt(sum/Math.max(1,end-i)))}
 const sorted=values.slice().sort((a,b)=>a-b),lo=sorted[Math.floor(sorted.length*.15)]||0,hi=sorted[Math.floor(sorted.length*.85)]||0;
 return {step:step*dt,values:values.map(v=>hi-lo<.012?.5:Math.max(0,Math.min(1,(v-lo)/(hi-lo))))};
}
function energyAt(m,t){const p=m?.energy;if(!p?.values.length)return .5;return p.values[Math.max(0,Math.min(p.values.length-1,Math.floor(t/p.step)))]}
function energyRise(m,t){return Math.max(0,energyAt(m,t+.4)-energyAt(m,t-.6))}
function rhythmicFactor(m,t){return 1.32-.64*energyAt(m,t)}
function energySections(m,start,len){const out=[];for(let t=0;t<len;t+=.5){const e=energyAt(m,start+t),label=e<.30?'calme':e>.70?'intense':'modérée',prev=out[out.length-1];if(prev?.label===label)prev.end=Math.min(len,t+.5);else out.push({start:t,end:Math.min(len,t+.5),label})}return out}
const layoutNames={full:'Plein écran',duo:'Duo côte à côte',stack:'Duo superposé',triptych:'Triptyque',inset:'Photo incrustée',postcard:'Carte postale'};

// V0.6 — small colour samples, non-destructive correction, bounded render cache.
const colorStats=new WeakMap(),colorCache=new Map();
let routeData=null;
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
function sampleStats(data){let r=0,g=0,b=0,n=0;for(let i=0;i<data.length;i+=4){const y=luma(data[i],data[i+1],data[i+2]);if(y<20||y>238||data[i+3]<128)continue;r+=data[i];g+=data[i+1];b+=data[i+2];n++}if(!n)return null;r/=n;g/=n;b/=n;const y=luma(r,g,b);return {y,r:r-y,g:g-y,b:b-y}}
function assetStats(a){if(!a||a.routeCard||!a.el||a.type==='video'&&a.el.readyState<2)return null;if(colorStats.has(a.el))return colorStats.get(a.el);try{const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(a.el,0,0,32,32);const s=sampleStats(x.getImageData(0,0,32,32).data);if(s)colorStats.set(a.el,s);return s}catch(_){return null}}
function colorDistance(a,b){if(!a||!b)return 45;return .55*Math.abs(a.y-b.y)+Math.hypot(a.r-b.r,a.g-b.g,a.b-b.b)}
function projectPalette(){const stats=state.sources.filter(a=>a.type==='photo'&&!a.routeCard).map(assetStats).filter(Boolean);if(!stats.length)return null;const median=k=>{const a=stats.map(s=>s[k]).sort((a,b)=>a-b);return a[Math.floor(a.length/2)]};return {y:median('y'),r:median('r'),g:median('g'),b:median('b')}}
function correction(s,target,amount){if(!s||!target)return {gain:1,r:0,g:0,b:0};return {gain:1+(clamp(target.y/Math.max(28,s.y),.82,1.22)-1)*amount,r:clamp(target.r-s.r,-27,27)*amount,g:clamp(target.g-s.g,-27,27)*amount,b:clamp(target.b-s.b,-27,27)*amount}}
function correctedPhoto(a,target){if(a.type!=='photo'||a.routeCard||!$('harmony').checked)return a.el;const s=assetStats(a);if(!s||!target)return a.el;const f=correction(s,target,.62),key=[f.gain,f.r,f.g,f.b].map(n=>n.toFixed(2)).join('/'),cached=colorCache.get(a.el);if(cached?.key===key){colorCache.delete(a.el);colorCache.set(a.el,cached);return cached.canvas}
 try{const c=document.createElement('canvas'),scale=Math.min(1,1920/Math.max(a.w,a.h));c.width=Math.max(1,Math.round(a.w*scale));c.height=Math.max(1,Math.round(a.h*scale));const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(a.el,0,0,c.width,c.height);const im=x.getImageData(0,0,c.width,c.height),d=im.data;const r=new Uint8ClampedArray(256),g=new Uint8ClampedArray(256),b=new Uint8ClampedArray(256);for(let i=0;i<256;i++){const weight=Math.min(1,i/32,(255-i)/32);r[i]=i*f.gain+f.r*weight;g[i]=i*f.gain+f.g*weight;b[i]=i*f.gain+f.b*weight}for(let i=0;i<d.length;i+=4){d[i]=r[d[i]];d[i+1]=g[d[i+1]];d[i+2]=b[d[i+2]]}x.putImageData(im,0,0);colorCache.set(a.el,{key,canvas:c});while(colorCache.size>6)colorCache.delete(colorCache.keys().next().value);return c}catch(_){return a.el}}
let paletteMemo=null,paletteCount=-1,paletteSignature='';
function palette(){const key=state.sources.filter(a=>a.type==='photo'&&!a.routeCard).map(a=>a.assetId).join('|');if(paletteSignature!==key||paletteCount<0){paletteMemo=projectPalette();paletteSignature=key;paletteCount=state.sources.length}return paletteMemo}
function resetPalette(){paletteCount=-1;colorCache.clear()}
// GPX: keep independent track segments, cumulative distance, and a compact drawing geometry.
function haversine(a,b){const rad=Math.PI/180,dy=(b.lat-a.lat)*rad,dx=(b.lon-a.lon)*rad,q=Math.sin(dy/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dx/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,q))))}
function prepareRoute(segments,name){let dist=0,all=[],lastElev=null,up=0,hasElev=false;const clean=[];
 for(const raw of segments){let line=[],prev=null;lastElev=null;for(const p of raw){if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)continue;if(prev)dist+=haversine(prev,p);if(Number.isFinite(p.ele)){hasElev=true;if(lastElev!==null&&p.ele>lastElev)up+=p.ele-lastElev;lastElev=p.ele}line.push({...p,d:dist});prev=p}if(line.length>1){clean.push(line);all.push(...line)}}
 if(all.length<2||dist<=0)throw Error('Aucun parcours exploitable dans ce GPX');
 const ref=all[0].lon,meanLat=all.reduce((s,p)=>s+p.lat,0)/all.length,k=Math.max(.001,Math.cos(meanLat*Math.PI/180));
 const projected=clean.map(line=>{const step=Math.max(1,Math.ceil(all.length/2500));return line.filter((_,i)=>i===0||i===line.length-1||i%step===0).map(p=>({x:(((p.lon-ref+540)%360)-180)*k,y:-p.lat,d:p.d}))});
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const line of projected)for(const p of line){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y)}
 return {name:String(name||'Parcours').slice(0,80),distance:dist,ascent:hasElev?Math.round(up):null,lines:projected,bounds:{minX,minY,maxX,maxY}};
}
function parseGPX(xml,filename){const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.getElementsByTagName('parsererror').length||doc.documentElement?.localName!=='gpx')throw Error('Fichier GPX invalide');const nodes=(el,tag)=>Array.from(el.getElementsByTagNameNS('*',tag));const get=(el,tag)=>nodes(el,tag)[0]?.textContent?.trim();const pts=(els)=>els.map(p=>({lat:p.hasAttribute('lat')?Number(p.getAttribute('lat')):NaN,lon:p.hasAttribute('lon')?Number(p.getAttribute('lon')):NaN,ele:get(p,'ele')?Number(get(p,'ele')):null}));let segments=nodes(doc,'trkseg').map(s=>pts(nodes(s,'trkpt')));if(!segments.some(s=>s.length>1))segments=nodes(doc,'rte').map(s=>pts(nodes(s,'rtept')));const name=get(nodes(doc,'trk')[0]||nodes(doc,'rte')[0]||doc,'name')||filename.replace(/\.gpx$/i,'');return prepareRoute(segments,name)}
function tracePath(x,r,rect,fraction){const {minX,minY,maxX,maxY}=r.bounds,{x:left,y:top,w,h}=rect,pad=Math.min(w,h)*.08,s=Math.min((w-2*pad)/Math.max(1e-8,maxX-minX),(h-2*pad)/Math.max(1e-8,maxY-minY)),ox=left+(w-(maxX-minX)*s)/2,oy=top+(h-(maxY-minY)*s)/2;
 const xy=p=>[ox+(p.x-minX)*s,oy+(p.y-minY)*s];const cutoff=r.distance*clamp(fraction,0,1);let cursor=null;const start=xy(r.lines[0][0]),lastLine=r.lines[r.lines.length-1],finish=xy(lastLine[lastLine.length-1]);x.beginPath();for(const line of r.lines){let prev=null;for(const p of line){if(p.d<=cutoff){const [px,py]=xy(p);if(!prev)x.moveTo(px,py);else x.lineTo(px,py);cursor=[px,py];prev=p}else{if(prev&&p.d>prev.d){const q=(cutoff-prev.d)/(p.d-prev.d),a=xy(prev),b=xy(p);cursor=[a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q];x.lineTo(...cursor)}break}}}return {start,finish,cursor:cursor||start}}
function drawRouteCard(x,r,rect,fraction,compact=false){const {x:left,y:top,w,h}=rect;x.save();x.beginPath();x.rect(left,top,w,h);x.clip();x.fillStyle='#19251f';x.fillRect(left,top,w,h);const gap=w*.085;x.strokeStyle='#ffffff0a';x.lineWidth=Math.max(1,w*.001);x.beginPath();for(let i=left;i<left+w;i+=gap){x.moveTo(i,top);x.lineTo(i,top+h)}for(let i=top;i<top+h;i+=gap){x.moveTo(left,i);x.lineTo(left+w,i)}x.stroke();
 const labelSize=w*(compact?.075:.065),infoSize=w*(compact?.09:.09);x.fillStyle='#b9ccae';x.font='600 '+labelSize+'px system-ui,sans-serif';x.textAlign='left';x.textBaseline='middle';x.fillText('LE PARCOURS',left+w*.09,top+h*.10,w*.82);
 const map={x:left+w*.06,y:top+h*.19,w:w*.88,h:h*.60};x.lineJoin='round';x.lineCap='round';x.strokeStyle='#536759';x.lineWidth=w*.013;tracePath(x,r,map,1);x.stroke();x.strokeStyle='#d5e7ad';x.lineWidth=w*.019;const dots=tracePath(x,r,map,fraction);x.stroke();
 const dot=(p,c,size)=>{x.beginPath();x.arc(p[0],p[1],size,0,Math.PI*2);x.fillStyle=c;x.fill()};dot(dots.start,'#f1eee5',w*.018);dot(dots.finish,'#a5b3a5',w*.018);dot(dots.cursor,'#d5e7ad',w*.024);
 x.fillStyle='#f1eee5';x.font='600 '+infoSize+'px system-ui,sans-serif';x.fillText(kmLabel(r)+' km'+(shownUp(r)!==null?'  ·  '+shownUp(r)+' m D+':''),left+w*.09,top+h*.87,w*.82);if(!compact){x.font='400 '+w*.035+'px system-ui,sans-serif';x.fillStyle='#aab9ad';x.fillText(r.name,left+w*.09,top+h*.94,w*.82)}x.restore()}
function paintRoute(c,t){if(!routeData||!c)return false;const mode=c.routeMode||(c.routeCard?'full':'none');if(mode!=='full')return false;drawRouteCard(ctx,routeData,{x:0,y:0,w:canvas.width,h:canvas.height},clamp(t/Math.max(.001,c.duration)*1.13,0,1));return true}
// GPX overlay settings are per shot, backwards compatible with V0.6 cards.
const routeColors={white:'#f8f6ef',lime:'#d5e7ad',orange:'#f2ad78',ink:'#26352e'};
function routeSettings(c){const o=c?.routeOptions||{},mode=c?.routeMode||'none';return {px:o.px,py:o.py,position:['free','top','middle','bottom','topRight','topLeft','bottomLeft','bottomRight'].includes(o.position)?o.position:mode==='inset'?'topRight':'middle',size:clamp(Number.isFinite(o.size)?o.size:mode==='inset'?45:72,25,90),opacity:clamp(Number.isFinite(o.opacity)?o.opacity:90,20,100),color:routeColors[o.color]?o.color:'white',distance:o.distance!==false,ascent:o.ascent!==false,markers:o.markers!==false,animation:['both','point','draw','static'].includes(o.animation)?o.animation:'both'};}
function routeRect(w,h,o,mode){const width=w*o.size/100,height=Math.min(h*(mode==='inset'?.43:.52),width*(mode==='inset'?1.16:1.04)),pad=w*.065;if(o.position==='free')return {x:(w-width)*o.px,y:(h-height)*o.py,w:width,h:height};const x=o.position.endsWith('Right')?w-pad-width:o.position.endsWith('Left')?pad:(w-width)/2;const top=o.position.startsWith('top')?h*.12:o.position.startsWith('bottom')?h*.77-height:(h-height)/2;return {x:Math.max(pad,x),y:Math.max(h*.07,top),w:width,h:height};}
function drawRouteLayer(x,r,rect,fraction,o,mode){
 const {x:left,y:top,w,h}=rect,color=routeColors[o.color]||routeColors.white;const label=o.distance||o.ascent&&shownUp(r)!==null;
 const dark=o.color==='ink',contrast=dark?'#f8f6ef':'#132019',stroke=Math.max(2,w*.013);
 const map={x:left+w*.045,y:top+h*.035,w:w*.91,h:h*(label?.74:.93)};
 x.save();x.globalAlpha=o.opacity/100;
 if(mode==='inset'){x.fillStyle='rgba(20,30,25,.60)';x.fillRect(left,top,w,h)}
 x.lineCap='round';x.lineJoin='round';
 // A contrast outline keeps the route legible on both bright and dark images.
 const outline=(f)=>{tracePath(x,r,map,f);x.strokeStyle=contrast;x.lineWidth=stroke*2.15;x.stroke()};
 const drawLine=(f,alpha)=>{x.save();x.globalAlpha*=alpha;outline(f);const pts=tracePath(x,r,map,f);x.strokeStyle=color;x.lineWidth=stroke;x.stroke();x.restore();return pts};
 const animated=o.animation!=='static',draws=o.animation==='both'||o.animation==='draw';
 let dots=drawLine(1,draws?.28:1);
 if(draws)dots=drawLine(fraction,1);
 else if(animated)dots=tracePath(x,r,map,fraction);
 const dot=(p,radius,fill)=>{x.beginPath();x.arc(p[0],p[1],radius,0,Math.PI*2);x.fillStyle=fill;x.fill();x.lineWidth=Math.max(1,stroke*.50);x.strokeStyle=contrast;x.stroke()};
 if(o.markers){dot(dots.start,stroke*.85,color);dot(dots.finish,stroke*.85,color)}
 if(o.animation==='both'||o.animation==='point')dot(dots.cursor,stroke*1.35,color);
 if(label){const parts=[];if(o.distance)parts.push(kmLabel(r)+' km');if(o.ascent&&shownUp(r)!==null)parts.push(shownUp(r)+' m D+');
 x.font='600 '+Math.max(w*.078,11)+'px system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';x.shadowColor=contrast;x.shadowBlur=stroke*2;x.shadowOffsetY=stroke*.4;x.fillStyle=color;x.fillText(parts.join('  ·  '),left+w/2,top+h*.88,w*.92)}
 x.restore();
}
// Only labels change. The original cumulative distances drive the animation.
const shownUp=r=>r.manualUp??r.ascent;
const kmLabel=r=>(r.manualKm??(r.distance/1000).toFixed(1)).replace('.',',');
const metrics=[['routeKm','manualKm'],['routeUp','manualUp']];
function syncMetrics(){
 const r=routeData;
 $('routeMetrics').hidden=!r;
 if(!r)return;
 for(const [id,key] of metrics){
  const el=$(id);
  el.disabled=state.busy;
  el.placeholder=id==='routeKm'?(r.distance/1000).toFixed(1).replace('.',','):String(r.ascent??'Non fourni');
  if(document.activeElement!==el){
   el.value=String(r[key]??'').replace('.',',');
   el.removeAttribute('aria-invalid');
  }
 }
 $('routeReset').disabled=state.busy;
 $('metricHint').textContent='Ces valeurs s’appliquent à tous les plans. Vide un champ pour retrouver la valeur GPX.';
}
for(const [id,key] of metrics){
 const el=$(id),km=id==='routeKm';
 el.oninput=()=>{
  if(!routeData||state.busy)return;
  const v=el.value.trim().replace(',','.');
  if(v&&!(km?/^\d+(?:\.\d{0,3})?$/:/^\d+$/).test(v)){
   el.setAttribute('aria-invalid','true');
   $('metricHint').textContent=km?'Distance invalide. Exemple : 21,35 km (saisir 21,35).':'Saisis un nombre entier de mètres positif ou nul.';
   return;
  }
  pause();
  if(v)routeData[key]=km?v.replace(/\.$/,''):+v;
  else delete routeData[key];
  el.removeAttribute('aria-invalid');
  syncMetrics();markSave();preview(state.position);
 };
 el.onblur=()=>syncMetrics();
}
$('routeReset').onclick=()=>{
 if(!routeData||state.busy)return;
 pause();delete routeData.manualKm;delete routeData.manualUp;
 syncMetrics();markSave();preview(state.position);
};

const handle=$('routeHandle');
let drag=null;
function freeCoords(c){
 const o=routeSettings(c),r=routeRect(540,960,o,c.routeMode);
 return {px:clamp(r.x/(540-r.w),0,1),py:clamp(r.y/(960-r.h),0,1)};
}
function syncHandle(c){
 handle.hidden=state.busy||state.playing||!routeData||!['overlay','inset'].includes(c?.routeMode);
 if(handle.hidden)return;
 const r=routeRect(540,960,routeSettings(c),c.routeMode);
 Object.assign(handle.style,{left:r.x/5.4+'%',top:r.y/9.6+'%',width:r.w/5.4+'%',height:r.h/9.6+'%'});
}
handle.onpointerdown=e=>{
 const l=locate(state.position);
 if(!l||state.busy||state.playing||!e.isPrimary||e.button!==0||handle.hidden)return;
 const b=canvas.getBoundingClientRect(),r=handle.getBoundingClientRect();
 drag={...l,id:e.pointerId,x:e.clientX,y:e.clientY,w:b.width-r.width,h:b.height-r.height,...freeCoords(l.c)};
 handle.setPointerCapture(e.pointerId);
 if(state.selected!==l.i){state.selected=l.i;render()}
};
handle.onpointermove=e=>{
 const d=drag;
 if(!d||d.id!==e.pointerId||state.busy||state.playing||locate(state.position)?.c!==d.c)return;
 const px=clamp(d.px+(e.clientX-d.x)/d.w,0,1),py=clamp(d.py+(e.clientY-d.y)/d.h,0,1);
 d.c.routeOptions={...routeSettings(d.c),position:'free',px,py};
 draw(d.c,d.local,d.i);syncAxes(d.c);markSave();
};
handle.onlostpointercapture=()=>{drag=null};
function syncAxes(c){
 if(!$('routePosition'))return;
 $('routePosition').value=routeSettings(c).position;
 for(const [key,v] of Object.entries(freeCoords(c))){
  const el=$(key);
  el.value=Math.round(v*100);
  el.nextElementSibling.textContent=el.value+' %';
 }
}
function routeOverlay(c,t){if(!routeData||!['inset','overlay'].includes(c?.routeMode))return;const o=routeSettings(c),rect=routeRect(canvas.width,canvas.height,o,c.routeMode);drawRouteLayer(ctx,routeData,rect,clamp(t/Math.max(.001,c.duration)*1.13,0,1),o,c.routeMode)}
function routePreview(c){const i=state.clips.indexOf(c);if(i<0)return;const pos=startOf(i)+c.duration*.42;preview(pos)}
function setRouteMode(c,mode){pause();const old=c.routeMode||'none';if(old!==mode&&['inset','overlay'].includes(mode)){if(!c.routeOptions||['none','full'].includes(old))c.routeOptions=routeSettings({...c,routeMode:mode,routeOptions:undefined});else c.routeOptions=routeSettings(c)}c.routeMode=mode;markSave();render();routePreview(c)}
function routeEditor(c,field){
 const routeSel=document.createElement('select');routeSel.innerHTML='<option value="none">Aucun</option><option value="inset">Encart semi-transparent</option><option value="overlay">Superposition sans fond</option><option value="full">Carte plein écran</option>';routeSel.value=c.routeMode||'none';routeSel.disabled=state.busy;routeSel.onchange=()=>setRouteMode(c,routeSel.value);field('Tracé GPX',routeSel);
 if(!['inset','overlay'].includes(c.routeMode))return;
 const o=routeSettings(c);
 function change(k,v){
  pause();
  const free=k==='px'||k==='py'||v==='free';
  c.routeOptions={...routeSettings(c),...(free?{...freeCoords(c),position:'free'}:{}),[k]:v};
  syncAxes(c);markSave();routePreview(c)
 }
 function select(label,key,options){const el=document.createElement('select');for(const [v,t] of options){const opt=document.createElement('option');opt.value=v;opt.textContent=t;el.append(opt)}if(key==="position")el.id="routePosition";el.value=o[key];el.disabled=state.busy;el.onchange=()=>change(key,el.value);field(label,el)}
 function range(label,key,min,max){const wrap=document.createElement('div'),el=document.createElement('input'),out=document.createElement('output');wrap.className='routeRange';el.type='range';el.min=min;el.max=max;el.step=5;el.value=o[key];el.disabled=state.busy;out.textContent=o[key]+' %';el.oninput=()=>{out.textContent=el.value+' %';change(key,+el.value)};wrap.append(el,out);field(label,wrap)}
 function check(label,key){const el=document.createElement('input');el.type='checkbox';el.checked=o[key];el.disabled=state.busy;el.onchange=()=>change(key,el.checked);field(label,el)}
 select('Position du tracé','position',[['free','Libre · glisser dans l’aperçu'],['top','Haut centré'],['middle','Centre'],['bottom','Bas centré'],['topLeft','Haut gauche'],['topRight','Haut droite'],['bottomLeft','Bas gauche'],['bottomRight','Bas droite']]);
 for(const key of ['px','py']){
  const box=document.createElement('div'),el=document.createElement('input'),out=document.createElement('output');
  box.className='routeRange';el.id=key;el.type='range';el.disabled=state.busy;
  el.oninput=()=>change(key,+el.value/100);
  box.append(el,out);field(key==='px'?'Horizontal':'Vertical',box);
 }
 syncAxes(c);
 range('Taille','size',25,90);range('Opacité','opacity',20,100);
 select('Couleur du tracé','color',[['white','Blanc cassé'],['lime','Vert clair'],['orange','Cuivre'],['ink','Encre sombre']]);
 select('Animation','animation',[['both','Tracé + point mobile'],['point','Point mobile'],['draw','Tracé progressif'],['static','Fixe']]);
 check('Distance','distance');check('Dénivelé D+','ascent');check('Départ / arrivée','markers');
}

function renderRoute(){syncMetrics();const r=routeData;$('routeInfo').textContent=r?r.name+' · '+(r.distance/1000).toFixed(1)+' km'+(r.ascent===null?'':' · D+ estimé '+r.ascent+' m'):'Aucun GPX importé. Le tracé reste sur cet appareil.';$('routeInsert').disabled=state.busy||!r||state.sources.length>=40;$('routeRemove').disabled=state.busy||!r;const c=state.clips[state.selected];$('routeApply').disabled=state.busy||!r||!c||c.routeCard}
async function importRoute(file){if(!file||state.busy)return;pause();try{if(file.size>15*1024*1024)throw Error('GPX trop volumineux (15 Mo maximum)');routeData=parseGPX(await file.text(),file.name);render();preview(state.position);status('GPX importé. Ajoute une séquence parcours ou superpose le tracé au plan sélectionné.')}catch(e){status('GPX : '+e.message)}}
async function insertRoute(){if(!routeData||state.busy||state.sources.length>=40)return;pause();setBusy(true);try{const c=document.createElement('canvas');c.width=540;c.height=960;drawRouteCard(c.getContext('2d'),routeData,{x:0,y:0,w:540,h:960},1);const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));if(!blob)throw Error('Impossible de créer le plan parcours');const a=await loadClip(new File([blob],'Parcours GPX.png',{type:'image/png'}));a.assetId=newId();a.routeCard=true;a.routeMode='full';a.duration=3;a.max=60;state.sources.push(a);const pos=state.selected<0?0:state.selected+1;state.clips.splice(pos,0,{...a});state.selected=pos;if(music)music.synced=false;status('Plan parcours ajouté (3 s). Ajuste sa durée ou recompose pour recaler le montage.')}catch(e){status('GPX : '+e.message)}finally{setBusy(false);preview(startOf(Math.max(0,state.selected)))}}
function removeRoute(){if(!routeData||!confirm('Retirer le GPX et ses plans parcours de ce projet ?'))return;pause();routeData=null;const ids=new Set(state.sources.filter(a=>a.routeCard).map(a=>a.assetId));state.clips=state.clips.filter(c=>!ids.has(c.assetId));state.sources=state.sources.filter(c=>!ids.has(c.assetId));state.clips.forEach(c=>{c.routeMode='none';delete c.routeOptions});state.selected=state.clips.length?Math.min(Math.max(0,state.selected),state.clips.length-1):-1;if(music)music.synced=false;render();preview(0)}
// Per-shot typography, shared style and safe area.
function textLayer(title,sub,position,kind,alpha=1){if(!title&&!sub)return;const w=canvas.width,h=canvas.height,x=w*.085,y=h*(position==='top'?.23:position==='middle'?.48:.73);ctx.save();ctx.globalAlpha=clamp(alpha,0,1);ctx.textAlign=kind==='minimal'?'center':'left';ctx.textBaseline='middle';const xx=kind==='minimal'?w/2:x,limit=w*.83;let sz=w*(kind==='minimal'?.085:.105);const font=kind==='serif'?'Georgia,serif':'system-ui,sans-serif';ctx.font=(kind==='serif'?'500 ':'650 ')+sz+'px '+font;while(ctx.measureText(title).width>limit&&sz>w*.038){sz-=w*.004;ctx.font='600 '+sz+'px '+font}
 if(kind==='label'){const tw=Math.min(limit,Math.max(ctx.measureText(title).width,w*.35));ctx.fillStyle='#17211ee8';ctx.fillRect(x-w*.025,y-sz*.65,tw+w*.05,sz*1.35+(sub?w*.065:0))}else{ctx.shadowColor='#000b';ctx.shadowBlur=w*.025;ctx.shadowOffsetY=w*.004}
 ctx.fillStyle='#f8f6ef';if(title)ctx.fillText(title,xx,y,limit);if(sub){ctx.font='500 '+w*.033+'px system-ui,sans-serif';ctx.fillText(sub.toUpperCase(),xx,y+(title?sz*.79:0),limit)}ctx.restore()}
function drawShotText(c,t){if(!c?.shotTitle&&!c?.shotSubtitle)return;const a=Math.min(1,t/.18,(c.duration-t)/.18);textLayer(c.shotTitle||'',c.shotSubtitle||'',c.titlePosition||'bottom',$('titleStyle').value,clamp(a,0,1))}

// Every photo is allocated once, as a primary shot OR as a secondary panel.
function isRealPhoto(c){return c?.type==='photo'&&!c.routeCard}
function uniqueSources(sources){return [...new Map(sources.map(c=>[c.assetId||c.el,c])).values()]}
function usedPhotoIds(clips,except=null){const ids=new Set();for(const c of clips){if(c===except)continue;if(isRealPhoto(c))ids.add(c.assetId);for(const id of c.extraIds||[])ids.add(id)}return ids}
function duplicatePhotos(clips){const seen=new Set(),dupes=new Set();for(const c of clips){for(const id of [...(isRealPhoto(c)?[c.assetId]:[]),...(c.extraIds||[])]){if(seen.has(id))dupes.add(id);seen.add(id)}}return dupes}
function cleanShot(c){return {...c,start:0,duration:Math.min(c.max,3),part:1,parts:1,move:'auto',transition:'auto',layout:'full',extraIds:[]}}
function buildUniquePlans(sources,target,template,style,variant,goal,annotations=new Map()){
 const pool=uniqueSources(sources),n=pool.length;if(!n)return [];
 const protectedIds=new Set(pool.filter(c=>c.routeCard||annotations.get(c.assetId+':1')?.shotTitle||annotations.get(c.assetId+':1')?.shotSubtitle||['inset','overlay'].includes(annotations.get(c.assetId+':1')?.routeMode)||annotations.get(c.assetId+':1')?.routeMode==='full').map(c=>c.assetId));
 const maxPlans=Math.max(1,Math.min(n,Math.floor(target/.45)||1));
 // The rhythmic target determines primary count, not the number of photo occurrences.
 // Prefer additional unique photos to new cuts; they can be used in a composition.
 let count=Math.min(maxPlans,Math.max(1,goal,protectedIds.size));
 if(template==='classic')count=Math.min(maxPlans,Math.max(count,Math.min(n,Math.round(target/.85))));
 // Keep first/last when possible, and keep annotated/route shots.
 const picked=new Set();for(let i=0;i<n;i++)if(protectedIds.has(pool[i].assetId))picked.add(i);
 for(let i=0;i<count&&picked.size<count;i++)picked.add(count===1?0:Math.round(i*(n-1)/(count-1)));
 for(let i=0;i<n&&picked.size<count;i++)picked.add(i);
 // If there are too many protected shots, preserve them rather than silently dropping annotations.
 const plans=[...picked].sort((a,b)=>a-b).map(i=>cleanShot(pool[i]));
 return assignLayouts(plans,pool,template,style,variant,null,protectedIds);
}
function assignLayouts(clips,sources,template,style,variant,m,protectedIds=new Set()){
 const photos=sources.filter(isRealPhoto),used=new Set(clips.map(c=>c.assetId));let last=-3,t=0;
 for(const c of clips){c.layout='full';c.extraIds=[]}
 if(template==='classic')return clips;
 for(let i=0;i<clips.length;i++){const c=clips[i];const e=energyAt(m,(m?.offset||0)+t+c.duration/2),rise=energyRise(m,(m?.offset||0)+t);t+=c.duration;
  if(c.routeCard||i===0||i===clips.length-1||i-last<2)continue;
  const interval=template==='collage'?2:style==='editorial'?2:4;
  if((i+variant)%interval!==1&&!(m&&rise>.45))continue;
  const mode=template==='collage'?(i%3===0?'triptych':'postcard'):c.type==='video'?'inset':e>.7?'duo':style==='editorial'?'postcard':'stack';
  const need=mode==='triptych'?2:1,ref=assetStats(c),ids=[];
  // Unallocated originals first; if all photos are already planned, group an adjacent photo
  // with this shot instead of showing it twice. Avoid absorbing annotated shots.
  const available=photos.filter(p=>!used.has(p.assetId)).sort((a,b)=>colorDistance(ref,assetStats(a))-colorDistance(ref,assetStats(b)));
  for(const p of available.slice(0,need)){ids.push(p.assetId);used.add(p.assetId)}
  while(ids.length<need&&c.type==='photo'&&i+1<clips.length-1){const next=clips[i+1];if(!isRealPhoto(next)||protectedIds.has(next.assetId))break;ids.push(next.assetId);clips.splice(i+1,1)}
  if(!ids.length)continue;
  c.layout=mode==='triptych'&&ids.length<2?'postcard':mode;c.extraIds=ids;last=i;
 }return clips;
}
function availablePhotos(c){const used=usedPhotoIds(state.clips,c);return state.sources.filter(p=>isRealPhoto(p)&&p.assetId!==c.assetId&&!used.has(p.assetId))}
function setShotLayout(c,layout){const n=layout==='triptych'?2:layout==='full'?0:1,list=availablePhotos(c);if(list.length<n){status('Pas assez de photos libres. Retire une photo d’un autre plan ou ajoute de nouveaux médias. Aucune photo ne sera répétée.');return false}c.layout=layout;c.extraIds=(c.extraIds||[]).filter(id=>list.some(p=>p.assetId===id)).slice(0,n);for(const p of list){if(c.extraIds.length>=n)break;if(!c.extraIds.includes(p.assetId))c.extraIds.push(p.assetId)}return true}

function renderPanel(asset,x,y,w,h,t,d,animate=false){if(!asset||asset.type==='video'&&asset.el.readyState<2)return;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();const z=animate&&$('motion').checked?1+.045*smooth(clamp(t/Math.max(.001,d),0,1)):1;const s=Math.max(w/asset.w,h/asset.h)*z,dw=asset.w*s,dh=asset.h*s;ctx.drawImage(correctedPhoto(asset,palette()),x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore()}
function paintLayout(c,t,i,extraZoom,shift){const type=c?.layout==='film'?'postcard':c?.layout||'full',others=(c?.extraIds||[]).map(id=>state.sources.find(p=>p.assetId===id)).filter(p=>p?.type==='photo'&&!p.routeCard&&p.assetId!==c.assetId);if(type==='full'||!others.length)return false;
 const w=canvas.width,h=canvas.height,g=w*.009;ctx.save();ctx.translate(shift,0);ctx.fillStyle='#111410';ctx.fillRect(0,0,w,h);
 if(type==='duo'){renderPanel(c,0,0,(w-g)/2,h,t,c.duration,true);renderPanel(others[0],(w+g)/2,0,(w-g)/2,h,t,c.duration,true)}
 else if(type==='triptych'&&others.length>1){const hh=(h-2*g)/3;[c,...others.slice(0,2)].forEach((a,j)=>renderPanel(a,0,j*(hh+g),w,hh,t,c.duration,true))}
 else if(type==='postcard'){ctx.fillStyle='#e7e2d5';ctx.fillRect(0,0,w,h);const m=w*.07;renderPanel(c,m,h*.10,w-m*2,h*.50,t,c.duration,true);ctx.fillStyle='#17231c';ctx.fillRect(w*.35,h*.55,w*.56,h*.31);renderPanel(others[0],w*.37,h*.56,w*.52,h*.29,t,c.duration,true);ctx.fillStyle='#76776d';ctx.font='500 '+w*.033+'px Georgia,serif';ctx.fillText('CARNET  /  '+String(i+1).padStart(2,'0'),m,h*.92)}
 else if(type==='inset'){renderPanel(c,0,0,w,h,t,c.duration,false);const iw=w*.38,ih=h*.32,x=w-iw-w*.065,y=h*.10;ctx.fillStyle='#f0eee7';ctx.fillRect(x-g,y-g,iw+2*g,ih+2*g);renderPanel(others[0],x,y,iw,ih,t,c.duration,true)}
 else{const hh=(h-g)/2;renderPanel(c,0,0,w,hh,t,c.duration,true);renderPanel(others[0],0,hh+g,w,hh,t,c.duration,true)}
 ctx.restore();return true;
}

function beatGrid(m,start,length){
 const period=60/m.bpm,out=[];const first=Math.ceil((start-m.phase)/period-1e-6);
 for(let k=first;k*period+m.phase<=start+length+.001;k++){const t=k*period+m.phase;if(t<start+.10)continue;let nearest=null;
 if(!m.manual){for(const p of m.peaks){if(p.t<t-.075)continue;if(p.t>t+.075)break;if(!nearest||Math.abs(p.t-t)<Math.abs(nearest.t-t))nearest=p}}
 const at=(nearest?nearest.t:t)-start;if(at>.12&&at<length-.12&&(!out.length||at-out[out.length-1].t>.18))out.push({t:at,strength:nearest?.strength||0,k});
 }return out;
}
// Align the existing shot durations with detected beats using dynamic programming.
// Every internal cut must lie on a beat; choose stronger accents and retain media order.
function alignCuts(clips,m,target,intensity){
 if(!clips.length||!m?.bpm)return null;
 const length=Math.min(target,m.buffer.duration-m.offset,m.analysed-m.offset);if(length<.35)return null;
 const grid=beatGrid(m,m.offset,length),points=[{t:0,strength:0,k:-1},...grid,{t:length,strength:0,k:99999}];
 const n=clips.length,L=points.length,period=60/m.bpm,base=intensity==='fast'?2:intensity==='soft'?8:4;
 const peakMax=Math.max(.001,...grid.map(p=>p.strength));
 const maxes=clips.map(c=>c.type==='video'?Math.min(c.max-c.start,length):Math.min(c.max||60,length));
 const costs=Array.from({length:n+1},()=>new Float64Array(L).fill(Infinity)),prev=Array.from({length:n+1},()=>new Int16Array(L).fill(-1));costs[0][0]=0;
 for(let i=1;i<=n;i++){const c=clips[i-1],wanted=Math.min(maxes[i-1],Math.max(.3,Math.max(period*base,length/n)*(c.type==='video'?1.15:c.extraIds?.length?1.15:.95)*([.9,1.15,1,.85,1.25][(i-1)%5])));
 for(let j=1;j<L;j++){if(i<n&&j===L-1)continue;for(let k=j-1;k>=0;k--){const d=points[j].t-points[k].t;if(d>maxes[i-1]+.0001)break;if(d<Math.min(intensity==='fast'?.65:1.15,maxes[i-1])||!Number.isFinite(costs[i-1][k]))continue;
 const center=m.offset+(points[j].t+points[k].t)/2,localWanted=Math.min(maxes[i-1],wanted*rhythmicFactor(m,center));const err=Math.pow((d-localWanted)/Math.max(.35,localWanted),2),accent=j===L-1?0:points[j].strength/peakMax,metric=costs[i-1][k]+err-.42*accent-(j===L-1?0:.35*energyRise(m,m.offset+points[j].t))+(j!==L-1&&points[j].k%2!==0?.25:0)+(i===n?(length-points[j].t)*2.5:0);
 if(metric<costs[i][j]){costs[i][j]=metric;prev[i][j]=k}
 }}}
 let j=Number.isFinite(costs[n][L-1])?L-1:-1,best=Infinity;if(j<0)for(let q=1;q<L;q++)if(costs[n][q]<best){best=costs[n][q];j=q}if(j<0)return null;
 const durations=[];for(let i=n;i>=1;i--){const k=prev[i][j];if(k<0)return null;durations.unshift(points[j].t-points[k].t);j=k}
 return durations;
}
function musicCompose(clips=state.clips,annotations=new Map()){if(!music||!clips.length)return false;
 const limit=Math.min(state.target,music.buffer.duration-music.offset,music.analysed-music.offset),intensity=$('beatDensity').value,period=60/music.bpm;
 const sources=state.sources.length?state.sources:uniqueSources(clips),goal=Math.max(1,Math.min(40,Math.round(limit/(period*(intensity==='fast'?2:intensity==='soft'?8:4)))));
 const plans=buildUniquePlans(sources,limit,$('visualTemplate').value,state.style,state.variation,goal,annotations);
 if(!plans.length)return false;
 const fitted=alignCuts(plans,music,limit,intensity);
 if(!fitted||fitted.reduce((a,b)=>a+b,0)<Math.min(limit,plans.reduce((a,c)=>a+c.max,0))-.5)return false;
 plans.forEach((c,i)=>{c.duration=fitted[i];if(c.type==='video')c.start=Math.max(0,c.max-c.duration)*[.1,.35,.55,.2][(i+state.variation)%4]});
 clips.splice(0,clips.length,...plans);return true;
}
function composeProject(){
 const annotations=new Map();for(const c of state.clips){const key=c.assetId+':'+(c.part||1),data={shotTitle:c.shotTitle||'',shotSubtitle:c.shotSubtitle||'',titlePosition:c.titlePosition||'bottom',routeMode:c.routeMode||'none',routeOptions:c.routeOptions?{...c.routeOptions}:undefined};if(!annotations.has(key)||data.shotTitle||data.shotSubtitle)annotations.set(key,data)}
 if(music&&state.sources.length){if(!state.clips.length)state.clips.push(...state.sources);const ok=musicCompose(state.clips,annotations);music.synced=ok;if(!ok){state.clips.splice(0,state.clips.length,...state.sources);compose(state.clips,Math.min(state.target,musicLength()),state.style,state.variation,annotations)}}
 else{state.clips.splice(0,state.clips.length,...state.sources);compose(state.clips,state.target,state.style,state.variation,annotations)}
 for(const c of state.clips){const a=annotations.get(c.assetId+':'+(c.part||1));if(a)Object.assign(c,a);if(c.routeCard)c.routeMode='full'}
 renderMusic();
}

function musicLength(){return music?Math.max(0,Math.min(state.target,music.buffer.duration-music.offset,music.analysed-music.offset)):0}
function renderMusic(){if(!music){$('musicControls').hidden=true;$('musicInfo').textContent='MP3, M4A, WAV ou vidéo avec piste audio · analyse locale.';return}
 $('musicControls').hidden=false;$('musicInfo').textContent=music.name+' · '+(music.manual?'tempo manuel':music.confidence?'tempo estimé':'tempo incertain — ajuste si nécessaire')+' · '+fmt(music.analysed)+' analysées';
 $('musicBpm').value=music.bpm.toFixed(1);$('musicPhase').value=music.phase.toFixed(3);$('musicOffset').max=Math.max(0,music.analysed-.5).toFixed(2);$('musicOffset').value=music.offset.toFixed(2);$('musicOffsetNumber').max=$('musicOffset').max;$('musicOffsetNumber').value=music.offset.toFixed(2);
 const len=musicLength();$('energyInfo').textContent=energySections(music,music.offset,len).filter(s=>s.end-s.start>=1).slice(0,6).map(s=>s.label+' '+s.start.toFixed(1)+'–'+s.end.toFixed(1)+' s').join(' · ')||'Énergie assez régulière';$('musicRange').textContent=music.offset.toFixed(2)+' s → '+(music.offset+len).toFixed(2)+' s · '+beatGrid(music,music.offset,len).length+' battements';
 $('syncStatus').textContent=state.clips.length?(music.synced?'Montage calé sur les battements détectés.':'Montage non calé : essaie un autre rythme ou davantage de médias.'):'Importe maintenant tes photos et vidéos.';
 drawWave();
}
function drawWave(){if(!music)return;const c=$('wave'),x=c.getContext('2d'),w=c.width,h=c.height,len=musicLength(),start=music.offset;x.fillStyle='#19201b';x.fillRect(0,0,w,h);for(const s of energySections(music,start,len)){x.fillStyle=s.label==='intense'?'#6a5035':s.label==='calme'?'#293830':'#39443a';x.fillRect(s.start/Math.max(.1,len)*w,h-8,(s.end-s.start)/Math.max(.1,len)*w,8)}for(let i=0;i<w;i+=3){const a=Math.floor((start+i/w*len)/music.dt),b=Math.min(music.wave.length,Math.max(a+1,Math.ceil((start+(i+3)/w*len)/music.dt)));let peak=0;for(let j=a;j<b;j++)peak=Math.max(peak,music.wave[j]||0);const y=Math.max(1,peak*h*.46);x.fillStyle='#819b80';x.fillRect(i,h/2-y,2,y*2)}for(const b of beatGrid(music,start,len)){x.fillStyle='#d5ad76';x.fillRect(b.t/Math.max(.1,len)*w,0,1,h)}if(music.synced){let t=0;for(const shot of state.clips){t+=shot.duration;if(t<len){x.fillStyle='#f0f0e9';x.fillRect(t/len*w,0,2,9)}}}}
async function importMusic(file){if(!file||state.busy)return;pause();setBusy(true);$('musicInfo').textContent='Analyse de '+file.name+'…';try{if(file.size>100*1024*1024)throw Error('Fichier trop volumineux (100 Mo maximum). Utilise un extrait.');const ac=audioContext();const buffer=await ac.decodeAudioData(await file.arrayBuffer());const result=analyseBeats(buffer);music={...result,buffer,file,name:file.name,offset:0,manual:false,synced:false};if($('beatDensity').value==='balanced')$('beatDensity').value='balanced';composeProject();state.selected=state.clips.length?0:-1;status('Musique analysée · '+Math.round(music.bpm)+' BPM estimés.');preview(0)}catch(e){if(music)renderMusic();$('musicInfo').textContent='Audio non importé : '+(e.message||'format non décodable')+'. Essaie MP3 ou M4A.'}finally{setBusy(false)}}
function changeMusicOffset(value){if(!music||state.busy)return;pause();music.offset=clamp(Number(value)||0,0,Math.max(0,music.analysed-.5));recompose()}
async function audition(){if(!music||state.busy)return;if(musicAudition){stopMusic();return}pause();const ticket=++auditionToken;try{const p=nativePlay(0);musicAudition=true;$('listenMusic').textContent='Arrêter l’extrait';const el=await p;if(ticket!==auditionToken)return;el.onended=()=>{if(ticket===auditionToken)stopMusic()}}catch(e){stopMusic();status('Lecture audio : '+e.message)}}
function waitEvent(el,ev,ms=12000){return new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);el.removeEventListener(ev,ok);el.removeEventListener('error',bad)};const ok=()=>{clean();resolve()};const bad=()=>{clean();reject(Error('Média non lisible ou délai dépassé'))};el.addEventListener(ev,ok,{once:true});el.addEventListener('error',bad,{once:true});timer=setTimeout(bad,ms)})}
function thumb(src,w,h){const c=document.createElement('canvas');c.width=144;c.height=256;const x=c.getContext('2d');x.fillStyle='#141815';x.fillRect(0,0,144,256);const z=Math.max(144/w,256/h);x.drawImage(src,(144-w*z)/2,(256-h*z)/2,w*z,h*z);return c.toDataURL('image/jpeg',.72)}
function videoError(v,stage){const e=v.error;const why={1:'chargement interrompu',2:'erreur de lecture du fichier',3:'décodage impossible',4:'format ou codec non pris en charge'}[e?.code];return Error(stage+' : '+(why||'délai dépassé')+(e?.code?' (code '+e.code+')':''))}
function videoReady(v,test,stage,ms=12000){return new Promise((resolve,reject)=>{let timer,interval;const events=['loadedmetadata','durationchange','loadeddata','canplay','seeked','playing','timeupdate','error'];function clean(){clearTimeout(timer);clearInterval(interval);events.forEach(e=>v.removeEventListener(e,check))}function check(){if(v.error){clean();reject(videoError(v,stage))}else if(test()){clean();resolve()}}events.forEach(e=>v.addEventListener(e,check));timer=setTimeout(()=>{clean();reject(videoError(v,stage))},ms);interval=setInterval(check,100);check()})}
async function seekVideo(v,t){const goal=clamp(t,0,Math.max(0,v.duration-.001));const atGoal=()=>v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-goal)<.08;if(atGoal())return;try{v.currentTime=goal;await videoReady(v,atGoal,'Image vidéo',2500);return}catch(e){if(v.error)throw e}try{const p=v.play();if(p)p.catch(()=>{});await videoReady(v,()=>v.readyState>=2,'Décodage vidéo',7000)}finally{v.pause()}if(atGoal())return;v.currentTime=goal;await videoReady(v,atGoal,'Position vidéo',10000)}
function placeholderThumb(){const c=document.createElement('canvas');c.width=144;c.height=256;const x=c.getContext('2d');x.fillStyle='#28332b';x.fillRect(0,0,144,256);x.fillStyle='#d2dfb8';x.beginPath();x.moveTo(55,100);x.lineTo(95,128);x.lineTo(55,156);x.closePath();x.fill();return c.toDataURL('image/jpeg',.72)}
async function isVideoFile(file,forceVideo){if(forceVideo||file.type.toLowerCase().startsWith('video/')||/\.(mov|mp4|m4v|webm|avi|mkv|3gp|mts|m2ts|qt)$/i.test(file.name))return true;if(file.type.startsWith('image/')||/\.(jpe?g|png|heic|heif|gif|webp|avif|bmp|tiff?)$/i.test(file.name))return false;try{const bytes=new Uint8Array(await file.slice(0,64).arrayBuffer());const s=String.fromCharCode(...bytes);return s.slice(4,8)==='ftyp'&&!/heic|heix|hevc|hevx|mif1|msf1|avif|avis/.test(s)||s.slice(4,8)==='moov'||s.slice(4,8)==='mdat'||s.slice(0,4)==='RIFF'&&s.slice(8,12)==='AVI '||bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3}catch(_){return false}}
async function loadClip(file,forceVideo=false){if(!file.size)throw Error('Fichier vide ou non téléchargé depuis iCloud');const isVideo=await isVideoFile(file,forceVideo);let source=file;if(isVideo&&(!file.type||file.type==='application/octet-stream'||file.type==='application/quicktime')){const type=/\.(mov|qt)$/i.test(file.name)?'video/quicktime':/\.(webm)$/i.test(file.name)?'video/webm':'video/mp4';source=file.slice(0,file.size,type)}const url=URL.createObjectURL(source);let el;try{if(isVideo){el=document.createElement('video');el.muted=true;el.defaultMuted=true;el.playsInline=true;el.setAttribute('muted','');el.setAttribute('playsinline','');el.setAttribute('webkit-playsinline','');el.preload='metadata';$('mediaBin').append(el);el.src=url;el.load();await videoReady(el,()=>el.readyState>=1&&Number.isFinite(el.duration)&&el.duration>0&&el.videoWidth>0,'Métadonnées vidéo',25000);const clip={file,url,el,type:'video',w:el.videoWidth,h:el.videoHeight,max:el.duration,start:0,duration:Math.min(3,el.duration),fit:'cover',thumb:placeholderThumb(),pendingFrame:false};try{await seekVideo(el,0);clip.thumb=thumb(el,el.videoWidth,el.videoHeight)}catch(e){if(el.error)throw e;clip.pendingFrame=true}return clip}
else{el=new Image();const p=waitEvent(el,'load');el.src=url;await p;if(!el.naturalWidth)throw Error('Image non compatible');const maxSide=2560, scale=Math.min(1,maxSide/Math.max(el.naturalWidth,el.naturalHeight)), c=document.createElement('canvas');c.width=Math.round(el.naturalWidth*scale);c.height=Math.round(el.naturalHeight*scale);c.getContext('2d').drawImage(el,0,0,c.width,c.height);URL.revokeObjectURL(url);return {file,url:null,el:c,type:'photo',w:c.width,h:c.height,max:60,start:0,duration:3,fit:'cover',thumb:thumb(c,c.width,c.height)}}}catch(e){if(el?.tagName==='VIDEO'){el.pause();el.removeAttribute('src');el.load();el.remove()}URL.revokeObjectURL(url);throw e}}
// Recomposition deliberately rebuilds the shot list from unique imported media.
function distributeDurations(plans,target,style,variant){
 if(!plans.length)return plans;const p=presets[style],caps=plans.map(c=>Math.max(0,c.type==='video'?c.max:Math.min(c.max||60,60))),mins=caps.map(c=>Math.min(.38,c));
 const desired=Math.min(caps.reduce((a,b)=>a+b,0),Math.max(mins.reduce((a,b)=>a+b,0),target));
 const weights=plans.map((c,i)=>(c.type==='video'?p.video:p.photo)*(c.extraIds?.length?1.2:1)*p.rhythm[(i+variant*3)%p.rhythm.length]);
 let lo=0,hi=Math.max(100,desired/Math.max(.001,Math.min(...weights))*2);
 for(let k=0;k<48;k++){const mid=(lo+hi)/2,sum=weights.reduce((s,w,i)=>s+clamp(w*mid,mins[i],caps[i]),0);if(sum<desired)lo=mid;else hi=mid}
 plans.forEach((c,i)=>{c.duration=clamp(weights[i]*(lo+hi)/2,mins[i],caps[i]);if(c.type==='video')c.start=Math.max(0,c.max-c.duration)*[.12,.42,.25,.58,.18][(i+variant)%5]});return plans;
}
function compose(clips=state.clips,target=state.target,style=state.style,variant=state.variation,annotations=new Map()){
 const sources=uniqueSources(clips);if(!sources.length)return;
 const p=presets[style],template=$('visualTemplate').value,goal=Math.max(1,Math.round(target/p.average));
 const plans=buildUniquePlans(sources,target,template,style,variant,goal,annotations);
 distributeDurations(plans,target,style,variant);clips.splice(0,clips.length,...plans);
}

function shotMotion(c,i){if(c.move&&c.move!=='auto')return c.move;const p=presets[state.style];if(music)return c.type==='photo'?['in','still','out','panL','still','panR'][i%6]:'still';if(c.type==='video')return state.style==='dynamic'||state.style==='editorial'?((i+state.variation)%4===1?'punch':'still'):'still';return p.moves[(i+state.variation*2)%p.moves.length]}
function shotTransition(c,i){if(i===0||state.clips[i-1]?.el===c.el)return 'cut';const setting=$('transition').value;if(setting!=='auto')return setting;if(music)return 'cut';if(c.transition&&c.transition!=='auto')return c.transition;const v=i+state.variation;
 if(state.style==='cinema')return v%3===1?'dissolve':'cut';
 if(state.style==='travel')return v%5===3?'slide':'cut';
 if(state.style==='editorial')return v%5===2?'slide':v%6===4?'dissolve':'cut';
 return v%6===3?'zoom':'cut';
}
function locate(pos){let offset=0;for(let i=0;i<state.clips.length;i++){const c=state.clips[i];if(pos<offset+c.duration||i===state.clips.length-1)return {c,i,local:clamp(pos-offset,0,Math.max(0,c.duration-.001)),offset};offset+=c.duration}return null}
function startOf(i){return state.clips.slice(0,i).reduce((a,c)=>a+c.duration,0)}
const smooth=x=>x*x*(3-2*x);
function paintShot(c,t,i,extraZoom=1,shift=0){if(paintRoute(c,t))return;if(paintLayout(c,t,i,extraZoom,shift))return;
 const w=canvas.width,h=canvas.height;
 ctx.save();ctx.translate(shift,0);ctx.fillStyle='#0b0c0b';ctx.fillRect(0,0,w,h);
 if(!c||c.type==='video'&&c.el.readyState<2){ctx.restore();return}
 const q=clamp(t/Math.max(.001,c.duration),0,1),e=smooth(q),move=$('motion').checked&&c.fit==='cover'?shotMotion(c,i):'still';
 let z=1,px=0,py=0;
 if(move==='in')z=1+(music?.10:.22)*e;
 if(move==='out')z=1+(music?.10:.22)*(1-e);
 if(move==='panL'||move==='panR'){z=music?1.10:1.19;px=(move==='panL'?1:-1)*(.72-1.44*e);py=.16*(1-2*e)}
 if(move==='punch')z=1.14+.15*Math.pow(1-Math.min(1,t/.36),3);
 if(c.type==='video'&&move!=='still')z=1+(z-1)*.65;
 const scale=(c.fit==='contain'?Math.min(w/c.w,h/c.h):Math.max(w/c.w,h/c.h))*z*extraZoom;
 const dw=c.w*scale,dh=c.h*scale;
 ctx.drawImage(correctedPhoto(c,palette()),(w-dw)/2+px*Math.max(0,dw-w)/2,(h-dh)/2+py*Math.max(0,dh-h)/2,dw,dh);
 ctx.restore();
}
function drawGrade(){const g=$('grade').value;if(g==='natural')return;const w=canvas.width,h=canvas.height;ctx.save();ctx.globalCompositeOperation='soft-light';ctx.globalAlpha=g==='warm'?.21:.18;ctx.fillStyle=g==='warm'?'#d5a56e':g==='cool'?'#6896ac':'#a0a0a0';ctx.fillRect(0,0,w,h);ctx.restore();if(g==='editorial'){ctx.save();ctx.globalAlpha=.12;ctx.globalCompositeOperation='multiply';ctx.fillStyle='#dbd9cf';ctx.fillRect(0,0,w,h);ctx.restore()}}
function drawTitle(t,i,c){const title=$('reelTitle').value.trim(),sub=$('reelSubtitle').value.trim();if((!title&&!sub)||!c||c.shotTitle||c.shotSubtitle)return;const pos=startOf(i)+t,limit=Math.min(3.2,total()*.38);if(pos>=limit)return;const a=Math.min(1,pos/.22,(limit-pos)/.38);if(a>0)textLayer(title,sub,$('openingPosition').value,$('titleStyle').value,a)}
function draw(c,t,i){syncHandle(c);const w=canvas.width,h=canvas.height;ctx.fillStyle='#0b0c0b';ctx.fillRect(0,0,w,h);if(!c)return;
 const tr=shotTransition(c,i),prev=state.clips[i-1],len=Math.min(tr==='zoom'?.25:.55,c.duration*.40,(prev?.duration||1)*.40),p=clamp(t/Math.max(.001,len),0,1);
 if((tr==='dissolve'||tr==='slide')&&p<1&&prev&&(prev.type==='photo'||prev.el.readyState>=2)){
   paintShot(prev,prev.duration,i-1);if(tr==='dissolve'){ctx.save();ctx.globalAlpha=smooth(p);paintShot(c,t,i);ctx.restore()}else paintShot(c,t,i,1,w*(1-smooth(p)));
 }else paintShot(c,t,i,tr==='zoom'&&p<1?1+.16*Math.pow(1-p,3):1);
 drawGrade();
 if(tr==='fade'&&p<1){ctx.fillStyle='rgba(0,0,0,'+(1-p)+')';ctx.fillRect(0,0,w,h)}
 if($('transition').value==='fade'&&i<state.clips.length-1){const f=Math.min(.18,c.duration/3);if(t>c.duration-f){ctx.fillStyle='rgba(0,0,0,'+clamp((t-c.duration+f)/f,0,1)+')';ctx.fillRect(0,0,w,h)}}
 if(!music&&state.style==='cinema'&&$('transition').value==='auto'){const a=Math.max(i===0?1-t/.32:0,i===state.clips.length-1?1-(c.duration-t)/.45:0,0);if(a>0){ctx.fillStyle='rgba(0,0,0,'+clamp(a,0,1)+')';ctx.fillRect(0,0,w,h)}}
 routeOverlay(c,t);drawTitle(t,i,c);drawShotText(c,t);
}
function timeUI(){const t=total();$('seek').max=t;$('seek').value=state.position;$('time').textContent=`${fmt(state.position)} / ${fmt(t)}`;$('summary').textContent=`${new Set(state.clips.map(c=>c.el)).size} média(s) · ${state.clips.length} plan(s) · ${t.toFixed(1).replace('.',',')} s`;}
function pause(){stopMusic();state.token++;state.playing=false;syncHandle(locate(state.position)?.c);state.clips.forEach(c=>{if(c.type==='video')c.el.pause()});$('play').textContent='▶';$('play').setAttribute('aria-label','Lire');}
async function preview(pos){const token=++state.token;state.position=clamp(pos,0,total());timeUI();const l=locate(state.position);if(!l){draw(null,0,0);return}try{const prev=state.clips[l.i-1],tr=shotTransition(l.c,l.i);if(prev?.type==='video'&&prev.el!==l.c.el&&l.local<.32&&(tr==='dissolve'||tr==='slide')){try{prev.el.pause();await seekVideo(prev.el,Math.max(prev.start,prev.start+prev.duration-.04))}catch(_){}}if(token!==state.token)return;if(l.c.type==='video'){l.c.el.pause();await seekVideo(l.c.el,l.c.start+l.local)}if(token===state.token){if(l.c.pendingFrame&&l.c.el.readyState>=2){l.c.thumb=thumb(l.c.el,l.c.w,l.c.h);l.c.pendingFrame=false;render()}draw(l.c,l.local,l.i)}}catch(e){if(token===state.token)status($('status').textContent+'\nAperçu : '+e.message)}}
function setSelection(i){state.selected=i;render();if(i>=0)preview(startOf(i))}
function updateButtons(){document.querySelectorAll('#styles button').forEach(b=>{b.classList.toggle('active',b.dataset.style===state.style);b.setAttribute('aria-pressed',String(b.dataset.style===state.style))});document.querySelectorAll('#durations button').forEach(b=>{b.classList.toggle('active',+b.dataset.duration===state.target);b.setAttribute('aria-pressed',String(+b.dataset.duration===state.target))});document.querySelectorAll('#quality button').forEach(b=>{b.classList.toggle('active',+b.dataset.quality===state.quality);b.setAttribute('aria-pressed',String(+b.dataset.quality===state.quality))});$('targetNote').textContent=state.target+' secondes'}
function render(){renderMusic();renderRoute();const has=state.clips.length>0;$('empty').hidden=has;$('clipEditor').hidden=state.selected<0;$('play').disabled=!has||state.busy;$('seek').disabled=!has||state.busy;$('generate').disabled=!has||state.busy;$('variation').disabled=!has||state.busy;$('export').disabled=!has||state.busy||!mime();$('add').disabled=state.busy;$('addVideo').disabled=state.busy;const line=$('timeline');line.replaceChildren();state.clips.forEach((c,i)=>{const b=document.createElement('button');b.className='clip'+(i===state.selected?' active':'');b.setAttribute('aria-label',`${i+1}. ${c.file.name}, ${c.duration.toFixed(1)} secondes`);b.setAttribute('aria-pressed',String(i===state.selected));const img=document.createElement('img');img.src=c.thumb;img.alt='';const m=document.createElement('span');m.className='clipmeta';m.textContent=`${i+1} ${c.routeCard?'⌖':c.layout&&c.layout!=='full'?'▦':c.type==='video'?'▶':'▧'} · ${c.duration.toFixed(1)}s`;b.style.flexBasis=Math.round(clamp(45+c.duration*14,58,120))+'px';if(c.parts>1)b.title=`Extrait ${c.part}/${c.parts}`;b.append(img,m);b.onclick=()=>{if(!state.busy){pause();setSelection(i)}};line.append(b)});renderClip();timeUI();updateButtons();if(!state.busy)markSave()}
function renderClip(){const root=$('clipControls');root.replaceChildren();const c=state.clips[state.selected];if(!c)return;const name=document.createElement('p');name.className='hint';name.textContent=c.file.name+(c.parts>1?' · Extrait '+c.part+'/'+c.parts:'');root.append(name);const controls=document.createElement('div');controls.className='controls';root.append(controls);function field(label,input){const wrap=document.createElement('label');wrap.textContent=label;wrap.append(input);controls.append(wrap)}function number(value,min,max,onchange){const n=document.createElement('input');n.type='number';n.step='.1';n.min=min;n.max=max;n.value=Number(value.toFixed(2));n.disabled=state.busy;n.onchange=()=>{if(!Number.isFinite(n.valueAsNumber)){n.value=value;return}pause();onchange(clamp(n.valueAsNumber,min,max));if(music)music.synced=false;render();preview(startOf(state.selected))};return n}field('Durée (s)',number(c.duration,Math.min(.5,c.max-c.start),c.max-c.start,v=>c.duration=v));if(c.type==='video')field('Début vidéo (s)',number(c.start,0,Math.max(0,c.max-Math.min(.5,c.max)),v=>{c.start=v;c.duration=Math.min(c.duration,c.max-v)}));const fit=document.createElement('select');fit.innerHTML='<option value="cover">Plein écran (recadré)</option><option value="contain">Image entière</option>';fit.value=c.fit;fit.disabled=state.busy;fit.onchange=()=>{pause();c.fit=fit.value;markSave();preview(startOf(state.selected))};field('Cadrage',fit);const motion=document.createElement('select');motion.innerHTML='<option value="auto">Automatique</option><option value="still">Fixe</option><option value="in">Zoom avant</option><option value="out">Zoom arrière</option><option value="panL">Travelling gauche</option><option value="panR">Travelling droite</option><option value="punch">Zoom accentué</option>';motion.value=c.move||'auto';motion.disabled=state.busy;motion.onchange=()=>{pause();c.move=motion.value;markSave();preview(startOf(state.selected))};field('Mouvement',motion);const layout=document.createElement('select');for(const [id,label] of Object.entries(layoutNames)){const opt=document.createElement('option');opt.value=id;opt.textContent=label;layout.append(opt)}layout.value=c.layout||'full';layout.disabled=state.busy;layout.onchange=()=>{pause();if(!setShotLayout(c,layout.value)){layout.value=c.layout||'full';return}render();preview(startOf(state.selected))};field('Composition',layout);layout.disabled=state.busy||!!c.routeCard;for(let j=0;j<(c.extraIds||[]).length;j++){const sel=document.createElement('select');for(const p of availablePhotos(c)){const opt=document.createElement('option');opt.value=p.assetId;opt.textContent=p.file.name;sel.append(opt)}sel.value=c.extraIds[j];sel.disabled=state.busy;sel.onchange=()=>{if(!availablePhotos(c).some(p=>p.assetId===sel.value)||(c.extraIds.includes(sel.value)&&c.extraIds[j]!==sel.value)){sel.value=c.extraIds[j];return}pause();c.extraIds[j]=sel.value;markSave();preview(startOf(state.selected))};field('Photo '+(j+2),sel)}function textField(label,key,max){const input=document.createElement('input');input.type='text';input.maxLength=max;input.value=c[key]||'';input.disabled=state.busy;input.oninput=()=>{pause();c[key]=input.value;markSave();preview(Math.min(total(),startOf(state.selected)+Math.min(.4,c.duration/2)))};field(label,input)}textField('Titre du plan','shotTitle',60);textField('Sous-titre du plan','shotSubtitle',80);const titlePos=document.createElement('select');titlePos.innerHTML='<option value="top">Haut</option><option value="middle">Centre</option><option value="bottom">Bas</option>';titlePos.value=c.titlePosition||'bottom';titlePos.disabled=state.busy;titlePos.onchange=()=>{pause();c.titlePosition=titlePos.value;markSave();preview(startOf(state.selected)+Math.min(.4,c.duration/2))};field('Position du titre',titlePos);if(routeData&&!c.routeCard)routeEditor(c,field);const actions=document.createElement('div');actions.className='actions';root.append(actions);function btn(label,fn,disabled=false,cls='secondary'){let b=document.createElement('button');b.textContent=label;b.className=cls;b.disabled=disabled||state.busy;b.onclick=fn;actions.append(b)}const i=state.selected;btn('← Avant',()=>move(i,-1),i===0);btn('Après →',()=>move(i,1),i===state.clips.length-1);btn('Supprimer',()=>{pause();dispose(state.clips.splice(i,1)[0]);if(music)music.synced=false;state.selected=Math.min(i,state.clips.length-1);render();preview(startOf(Math.max(0,state.selected)))},false,'secondary danger')}
function dispose(c){if(state.clips.some(other=>other.el===c.el||(other.extraIds||[]).includes(c.assetId)))return;state.sources=state.sources.filter(other=>other.el!==c.el);resetPalette();if(c.type==='video'){c.el.pause();c.el.removeAttribute('src');c.el.load();c.el.remove()}if(c.url)URL.revokeObjectURL(c.url)}
function move(i,d){pause();if(music)music.synced=false;const j=i+d;if(j<0||j>=state.clips.length)return;[state.clips[i],state.clips[j]]=[state.clips[j],state.clips[i]];setSelection(j)}
function mime(){if(!window.MediaRecorder||!canvas.captureStream)return null;return ['video/mp4;codecs=avc1','video/mp4;codecs=avc1.420028','video/mp4','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))||null}
function setBusy(b){state.busy=b;syncHandle(locate(state.position)?.c);document.querySelectorAll('#styles button,#durations button,#quality button,#transition,#motion,#chrono,#files,#videoFiles,#grade,#reelTitle,#reelSubtitle,#variation,#musicFile,#addMusic,#removeMusic,#listenMusic,#musicOffset,#musicOffsetNumber,#musicBpm,#musicPhase,#beatDensity,#visualTemplate,#harmony,#titleStyle,#openingPosition,#routeFile,#routeAdd,#routeInsert,#routeRemove,#projectSelect,#projectName,#newProject,#deleteProject,#saveProject').forEach(e=>e.disabled=b);render()}
async function importFiles(files,forceVideo=false){if(!files.length||state.busy)return;pause();setBusy(true);let bad=[],added=[];let list=Array.from(files);if($('chrono').checked)list.sort((a,b)=>a.lastModified-b.lastModified);const slots=Math.max(0,40-state.sources.length);if(list.length>slots)bad.push(`Limite de 40 médias : ${list.length-slots} ignoré(s).`);list=list.slice(0,slots);for(let i=0;i<list.length;i++){status(`Import ${i+1}/${list.length}…`);try{const c=await loadClip(list[i],forceVideo);if(isRealPhoto(c)&&state.sources.some(p=>isRealPhoto(p)&&p.file.name===c.file.name&&p.file.size===c.file.size&&p.file.lastModified===c.file.lastModified)){bad.push(c.file.name+' : photo déjà importée');continue}c.assetId=newId();state.sources.push(c);state.clips.push(c);added.push(c);markSave()}catch(e){bad.push(list[i].name+' ('+(list[i].type||'type inconnu')+', '+(list[i].size/1048576).toFixed(1)+' Mo) : '+e.message)}}if(added.length){composeProject();state.selected=0}setBusy(false);const pending=added.filter(c=>c.pendingFrame).length;status(`${added.length} média(s) importé(s), dont ${added.filter(c=>c.type==='video').length} vidéo(s).`+(pending?`\n${pending} vidéo(s) reconnue(s), première image à vérifier avec Lecture.`:'')+(bad.length?'\n'+bad.join('\n'):''));await preview(0)}
// Playback runs in real time; each clip is prepared before its own start.
function runSegment(c,i,local,token,progress){return new Promise(async(resolve,reject)=>{try{if(token!==state.token)return resolve(false);if(c.type==='video'){await seekVideo(c.el,c.start+local);if(token!==state.token)return resolve(false);await c.el.play()}if(token!==state.token)return resolve(false);const begin=performance.now(),len=c.duration-local;function frame(now){if(token!==state.token){if(c.type==='video')c.el.pause();return resolve(false)}const elapsed=Math.min(len,(now-begin)/1000), t=local+elapsed;try{draw(c,t,i);progress(t);if(elapsed>=len){if(c.type==='video')c.el.pause();resolve(true)}else requestAnimationFrame(frame)}catch(e){reject(e)}}draw(c,local,i);requestAnimationFrame(frame)}catch(e){reject(e)}})}

async function runClock(pos,token,progress,withMusic=false){
 const end=total(),initial=locate(pos);if(!initial||pos>=end)return true;
 const prepared=new Map();let current=-1,ready=false,missed=0,lastFrame=-1,active=null;
 const prepare=(i)=>{const c=state.clips[i];if(!c||c.type!=='video')return Promise.resolve();if(prepared.has(i))return prepared.get(i);const p=seekVideo(c.el,c.start+(i===initial.i?initial.local:0));p.catch(()=>{});prepared.set(i,p);return p};
 const enter=async(l)=>{if(active&&active!==l.c.el)active.pause();active=l.c.type==='video'?l.c.el:null;ready=l.c.type!=='video';if(!active)return;const index=l.i,v=active;try{await prepare(index);if(token!==state.token||current!==index)return;const now=locate(Math.min(end-.001,clockPos()));if(now?.i!==index)return;const desired=l.c.start+now.local;if(Math.abs(v.currentTime-desired)>.14)await seekVideo(v,desired);if(token!==state.token||current!==index)return;await v.play();if(token===state.token&&current===index)ready=true;else if(active!==v||token!==state.token)v.pause()}catch(_){if(current===index)ready=false}};
 await prepare(initial.i);if(token!==state.token)return false;
 const audio=withMusic?$('musicPlayer'):null;
 const begin=performance.now();let audioEndAt=null;const clockPos=()=>{if(!audio)return Math.min(end,pos+(performance.now()-begin)/1000);if(!audio.ended)return Math.min(end,audio.currentTime);if(audioEndAt===null)audioEndAt=performance.now();return Math.min(end,audio.currentTime+(performance.now()-audioEndAt)/1000)};current=initial.i;ready=initial.c.type!=='video';enter(initial);
 return new Promise(resolve=>{function tick(now){if(token!==state.token){if(active)active.pause();return resolve(false)}const p=clockPos();if(p>=end){if(active)active.pause();progress(end);if(missed>0)state.clockMissed=missed;return resolve(true)}
 const l=locate(p);if(!l)return resolve(false);
 if(l.i!==current){if(active)active.pause();current=l.i;ready=false;enter(l)}
 const next=state.clips[l.i+1];if(next?.type==='video'&&next.el!==l.c.el&&p-l.offset>Math.min(.15,l.c.duration*.25))prepare(l.i+1);
 if(ready){draw(l.c,l.local,l.i);lastFrame=l.i}else if(lastFrame!==l.i){missed++;lastFrame=l.i}
 progress(p);requestAnimationFrame(tick)}requestAnimationFrame(tick)})
}

async function play(){if(state.busy||!state.clips.length)return;if(state.playing){pause();return}if(state.position>=total()-.05)state.position=0;const token=++state.token;stopMusic();state.playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause');state.clockMissed=0;try{if(music&&state.position<musicLength()-.02){const start=state.position;await nativePlay(start);if(token!==state.token)return;await runClock(start,token,p=>{state.position=p;timeUI()},true);if(state.clockMissed)status('Lecture : certains plans vidéo ont été préparés en retard.')}else{const l=locate(state.position);for(let i=l.i;i<state.clips.length;i++){const ok=await runSegment(state.clips[i],i,i===l.i?l.local:0,token,t=>{state.position=startOf(i)+t;timeUI()});if(!ok)return}}}catch(e){status('Lecture : '+e.message)}finally{if(token===state.token)pause()}}
function clearResult(){if(state.resultUrl)URL.revokeObjectURL(state.resultUrl);state.resultUrl=null;state.result=null;$('resultVideo').removeAttribute('src');$('resultVideo').load();$('result').hidden=true}
let recorder=null,recordStream=null;
async function exportReel(){if(state.busy||!state.clips.length)return;const type=mime();if(!type){status('Export indisponible sur ce navigateur. Essaie Safari ou Chrome récent.');return}if(type.includes('webm')&&!confirm('Ce navigateur ne propose que le WebM, qui ne convient pas directement à Instagram. Continuer pour un test ?'))return;pause();clearResult();setBusy(true);const token=++state.token;const exportSize=state.quality;canvas.width=exportSize;canvas.height=exportSize*16/9;$('exportOverlay').hidden=false;$('exportProgress').value=0;$('exportText').textContent='Préparation…';let wake=null,parts=[];try{try{wake=await navigator.wakeLock?.request('screen')}catch(_){}for(const c of [...new Map(state.clips.map(c=>[c.el,c])).values()]){if(token!==state.token)throw Error('Export annulé');if(c.type==='video')await seekVideo(c.el,c.start)}if(token!==state.token)throw Error('Export annulé');if(state.clips[0].type==='video')await seekVideo(state.clips[0].el,state.clips[0].start);draw(state.clips[0],0,0);recordStream=canvas.captureStream(30);let chosen=type;const bitRate=exportSize===1080?8000000:4000000;try{recorder=new MediaRecorder(recordStream,{mimeType:chosen,videoBitsPerSecond:bitRate})}catch(e){if(chosen.startsWith('video/mp4')&&MediaRecorder.isTypeSupported('video/mp4')){chosen='video/mp4';recorder=new MediaRecorder(recordStream,{mimeType:chosen,videoBitsPerSecond:bitRate})}else throw e}const rec=recorder;const stopped=new Promise((resolve,reject)=>{rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};rec.onstop=resolve;rec.onerror=e=>reject(e.error||Error('Encodage interrompu'))});stopped.catch(()=>{});rec.start();$('exportText').textContent='Création du montage…';state.clockMissed=0;if(music){const ok=await runClock(0,token,p=>{state.position=p;$('exportProgress').value=100*p/total();timeUI()},false);if(!ok)throw Error('Export annulé')}else for(let i=0;i<state.clips.length;i++){const ok=await runSegment(state.clips[i],i,0,token,t=>{state.position=startOf(i)+t;$('exportProgress').value=100*state.position/total();timeUI()});if(!ok)throw Error('Export annulé')}if(rec.state!=='inactive')rec.stop();await stopped;if(token!==state.token)throw Error('Export annulé');if(!parts.length)throw Error('Le navigateur n’a produit aucune donnée vidéo');const actual=rec.mimeType||parts[0].type||chosen,ext=actual.includes('mp4')?'mp4':'webm';const blob=new Blob(parts,{type:ext==='mp4'?'video/mp4':'video/webm'});if(blob.size<1000)throw Error('Le fichier vidéo est incomplet');state.result=new File([blob],`reel-lab-${new Date().toISOString().slice(0,10)}.${ext}`,{type:blob.type});state.resultUrl=URL.createObjectURL(blob);$('resultVideo').src=state.resultUrl;$('download').href=state.resultUrl;$('download').download=state.result.name;$('share').hidden=!(navigator.canShare?.({files:[state.result]}));$('result').hidden=false;status(`Export ${ext.toUpperCase()} terminé · ${(blob.size/1048576).toFixed(1)} Mo. Vérifie la vidéo avant de la publier.`+(music?'\nInstagram : même morceau, début à '+music.offset.toFixed(2)+' s.':'')+(state.clockMissed?'\nAttention : certains plans vidéo ont démarré en retard. Vérifie les coupes.':''));$('result').scrollIntoView({block:'nearest',behavior:'smooth'})}catch(e){status(e.message||'Échec de l’export')}finally{if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch(_){}recordStream?.getTracks().forEach(t=>t.stop());recorder=null;recordStream=null;try{await wake?.release()}catch(_){}state.clips.forEach(c=>{if(c.type==='video')c.el.pause()});canvas.width=540;canvas.height=960;$('exportOverlay').hidden=true;setBusy(false);preview(0)}}

let projectDb=null,projectId=null,projectName='Mon Réel',restoring=true,saveTimer=null,saveChain=Promise.resolve(),projectDirty=false,projectRevision=0;
const settingIds=['transition','motion','chrono','grade','reelTitle','reelSubtitle','beatDensity','visualTemplate','harmony','titleStyle','openingPosition'];
function projectStatus(s){$('projectStatus').textContent=s}
function openProjects(){return new Promise((ok,bad)=>{const r=indexedDB.open('reel-lab-projects',1);r.onupgradeneeded=()=>{r.result.createObjectStore('projects',{keyPath:'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)})}
function dbOp(mode,fn){return new Promise((ok,bad)=>{const tx=projectDb.transaction('projects',mode),r=fn(tx.objectStore('projects'));tx.oncomplete=()=>ok(r.result);tx.onerror=tx.onabort=()=>bad(tx.error||r.error||Error('Stockage local indisponible'))})}
function projectSnapshot(){return {id:projectId,name:projectName,updated:Date.now(),settings:Object.fromEntries(settingIds.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value])),style:state.style,target:state.target,quality:state.quality,variation:state.variation,assets:state.sources.map(c=>({id:c.assetId,file:c.file,type:c.type,routeCard:!!c.routeCard})),shots:state.clips.map(c=>({id:c.assetId,start:c.start,duration:c.duration,fit:c.fit,move:c.move,transition:c.transition,part:c.part,parts:c.parts,layout:c.layout||'full',extraIds:c.extraIds||[],shotTitle:c.shotTitle||'',shotSubtitle:c.shotSubtitle||'',titlePosition:c.titlePosition||'bottom',routeMode:c.routeMode||'none',routeOptions:c.routeOptions?{...c.routeOptions}:undefined})),route:routeData,music:music?{file:music.file,offset:music.offset,bpm:music.bpm,phase:music.phase,manual:music.manual,synced:music.synced}:null}}
function newId(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}
function markSave(){if(restoring||!projectDb||!projectId)return;projectDirty=true;projectRevision++;projectStatus('Enregistrement…');clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveProject(),300)}
function saveProject(force=false){clearTimeout(saveTimer);if(restoring||!projectDb||!projectId||(!projectDirty&&!force))return saveChain;const p=projectSnapshot(),revision=projectRevision;projectDirty=false;saveChain=saveChain.catch(()=>{}).then(async()=>{try{await dbOp('readwrite',s=>s.put(p));if(projectId===p.id&&projectRevision===revision)projectStatus('Enregistré sur cet appareil · '+new Date(p.updated).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}));return true}catch(e){if(projectId===p.id){projectDirty=true;projectStatus('Échec sauvegarde : '+(e.name||e.message)+'. Libère de l’espace ou exporte avant de fermer.')}return false}});return saveChain}
async function projectList(){if(!projectDb)return;const items=await dbOp('readonly',s=>s.getAll());items.sort((a,b)=>b.updated-a.updated);const el=$('projectSelect');el.replaceChildren();for(const p of items){const o=document.createElement('option');o.value=p.id;o.textContent=p.name+' · '+(p.assets?.length||0)+' média(s)';el.append(o)}if(projectId&&!items.some(p=>p.id===projectId)){const o=document.createElement('option');o.value=projectId;o.textContent=projectName;el.append(o)}el.value=projectId||'';$('projectName').value=projectName}
function clearProjectMedia(){pause();resetAudio();clearResult();for(const c of state.sources){if(c.type==='video'){c.el.pause();c.el.removeAttribute('src');c.el.load();c.el.remove()}if(c.url)URL.revokeObjectURL(c.url)}state.sources=[];state.clips=[];music=null;routeData=null;resetPalette();state.selected=-1;state.position=0}
async function restoreProject(p){restoring=true;setBusy(true);clearProjectMedia();projectId=p.id;projectName=p.name;projectDirty=false;const bad=[];try{localStorage.setItem('reel-lab-last-project',p.id)}catch(_){}try{state.style=p.style||'cinema';state.target=p.target||30;state.quality=p.quality||720;state.variation=p.variation||0;
 const defaults={transition:'auto',motion:true,chrono:true,grade:'natural',reelTitle:'',reelSubtitle:'',beatDensity:'balanced',visualTemplate:'classic',harmony:true,titleStyle:'serif',openingPosition:'bottom'};for(const id of settingIds){const value=p.settings?.[id]??defaults[id];if($(id).type==='checkbox')$(id).checked=value;else $(id).value=value}
 routeData=p.route||null;for(const a of p.assets||[]){try{projectStatus('Restauration '+(state.sources.length+1)+'/'+p.assets.length+'…');const c=await loadClip(a.file,a.type==='video');c.assetId=a.id;c.routeCard=!!a.routeCard;if(c.routeCard)c.routeMode='full';state.sources.push(c)}catch(e){bad.push(a.file?.name||'Média')}}
 const map=new Map(state.sources.map(c=>[c.assetId,c]));state.clips=(p.shots||[]).filter(s=>map.has(s.id)).map(s=>{const c=map.get(s.id);return {...c,...s,layout:s.layout==='film'?'postcard':s.layout||'full',assetId:s.id,start:clamp(s.start||0,0,Math.max(0,c.max-.05)),duration:Math.min(s.duration,c.max-(s.start||0))}}).filter(c=>c.duration>0);
 if(p.music?.file){try{const b=await audioContext().decodeAudioData(await p.music.file.arrayBuffer());music={...analyseBeats(b),...p.music,buffer:b,name:p.music.file.name,synced:p.music.synced&&!bad.length}}catch(e){bad.push('Musique')}}
 state.selected=state.clips.length?0:-1;projectStatus(bad.length?'Restauration partielle : '+bad.join(', ')+' — sauvegarde automatique suspendue pour préserver les originaux.':'Projet restauré · '+state.sources.length+' média(s)');await projectList();if(duplicatePhotos(state.clips).size)status('Ancien montage : des photos sont répétées. Recompose pour appliquer la règle photo unique.');
 }finally{restoring=bad.length>0;setBusy(false);preview(0)}}
async function initProjects(){setBusy(true);try{projectDb=await openProjects();const list=await dbOp('readonly',s=>s.getAll());let last=null;try{last=localStorage.getItem('reel-lab-last-project')}catch(_){}const p=list.find(x=>x.id===last)||list.sort((a,b)=>b.updated-a.updated)[0];if(p)await restoreProject(p);else{projectId=newId();restoring=false;await saveProject(true);await projectList();try{localStorage.setItem('reel-lab-last-project',projectId)}catch(_){}}try{await navigator.storage?.persist?.()}catch(_){}}catch(e){restoring=false;projectStatus('Stockage local indisponible : '+e.message)}finally{setBusy(false)}}
async function switchProject(id){if(state.busy||!projectDb||id===projectId)return;pause();if(!restoring&&await saveProject()===false){$('projectSelect').value=projectId;return}const p=await dbOp('readonly',s=>s.get(id));if(p)await restoreProject(p)}
async function createProject(){if(state.busy||!projectDb)return;pause();if(!restoring&&await saveProject()===false)return;const name=prompt('Nom du nouveau projet','Nouveau Réel');if(!name?.trim())return;const p={id:newId(),name:name.trim().slice(0,80),updated:Date.now(),settings:{visualTemplate:'mixed'},assets:[],shots:[]};await dbOp('readwrite',s=>s.put(p));await restoreProject(p)}
async function deleteProject(){if(state.busy||!projectDb||!projectId||!confirm('Supprimer ce projet local et ses médias importés ?'))return;pause();clearTimeout(saveTimer);await saveChain;await dbOp('readwrite',s=>s.delete(projectId));const list=await dbOp('readonly',s=>s.getAll());if(list.length)await restoreProject(list.sort((a,b)=>b.updated-a.updated)[0]);else{const p={id:newId(),name:'Mon Réel',updated:Date.now(),assets:[],shots:[]};await dbOp('readwrite',s=>s.put(p));await restoreProject(p)}}
function projectError(e){projectStatus('Projet : '+(e.message||e))}

$('add').onclick=$('emptyAdd').onclick=()=>$('files').click();$('files').onchange=e=>{const f=Array.from(e.target.files);e.target.value='';importFiles(f)};$('addVideo').onclick=()=>$('videoFiles').click();$('videoFiles').onchange=e=>{const f=Array.from(e.target.files);e.target.value='';importFiles(f,true)};$('play').onclick=play;$('seek').oninput=e=>{pause();preview(+e.target.value)};
function recompose(){pause();composeProject();state.selected=state.clips.length?0:-1;render();preview(0);if(state.clips.length&&Math.abs(total()-state.target)>.15)status(`Durée réelle ${total().toFixed(1)} s : durée adaptée aux médias disponibles, sans répéter les photos.`);else status('Montage recomposé · '+state.clips.length+' plans · aucune photo répétée.');}document.querySelectorAll('#styles button').forEach(b=>b.onclick=()=>{state.style=b.dataset.style;recompose()});document.querySelectorAll('#durations button').forEach(b=>b.onclick=()=>{state.target=+b.dataset.duration;recompose()});document.querySelectorAll('#quality button').forEach(b=>b.onclick=()=>{state.quality=+b.dataset.quality;updateButtons();markSave()});$('addMusic').onclick=()=>$('musicFile').click();$('musicFile').onchange=e=>{const f=e.target.files[0];e.target.value='';importMusic(f)};$('removeMusic').onclick=()=>{pause();music=null;recompose()};$('listenMusic').onclick=audition;$('musicOffset').onchange=e=>changeMusicOffset(e.target.value);$('musicOffsetNumber').onchange=e=>changeMusicOffset(e.target.value);$('beatDensity').onchange=recompose;$('visualTemplate').onchange=recompose;$('musicBpm').onchange=e=>{if(!music)return;music.bpm=clamp(+e.target.value||120,50,220);music.manual=true;recompose()};$('musicPhase').onchange=e=>{if(!music)return;music.phase=clamp(+e.target.value||0,0,2);music.manual=true;recompose()};$('generate').onclick=recompose;$('variation').onclick=()=>{state.variation++;recompose()};$('grade').onchange=$('harmony').onchange=()=>{pause();markSave();preview(state.position)};$('titleStyle').onchange=$('openingPosition').onchange=()=>{pause();markSave();preview(Math.min(total(),.5))};$('routeAdd').onclick=()=>$('routeFile').click();$('routeFile').onchange=e=>{const f=e.target.files[0];e.target.value='';importRoute(f)};$('routeInsert').onclick=insertRoute;$('routeApply').onclick=()=>{const c=state.clips[state.selected];if(!state.busy&&routeData&&c&&!c.routeCard){setRouteMode(c,'overlay');$('clipEditor').open=true;$('clipEditor').scrollIntoView({block:'nearest',behavior:'smooth'})}};$('routeRemove').onclick=removeRoute;$('reelTitle').oninput=$('reelSubtitle').oninput=()=>{pause();markSave();preview(Math.min(total(),.5))};$('transition').onchange=$('motion').onchange=()=>{pause();markSave();preview(state.position)};$('export').onclick=exportReel;$('cancel').onclick=()=>{state.token++;if(recorder&&recorder.state!=='inactive')recorder.stop();state.clips.forEach(c=>{if(c.type==='video')c.el.pause()});$('exportText').textContent='Annulation…'};$('share').onclick=async()=>{if(!state.result)return;try{await navigator.share({files:[state.result],title:'Mon Réel'});status('Partage terminé.')}catch(e){if(e.name!=='AbortError')status('Partage indisponible. Utilise Télécharger.')}};document.addEventListener('visibilitychange',()=>{if(document.hidden){if(state.busy&&!$('exportOverlay').hidden){$('cancel').click();status('Export annulé : la page a été masquée.')}else if(state.playing||musicAudition)pause()}});$('support').textContent=mime()?.includes('mp4')?'MP4 détecté · export en temps réel à 30 images/s (cible).':mime()?'WebM uniquement sur ce navigateur · test, non destiné à Instagram.':'Export non pris en charge dans ce navigateur.';$('chrono').onchange=markSave;$('projectSelect').onchange=e=>switchProject(e.target.value).catch(projectError);$('newProject').onclick=()=>createProject().catch(projectError);$('deleteProject').onclick=()=>deleteProject().catch(projectError);$('projectName').onchange=e=>{projectName=e.target.value.trim().slice(0,80)||'Mon Réel';markSave();saveProject().then(projectList).catch(projectError)};$('saveProject').onclick=()=>saveProject(true).then(projectList).catch(projectError);window.addEventListener('pagehide',()=>saveProject());document.addEventListener('visibilitychange',()=>{if(document.hidden)saveProject()});render();preview(0);initProjects();if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
