const clamp = (value) => Math.min(1, Math.max(0, value));
const distance = (a, b, aspect = 1) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

export const handConnections = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],
  [13,17],[0,17],[17,18],[18,19],[19,20],
];

export function classifyGesture(landmarks, { active = false, mirror = false, aspect = 1 } = {}) {
  if (!landmarks || landmarks.length !== 21 || landmarks.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) {
    return { kind: 'absent', point: null, pinch: null };
  }
  const palm = distance(landmarks[0], landmarks[9], aspect);
  if (palm < 0.008) return { kind: 'absent', point: null, pinch: null };
  const pinch = distance(landmarks[4], landmarks[8], aspect) / palm;
  const tip = landmarks[8];
  const point = { x: clamp(mirror ? 1 - tip.x : tip.x), y: clamp(tip.y) };
  const extended = (finger) => distance(landmarks[finger], landmarks[0], aspect) > distance(landmarks[finger - 2], landmarks[0], aspect) * 1.13;
  let kind = 'hover';
  if (pinch < (active ? 0.42 : 0.27)) kind = 'draw';
  else if (extended(8) && extended(12) && !extended(16) && !extended(20)) kind = 'undo';
  return { kind, point, pinch };
}

export function createController() {
  let drawing, candidateAt, undoAt, undoLatched, filtered;
  const reset = () => {
    drawing = false;
    candidateAt = null;
    undoAt = null;
    undoLatched = false;
    filtered = null;
  };
  reset();
  return {
    reset,
    update(landmarks, now, options) {
      const result = classifyGesture(landmarks, { ...options, active: drawing });
      if (!result.point) {
        const action = drawing ? 'end' : null;
        reset();
        return { ...result, action };
      }
      filtered = filtered ? {
        x: filtered.x + (result.point.x - filtered.x) * 0.45,
        y: filtered.y + (result.point.y - filtered.y) * 0.45,
      } : result.point;
      let action = null;
      let progress = 0;
      if (result.kind === 'draw') {
        candidateAt ??= now;
        if (drawing) action = 'move';
        else if (now - candidateAt >= 65) {
          drawing = true;
          action = 'start';
        }
      } else {
        candidateAt = null;
        if (drawing) action = 'end';
        drawing = false;
      }
      if (result.kind === 'undo') {
        undoAt ??= now;
        progress = Math.min(1, (now - undoAt) / 650);
        if (!action && progress === 1 && !undoLatched) {
          action = 'undo';
          undoLatched = true;
        }
      } else {
        undoAt = null;
        undoLatched = false;
      }
      return { ...result, point: filtered, action, drawing, progress };
    },
  };
}

// Original synthetic 21-point hand fixture for the guided replay and tests.
export function demoHand(x, y, kind = 'hover') {
  const folded = kind === 'undo';
  const offsets = [
    [0.015,0.19],[-0.035,0.15],[-0.060,0.105],[-0.055,0.045],kind === 'draw' ? [-0.007,0.009] : [-0.083,0.025],
    [0,0.09],[0,0.05],[0,0.025],[0,0],
    [0.035,0.08],[0.041,0.032],[0.043,-0.002],[0.044,-0.035],
    [0.066,0.09],[0.071,0.05],folded ? [0.065,0.085] : [0.074,0.02],folded ? [0.06,0.105] : [0.075,-0.012],
    [0.09,0.11],[0.10,0.08],folded ? [0.092,0.12] : [0.103,0.05],folded ? [0.085,0.135] : [0.103,0.025],
  ];
  return offsets.map(([dx,dy]) => ({ x: x + dx, y: y + dy, z: 0 }));
}
