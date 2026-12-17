import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';

// The bundled clip was transcoded to a constant 24 fps. Decode the middle of
// each frame interval so a seek cannot land on the previous frame boundary.
const server = await createServer({ server: { host: '127.0.0.1', port: 4186 } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.GESTURE_CHROME });
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const data = await page.evaluate(async () => {
    const { loadModel } = await import('/src/model.js');
    const detector = await loadModel();
    const video = document.createElement('video');
    video.src = '/hand.webm';
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = () => reject(new Error('Cannot decode hand.webm'));
    });
    const fps = 24, frames = [];
    for (let i = 0; i < Math.round(video.duration * fps); i++) {
      await new Promise(resolve => {
        video.onseeked = resolve;
        video.currentTime = (i + 0.5) / fps;
      });
      const hand = detector.detectForVideo(video, i * 1000 / fps).landmarks[0] ?? [];
      frames.push(hand.map(({x, y}) => ({ x: +x.toFixed(5), y: +y.toFixed(5) })));
    }
    detector.close();
    return { fps, frames };
  });
  console.log('Frames with a hand:', data.frames.filter(f => f.length).length, '/', data.frames.length);
  await writeFile('src/hand.json', JSON.stringify(data) + '\n');
} finally {
  await browser.close();
  await server.close();
}
