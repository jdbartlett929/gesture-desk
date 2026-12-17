import { loadModel } from './model.js';
import './styles.css';
import { createController, classifyGesture, handConnections } from './gestures.js';
import sample from './hand.json';

const byId = (id) => document.getElementById(id);
const canvas = byId('drawing');
const ctx = canvas.getContext('2d');
const preview = byId('preview');
const previewCtx = preview.getContext('2d');
const video = byId('video');
const recording = byId('recording');
let recordingFrame = null, frameCallback;
const controller = createController();

let strokes = [];
let currentStroke = null, cursor = null, color = '#4d55a8', width = 5;
let mode = 'demo', animation = 0, generation = 0;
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
  if (includeCursor && recordingFrame !== null) {
    renderPreview(recordingFrame, recording, false, ctx);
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

function renderPreview(landmarks, source, mirror = false, target = previewCtx) {
  const { width:w, height:h } = target.canvas;
  target.fillStyle = '#242a38'; target.fillRect(0,0,w,h);
  let rect = {x:0,y:0,w,h};
  if (source?.videoWidth) {
    const scale = Math.min(w/source.videoWidth,h/source.videoHeight);
    const rw = source.videoWidth*scale, rh = source.videoHeight*scale;
    rect = {x:(w-rw)/2,y:(h-rh)/2,w:rw,h:rh};
    target.save();
    if (mirror) { target.translate(w,0); target.scale(-1,1); }
    target.drawImage(source,rect.x,rect.y,rw,rh);
    target.restore();
    target.fillStyle = '#12172433'; target.fillRect(0,0,w,h);
  } else {
    target.strokeStyle='#3a4151'; target.lineWidth=1;
    for(let x=0;x<w;x+=40){target.beginPath();target.moveTo(x,0);target.lineTo(x,h);target.stroke();}
    for(let y=0;y<h;y+=40){target.beginPath();target.moveTo(0,y);target.lineTo(w,y);target.stroke();}
  }
  if (!landmarks?.length) return;
  const pixel = p => ({x:rect.x+(mirror?1-p.x:p.x)*rect.w,y:rect.y+p.y*rect.h});
  target.lineWidth=3; target.strokeStyle='#b9caff';
  target.save();
  target.shadowColor='#101628'; target.shadowBlur=4;
  for(const [a,b] of handConnections){const p=pixel(landmarks[a]),q=pixel(landmarks[b]);target.beginPath();target.moveTo(p.x,p.y);target.lineTo(q.x,q.y);target.stroke();}
  for(const [i,p] of landmarks.entries()){
    const pt=pixel(p);target.fillStyle=(i===4||i===8)?'#f5a58c':'#ebebff';target.beginPath();target.arc(pt.x,pt.y,(i===4||i===8)?7:4.5,0,Math.PI*2);target.fill();
  }
  target.restore();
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
  recording.pause();
  recording.cancelVideoFrameCallback?.(frameCallback);
  recordingFrame=null;
  byId('study').textContent='Untitled study';
  end(); controller.reset(); cursor=null;
  releaseVideo(); renderCanvas();
}
function selectMode(next) {
  mode=next;
  for(const [id,kind] of [['demo','demo'],['camera','camera'],['video-button','video']]) byId(id).setAttribute('aria-pressed',String(next===kind));
  byId('mode-badge').textContent = next==='demo'?'RECORDED':next==='camera'?'LIVE CAMERA':'LOCAL VIDEO';
  byId('play-demo').hidden=next!=='demo';
  byId('stop-input').hidden=next==='demo';
  byId('play-demo').textContent='▶  Replay recording';
}
function readyDemo(message) {
  stopInput(); selectMode('demo');
  showGesture({kind:'absent'},null,'—');
  renderPreview(null); status(message);
}

function replay(still = false) {
  if (demoPlaying) {
    recording.pause();
    demoPlaying=false;
    byId('play-demo').textContent='▶  Replay recording';
    status('Recording paused. Export the trace or draw on the canvas.');
    return;
  }
  stopInput(); selectMode('demo');
  const token = generation;
  let last = -1;
  // Advance by presentation time, including all skipped points in the trace.
  function present(time) {
    const index = Math.min(sample.frames.length - 1, Math.round(time * sample.fps));
    if (index <= last) return;
    if (last === -1) {
      strokes=[];
      byId('study').textContent='Fingertip trace';
    }
    while (last < index) {
      const tip = sample.frames[++last][8];
      if (!tip) end();
      else if (currentStroke) move(tip);
      else start(tip);
      cursor = tip;
    }
    recordingFrame=sample.frames[index];
    renderCanvas();
    renderPreview(recordingFrame);
    showGesture(classifyGesture(recordingFrame,{aspect:recording.videoWidth/recording.videoHeight}),
      recordingFrame, sample.fps+' fps');
  }
  function next() {
    if (token !== generation || !demoPlaying) return;
    if (recording.requestVideoFrameCallback) {
      frameCallback=recording.requestVideoFrameCallback((_, frame)=>{
        if (token !== generation || !demoPlaying) return;
        present(frame.mediaTime);
        next();
      });
    } else {
      if (recording.readyState >= 2 && !recording.seeking) present(recording.currentTime);
      animation=requestAnimationFrame(next);
    }
  }
  recording.onended=()=>{
    if (token !== generation) return;
    present(recording.duration);
    demoPlaying=false; end();
    byId('play-demo').textContent='▶  Replay recording';
    status('Trace complete. Export the ink or draw on the canvas.');
  };
  recording.onseeked=()=>{
    if (token === generation && still) present(recording.currentTime);
  };
  recording.onerror=()=>{
    if (token === generation) readyDemo('Recording unavailable. Draw manually or choose a different input.');
  };
  recording.currentTime=still ? 1.5 : 0;
  status('Tracing the index fingertip from recorded MediaPipe landmarks. Camera and video use pinch to draw.');
  if (still) return;
  demoPlaying=true;
  byId('play-demo').textContent='Ⅱ  Pause recording';
  recording.play().then(next).catch(()=>{
    if (token === generation && demoPlaying) { demoPlaying=false; replay(true); }
  });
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
    if(source==='camera') await video.play();
    if(token!==generation)return;
    status('Loading the Hand Landmarker model. The initial download may take a moment.');
    const detector=await loadModel();
    if(token!==generation)return;
    if(source==='video') await video.play();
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
      } catch(error){readyDemo(`Tracking stopped: ${error.message}. The recording is still available.`);}
    };
    animation=requestAnimationFrame(loop);
  } catch(error) {
    if(token!==generation)return;
    readyDemo(error.name==='NotAllowedError'?'Camera permission was denied. Try a local video or the recording.':`Unable to start tracking: ${error.message}. Try the demo or reconnect and retry.`);
  }
}

function pointerPoint(event){const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(event.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(event.clientY-r.top)/r.height))};}
canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0||pointerId!==null)return;
  if(mode!=='demo'||demoPlaying||recordingFrame) readyDemo('Manual drawing selected.');
  pointerId=event.pointerId;canvas.setPointerCapture(event.pointerId);cursor=pointerPoint(event);start(cursor);renderCanvas();
});
canvas.addEventListener('pointermove',event=>{if(event.pointerId!==pointerId)return;cursor=pointerPoint(event);move(cursor);renderCanvas();});
const finishPointer=event=>{if(event.pointerId!==pointerId)return;pointerId=null;end();cursor=null;renderCanvas();};
canvas.addEventListener('pointerup',finishPointer);canvas.addEventListener('pointercancel',finishPointer);canvas.addEventListener('lostpointercapture',finishPointer);
canvas.addEventListener('keydown',event=>{
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Escape'].includes(event.key))return;
  event.preventDefault();
  if(mode!=='demo'||demoPlaying||recordingFrame) readyDemo('Keyboard drawing selected.');
  cursor??={x:.5,y:.5};
  if(event.key==='Enter'){if(keyboardDrawing)end();else{start(cursor);keyboardDrawing=true;}}
  else if(event.key==='Escape'){end();cursor=null;}
  else{const step=event.shiftKey ? .028 : .008;const d={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[event.key];cursor={x:Math.min(1,Math.max(0,cursor.x+d[0])),y:Math.min(1,Math.max(0,cursor.y+d[1]))};if(keyboardDrawing)move(cursor);}
  renderCanvas();
});
canvas.addEventListener('blur',()=>{if(keyboardDrawing){end();cursor=null;renderCanvas();}});
document.querySelectorAll('.swatch').forEach(button=>button.addEventListener('click',()=>{color=button.dataset.color;document.querySelectorAll('.swatch').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});}));
byId('ink-width').addEventListener('input',event=>{width=Number(event.target.value);byId('width-value').textContent=`${width} px`;});
byId('undo').addEventListener('click',()=>{if(mode!=='demo'||demoPlaying||recordingFrame)readyDemo('Tracking stopped for manual editing.');undo();});
byId('clear').addEventListener('click',()=>{if(mode!=='demo'||demoPlaying||recordingFrame)readyDemo('Tracking stopped for manual editing.');end();strokes=[];cursor=null;renderCanvas();});
byId('download').addEventListener('click',()=>{renderCanvas(false);canvas.toBlob(blob=>{if(blob){const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='gesture-desk-sketch.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}});renderCanvas();});
byId('camera').addEventListener('click',()=>startVideo('camera'));
byId('video-button').addEventListener('click',()=>byId('video-file').click());
byId('video-file').addEventListener('change',event=>{const file=event.target.files[0];if(file)startVideo('video',file);event.target.value='';});
byId('demo').addEventListener('click',()=>{ if(!demoPlaying) replay(); });
byId('play-demo').addEventListener('click',()=>replay());
byId('stop-input').addEventListener('click',()=>readyDemo('Tracking stopped. Your sketch is preserved.'));
window.addEventListener('pagehide',stopInput);
replay(matchMedia('(prefers-reduced-motion: reduce)').matches);
