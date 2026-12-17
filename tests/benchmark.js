import { demoHand } from './fixture.js';
import { classifyGesture, createController } from '../src/gestures.js';

// Fixed jitter fixture; camera landmark accuracy requires a separate real dataset.
const frames = [];
let seed = 2048;
function noise() { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; }
for (let i=0; i<800; i++) {
  const draw = i%80>=15 && i%80<61;
  const pose = demoHand(.45,.45,draw?'draw':'hover');
  const palm = Math.hypot(pose[9].x-pose[0].x,pose[9].y-pose[0].y);
  const gap = draw ? .21+(noise()-.5)*.22 : .53+(noise()-.5)*.22;
  pose[4] = {x:pose[8].x + gap*palm, y:pose[8].y};
  frames.push({pose,expected:draw,ts:i*33});
}
const candidate = createController();
function evaluate(name, classify) {
  let errors = 0, penDowns = 0, last = false;
  for(const frame of frames){const actual=classify(frame);if(actual!==frame.expected)errors++;if(actual&&!last)penDowns++;last=actual;}
  return {strategy:name,wrongFrames:errors,penDowns,expectedPenDowns:10,accuracy:((1-errors/frames.length)*100).toFixed(2)+'%'};
}
console.table([
  evaluate('Instant 0.27 threshold',f=>classifyGesture(f.pose).kind==='draw'),
  evaluate('Debounce + hysteresis',f=>Boolean(candidate.update(f.pose,f.ts).drawing)),
]);
