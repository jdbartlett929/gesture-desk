import { demoHand } from './fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGesture, createController } from '../src/gestures.js';

function hand(kind = 'hover', x = 0.5, y = 0.4) {
  return demoHand(x, y, kind);
}

test('recognizes pinch, hover and two-finger undo poses', () => {
  assert.equal(classifyGesture(hand('draw')).kind, 'draw');
  assert.equal(classifyGesture(hand('hover')).kind, 'hover');
  assert.equal(classifyGesture(hand('undo')).kind, 'undo');
  assert.equal(classifyGesture([]).kind, 'absent');
});

test('pinch has separate engage and release thresholds', () => {
  const landmarks = hand('draw');
  const palm = Math.hypot(landmarks[9].x - landmarks[0].x, landmarks[9].y - landmarks[0].y);
  landmarks[4] = { x: landmarks[8].x + palm * 0.33, y: landmarks[8].y };
  assert.notEqual(classifyGesture(landmarks).kind, 'draw');
  assert.equal(classifyGesture(landmarks, { active: true }).kind, 'draw');
});

test('debounces pinch, smooths cursor, and closes stroke after tracking loss', () => {
  const controller = createController();
  assert.equal(controller.update(hand('draw'), 0).action, null);
  assert.equal(controller.update(hand('draw'), 80).action, 'start');
  const next = controller.update(hand('draw', 0.8), 100);
  assert.equal(next.action, 'move');
  assert.ok(next.point.x > 0.5 && next.point.x < 0.8);
  assert.equal(controller.update([], 180).action, 'end');
  assert.equal(controller.update([], 200).action, null);
});

test('undo triggers once for a held pose and rearms only after release', () => {
  const controller = createController();
  assert.equal(controller.update(hand('undo'), 0).action, null);
  assert.equal(controller.update(hand('undo'), 700).action, 'undo');
  assert.equal(controller.update(hand('undo'), 1400).action, null);
  controller.update(hand('hover'), 1500);
  controller.update(hand('undo'), 1600);
  assert.equal(controller.update(hand('undo'), 2300).action, 'undo');
});

test('normalizes camera coordinate aspect and mirrors cursor independently', () => {
  const result = classifyGesture(hand('draw', 0.7, 0.3), { mirror: true });
  assert.ok(Math.abs(result.point.x - 0.3) < 0.0001);
  assert.equal(result.point.y, 0.3);
  assert.equal(classifyGesture(new Array(21).fill({ x: 0, y: 0 })).kind, 'absent');
});
