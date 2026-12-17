import './styles.css';
import { createController, demoHand, handConnections } from './gestures.js';
import { sampleStrokes } from './example.js';

const byId = (id) => document.getElementById(id);
const canvas = byId('drawing');
const ctx = canvas.getContext('2d');
const preview = byId('preview');
const previewCtx = preview.getContext('2d');
const video = byId('video');
const controller = createController();

let strokes = structuredClone(sampleStrokes);
let currentStroke = null, cursor = null, color = '#4d55a8', width = 5;
let mode = 'demo', animation = 0, generation = 0, modelPromise;
let pointerId = null, keyboardDrawing = false, demoPlaying = false;
let videoUrl = null, stream = null;

function status(message) { byId('status').textContent = message; }

function renderCanvas(includeCursor = true) {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0,0,w,h);
  ctx.fillStyle = '#deded7';
  for (let x = 16; x < w; x += 22) for (let y = 16; y < h; y += 22) {
    ctx.beginPath(); ctx.arc(x,y,1,0,Math.PI*2); ctx.fill();
  }
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    ctx.strokeStyle = stroke.color; ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const start = stroke.points[0];
    ctx.beginPath(); ctx.moveTo(start.x*w,start.y*h);
    if (stroke.points.length === 1) {
      ctx.arc(start.x*w,start.y*h,stroke.width/2,0,Math.PI*2); ctx.fill();
    } else {
      for (const p of stroke.points.slice(1)) ctx.lineTo(p.x*w,p.y*h);
      ctx.stroke();
    }
  }
  if (includeCursor && cursor) {
    ctx.strokeStyle = '#5962c7'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cursor.x*w,cursor.y*h,11,0,Math.PI*2); ctx.stroke();
    ctx.fillStyle = '#5962c7'; ctx.beginPath(); ctx.arc(cursor.x*w,cursor.y*h,2.5,0,Math.PI*2); ctx.fill();
  }
  byId('stroke-count').textContent = `${strokes.length} ${strokes.length===1?'stroke':'strokes'}`;
  byId('undo').disabled = !strokes.length;
  byId('clear').disabled = !strokes.length;
}

function start(point, ink = color, weight = width) {
  currentStroke = {color: ink, width: weight, points: [point]};
  strokes.push(currentStroke);
}
function move(point) { if (currentStroke) currentStroke.points.push(point); }
function end() { currentStroke = null; keyboardDrawing = false; }
function undo() { end(); strokes.pop(); renderCanvas(); }

function renderPreview(landmarks, source, mirror = false, synthetic = false) {
  const w = preview.width, h = preview.height;
  previewCtx.fillStyle = '#242a38'; previewCtx.fillRect(0,0,w,h);
  let rect = {x:0,y:0,w,h};
  if (source?.videoWidth) {
    const scale = Math.min(w/source.videoWidth,h/source.videoHeight);
    const rw = source.videoWidth*scale, rh = source.videoHeight*scale;
    rect = {x:(w-rw)/2,y:(h-rh)/2,w:rw,h:rh};
    previewCtx.save();
    if (mirror) { previewCtx.translate(w,0); previewCtx.scale(-1,1); }
    previewCtx.drawImage(source,rect.x,rect.y,rw,rh);
    previewCtx.restore();
    previewCtx.fillStyle = '#12172433'; previewCtx.fillRect(0,0,w,h);
  } else {
    previewCtx.strokeStyle='#3a4151'; previewCtx.lineWidth=1;
    for(let x=0;x<w;x+=40){previewCtx.beginPath();previewCtx.moveTo(x,0);previewCtx.lineTo(x,h);previewCtx.stroke();}
    for(let y=0;y<h;y+=40){previewCtx.beginPath();previewCtx.moveTo(0,y);previewCtx.lineTo(w,y);previewCtx.stroke();}
  }
  if (!landmarks?.length) return;
  let normalized = landmarks;
  if (synthetic) {
    // Center and enlarge the schematic, preserving its proportions.
    const origin = landmarks[8];
    normalized = landmarks.map(p => ({x:.46+(p.x-origin.x)*2.7,y:.27+(p.y-origin.y)*2.7}));
  }
  const pixel = p => ({x:rect.x+(mirror?1-p.x:p.x)*rect.w,y:rect.y+p.y*rect.h});
  previewCtx.lineWidth=3; previewCtx.strokeStyle='#a6adff';
  for(const [a,b] of handConnections){const p=pixel(normalized[a]),q=pixel(normalized[b]);previewCtx.beginPath();previewCtx.moveTo(p.x,p.y);previewCtx.lineTo(q.x,q.y);previewCtx.stroke();}
  for(const [i,p] of normalized.entries()){
    const pt=pixel(p);previewCtx.fillStyle=(i===4||i===8)?'#f5a58c':'#ebebff';previewCtx.beginPath();previewCtx.arc(pt.x,pt.y,(i===4||i===8)?7:4.5,0,Math.PI*2);previewCtx.fill();
  }
  if(synthetic){previewCtx.fillStyle='#c2c9d8';previewCtx.font='14px monospace';previewCtx.fillText('SYNTHETIC LANDMARKS',22,28);previewCtx.fillText('21 POINTS',22,h-22);}
}

function showGesture(state, landmarks, fps) {
  const labels = {draw:'Pinch',hover:'Hover',undo:'Two fingers',absent:'No hand'};
  const symbols = {draw:'◎',hover:'↖',undo:'Ⅱ',absent:'–'};
  byId('gesture-name').textContent = labels[state.kind];
  byId('gesture-symbol').textContent = symbols[state.kind];
  byId('pinch-meter').style.width = `${Math.min(100,(state.pinch ?? 0)*100)}%`;
  byId('pinch-value').textContent = state.pinch == null ? '—' : `${state.pinch.toFixed(2)}× palm`;
  byId('landmarks').textContent = `${landmarks?.length ?? 0} / 21`;
  byId('fps').textContent = fps;
  if (state.kind === 'undo' && state.progress > 0) byId('gesture-symbol').textContent = `${Math.round(100*state.progress)}%`;
}

function handleHand(landmarks, timestamp, options, ink, weight) {
  const state = controller.update(landmarks,timestamp,options);
  cursor = state.point;
  if(state.action==='start') start(state.point,ink,weight);
  if(state.action==='move') move(state.point);
  if(state.action==='end') end();
  if(state.action==='undo') undo();
  renderCanvas();
  return state;
}

function releaseVideo() {
  if(stream) stream.getTracks().forEach(track=>track.stop());
  stream=null;
  video.pause(); video.srcObject=null; video.removeAttribute('src'); video.load();
  if(videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl=null;
}
function stopInput() {
  generation += 1;
  cancelAnimationFrame(animation); animation=0; demoPlaying=false;
  end(); controller.reset(); cursor=null;
  releaseVideo();
}
function selectMode(next) {
  mode=next;
  for(const [id,kind] of [['demo','demo'],['camera','camera'],['video-button','video']]) byId(id).setAttribute('aria-pressed',String(next===kind));
  byId('mode-badge').textContent = next==='demo'?'SYNTHETIC DEMO':next==='camera'?'LIVE CAMERA':'LOCAL VIDEO';
  byId('play-demo').hidden=next!=='demo';
  byId('stop-input').hidden=next==='demo';
  byId('play-demo').textContent='▶  Replay guided demo';
}
function readyDemo(message='Example sketch from synthetic landmarks. Replay to see the gesture engine in action.') {
  stopInput(); selectMode('demo');
  const pose=demoHand(.5,.45,'draw');
  const state=controller.update(pose,performance.now());
  controller.reset();
  renderPreview(pose,null,false,true); showGesture(state,pose,'Sample'); renderCanvas(); status(message);
}

function replay() {
  if(demoPlaying){readyDemo('Replay paused. Continue drawing with the pointer or replay again.'); return;}
  stopInput(); selectMode('demo'); demoPlaying=true; strokes=[];
  byId('play-demo').textContent='■  Stop replay'; status('Playing a synthetic landmark sequence through the same gesture controller.');
  let started=null, index=0, lastFrame=-1;
  // Hold pinch at each starting point to allow debounce, then release between strokes.
  const sequence=[];
  for(const stroke of sampleStrokes){
    const first=stroke.points[0], last=stroke.points.at(-1);
    for(let j=0;j<3;j++) sequence.push({pose:demoHand(first.x,first.y,'hover'),stroke});
    for(let j=0;j<4;j++) sequence.push({pose:demoHand(first.x,first.y,'draw'),stroke});
    for(const point of stroke.points) sequence.push({pose:demoHand(point.x,point.y,'draw'),stroke});
    for(let j=0;j<3;j++) sequence.push({pose:demoHand(last.x,last.y,'hover'),stroke});
  }
  const loop=now=>{
    started??=now;
    const target=Math.min(sequence.length,Math.floor((now-started)/22)+1);
    while(index<target){
      const frame=sequence[index];
      const result=handleHand(frame.pose,started+index*22,{},frame.stroke.color,frame.stroke.width);
      if(index!==lastFrame){renderPreview(frame.pose,null,false,true);showGesture(result,frame.pose,'Sample');lastFrame=index;}
      index++;
    }
    if(index<sequence.length) animation=requestAnimationFrame(loop);
    else readyDemo('Replay complete. Your sketch is ready to export or edit.');
  };
  animation=requestAnimationFrame(loop);
}

const wasm='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const model='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
async function loadModel() {
  if(!modelPromise) modelPromise=(async()=>{
    const {FilesetResolver,HandLandmarker}=await import('@mediapipe/tasks-vision');
    const files=await FilesetResolver.forVisionTasks(wasm);
    return HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:model,delegate:'CPU'},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.55,minHandPresenceConfidence:.55,minTrackingConfidence:.5});
  })().catch(error=>{modelPromise=null;throw error;});
  return modelPromise;
}

async function startVideo(source, file) {
  stopInput(); selectMode(source);
  const token=generation;
  status('Preparing local input…');
  renderPreview(null); showGesture({kind:'absent'},null,'—');
  try {
    if(source==='camera') {
      if(!navigator.mediaDevices?.getUserMedia) throw new Error('Camera tracking requires HTTPS or localhost.');
      const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
      if(token!==generation){acquired.getTracks().forEach(track=>track.stop());return;}
      stream=acquired; video.srcObject=stream;
    } else {
      videoUrl=URL.createObjectURL(file); video.src=videoUrl;
    }
    await video.play();
    if(token!==generation)return;
    status('Loading the Hand Landmarker model. The initial download may take a moment.');
    const detector=await loadModel();
    if(token!==generation)return;
    let lastTime=-1,previous=0,fps=0;
    status(source==='camera'?'Tracking locally. Pinch to draw; two fingers held to undo.':'Analyzing your local video. Drawing follows the hands in each decoded frame.');
    const loop=now=>{
      if(token!==generation)return;
      if(video.ended){readyDemo('Video complete. Export your sketch or try another input.'); return;}
      try {
        if(video.readyState>=2 && video.currentTime!==lastTime){
          lastTime=video.currentTime;
          const result=detector.detectForVideo(video,now);
          const landmarks=result.landmarks[0]??[];
          const mirror=source==='camera';
          const state=handleHand(landmarks,now,{mirror,aspect:video.videoWidth/video.videoHeight});
          renderPreview(landmarks,video,mirror);
          if(previous){const instant=1000/(now-previous);fps=fps?fps*.8+instant*.2:instant;}
          previous=now;
          showGesture(state,landmarks,fps?`${fps.toFixed(1)} fps`:'—');
        }
        animation=requestAnimationFrame(loop);
      } catch(error){readyDemo(`Tracking stopped: ${error.message}. The guided demo is still available.`);}
    };
    animation=requestAnimationFrame(loop);
  } catch(error) {
    if(token!==generation)return;
    readyDemo(error.name==='NotAllowedError'?'Camera permission was denied. Try a local video or the guided demo.':`Unable to start tracking: ${error.message}. Try the demo or reconnect and retry.`);
  }
}

function pointerPoint(event){const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(event.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(event.clientY-r.top)/r.height))};}
canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0||pointerId!==null)return;
  if(mode!=='demo'||demoPlaying) readyDemo('Manual drawing selected.');
  pointerId=event.pointerId;canvas.setPointerCapture(event.pointerId);cursor=pointerPoint(event);start(cursor);renderCanvas();
});
canvas.addEventListener('pointermove',event=>{if(event.pointerId!==pointerId)return;cursor=pointerPoint(event);move(cursor);renderCanvas();});
const finishPointer=event=>{if(event.pointerId!==pointerId)return;pointerId=null;end();cursor=null;renderCanvas();};
canvas.addEventListener('pointerup',finishPointer);canvas.addEventListener('pointercancel',finishPointer);canvas.addEventListener('lostpointercapture',finishPointer);
canvas.addEventListener('keydown',event=>{
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Escape'].includes(event.key))return;
  event.preventDefault();
  if(mode!=='demo'||demoPlaying) readyDemo('Keyboard drawing selected.');
  cursor??={x:.5,y:.5};
  if(event.key==='Enter'){if(keyboardDrawing)end();else{start(cursor);keyboardDrawing=true;}}
  else if(event.key==='Escape'){end();cursor=null;}
  else{const step=event.shiftKey ? .028 : .008;const d={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[event.key];cursor={x:Math.min(1,Math.max(0,cursor.x+d[0])),y:Math.min(1,Math.max(0,cursor.y+d[1]))};if(keyboardDrawing)move(cursor);}
  renderCanvas();
});
canvas.addEventListener('blur',()=>{if(keyboardDrawing){end();cursor=null;renderCanvas();}});
document.querySelectorAll('.swatch').forEach(button=>button.addEventListener('click',()=>{color=button.dataset.color;document.querySelectorAll('.swatch').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});}));
byId('ink-width').addEventListener('input',event=>{width=Number(event.target.value);byId('width-value').textContent=`${width} px`;});
byId('undo').addEventListener('click',()=>{if(mode!=='demo'||demoPlaying)readyDemo('Tracking stopped for manual editing.');undo();});
byId('clear').addEventListener('click',()=>{if(mode!=='demo'||demoPlaying)readyDemo('Tracking stopped for manual editing.');end();strokes=[];cursor=null;renderCanvas();});
byId('download').addEventListener('click',()=>{renderCanvas(false);canvas.toBlob(blob=>{if(blob){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='gesture-desk-sketch.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}});renderCanvas();});
byId('camera').addEventListener('click',()=>startVideo('camera'));
byId('video-button').addEventListener('click',()=>byId('video-file').click());
byId('video-file').addEventListener('change',event=>{const file=event.target.files[0];if(file)startVideo('video',file);event.target.value='';});
byId('demo').addEventListener('click',()=>readyDemo('Guided demo ready. Replay the sample or draw manually.'));
byId('play-demo').addEventListener('click',replay);
byId('stop-input').addEventListener('click',()=>readyDemo('Tracking stopped. Your sketch is preserved.'));
window.addEventListener('pagehide',stopInput);
readyDemo();
