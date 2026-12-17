import { test, expect } from '@playwright/test';

test('sample workspace, drawing, keyboard, replay, export and camera denial', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.clearPermissions();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Draw in the air.' })).toBeVisible();
  await expect(page.locator('#landmarks')).toHaveText('21 / 21');
  await expect(page.locator('#stroke-count')).toHaveText('1 stroke');
  await page.getByRole('button', {name:'Pause recording'}).click();
  await expect(page.locator('#mode-badge')).toHaveText('RECORDED');

  const canvas = page.locator('#drawing');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.locator('#stroke-count')).toHaveText('0 strokes');
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x+100,bounds.y+100);
  await page.mouse.down();
  await page.mouse.move(bounds.x+220,bounds.y+160,{steps:12});
  await page.mouse.up();
  await expect(page.locator('#stroke-count')).toHaveText('1 stroke');
  await canvas.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await expect(page.locator('#stroke-count')).toHaveText('2 strokes');
  await page.getByRole('button', { name: 'Undo last stroke' }).click();
  await expect(page.locator('#stroke-count')).toHaveText('1 stroke');
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'Export'}).click();
  expect((await download).suggestedFilename()).toBe('gesture-desk-sketch.png');
  await page.getByRole('button',{name:'Replay recording'}).click();
  await expect(page.locator('#status')).toContainText('Tracing the index');
  await expect(page.locator('#stroke-count')).toHaveText('1 stroke',{timeout:2500});
  await page.getByRole('button',{name:'Pause recording'}).click();
  await expect(page.locator('#status')).toContainText('Recording paused');
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:()=>Promise.reject(new DOMException('Denied','NotAllowedError')),configurable:true});
  });
  await page.getByRole('button',{name:'Camera',exact:true}).click();
  await expect(page.locator('#status')).toContainText('Camera permission was denied');
  await expect(page.locator('#mode-badge')).toHaveText('RECORDED');
  expect(errors).toEqual([]);
});

test('small-screen layout fits the viewport', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.locator('#drawing')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('opt-in model smoke: load MediaPipe and process a fake camera stream', async ({ page, context }) => {
  test.skip(!process.env.GESTURE_MODEL_SMOKE, 'Requires live access to model and WASM downloads');
  test.setTimeout(90000);
  await context.grantPermissions(['camera']);
  await page.goto('/');
  await page.getByRole('button',{name:'Camera',exact:true}).click();
  await expect(page.locator('#status')).toContainText('Tracking locally',{timeout:70000});
  await expect(page.locator('#fps')).toContainText('fps',{timeout:12000});
  await page.getByRole('button',{name:'Stop tracking'}).click();
  await expect(page.locator('#status')).toContainText('Tracking stopped');
  expect(await page.locator('#video').evaluate(element=>element.srcObject)).toBeNull();
  await page.locator('#video-file').setInputFiles('public/hand.webm');
  await expect(page.locator('#mode-badge')).toHaveText('LOCAL VIDEO');
  await expect(page.locator('#landmarks')).toHaveText('21 / 21');
  await page.getByRole('button',{name:'Stop tracking'}).click();
});

test('reduced motion shows a tracked frame, then plays through the full recording', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/');
  await expect(page.locator('#landmarks')).toHaveText('21 / 21');
  await expect(page.locator('#fps')).toHaveText('24 fps');
  expect(await page.locator('#recording').evaluate(v => v.paused)).toBe(true);
  await page.screenshot({ path: 'screenshot.png' });
  await page.getByRole('button', {name:'Replay recording'}).click();
  await expect(page.locator('#status')).toContainText('Trace complete', {timeout:15000});
  await expect(page.locator('#stroke-count')).toHaveText('1 stroke');
  await expect(page.locator('#landmarks')).toHaveText('21 / 21');
});
