# GestureDesk

Draw on a browser canvas with your hand, using camera or uploaded video. MediaPipe estimates 21 hand landmarks locally. A separate gesture controller interprets the landmarks into pen movement and undo commands. The demo traces a real index fingertip through nine seconds of recorded video. You can watch without camera access or a model download.

[Live workspace](https://jdbartlett929.github.io/gesture-desk/)

![GestureDesk tracking a hand in recorded footage](screenshot.png)

## Recorded demo

The sample comes from [Alphabets – Ghanaian Sign Language](https://commons.wikimedia.org/wiki/File:Alphabets_-_Ghanaian_Sign_Language.webm) by Uprising Man, released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The excerpt starts at 8.5 seconds. I cropped it around the hand, resized it and removed the audio.

MediaPipe Hand Landmarker returned 21 points on all 216 frames. The app matches each frame to its saved coordinates by presentation time and traces the index fingertip continuously. The gesture label describes finger geometry only. The app does not interpret sign language. Camera and file inputs use live inference and only draw during a pinch.

To regenerate the coordinates after local setup, install Playwright Chromium and run `node scripts/track.js`. The script runs the same browser model as the live inputs. The clip was prepared from the original WebM with this command.

```sh
ffmpeg -ss 8.5 -t 9 -i original.webm -an -vf "fps=24,crop=1024:640:224:136,scale=640:400" -c:v libvpx-vp9 -crf 28 -b:v 0 -row-mt 1 -speed 4 public/hand.webm
```

## Run locally

Requires Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Open the localhost address printed by Vite. The camera requires a secure context (localhost or HTTPS) and browser permission. Select Camera or Video file to activate the MediaPipe model. Its model and WebAssembly runtime are downloaded from public storage/CDN on first use, and no video or image data is uploaded. Stop tracking to close the camera stream or video input. No API key is needed.

## Interface

- Pinch thumb and index finger to draw. Release to hover and start a new stroke.
- Hold index and middle fingers extended with ring and little fingers folded for 650 ms to undo one stroke. Release the pose to rearm.
- Use a mouse, touch, or keyboard to edit the same canvas. Arrow keys move the keyboard cursor, Shift accelerates it, Enter toggles drawing and Escape ends a stroke.
- Change ink and width, undo or clear the sketch, and export the artwork as a PNG.

## Design

```text
Webcam / local video → MediaPipe Hand Landmarker
                                  ↓ 21 normalized coordinates
                             Gesture classifier → Temporal controller
                                  ↓                  ↓
                            Hand skeleton       Canvas stroke model
                                                    ↓
                                              PNG export
```

The classifier divides distances by palm length and corrects for video aspect ratio. Separate pinch engage/release thresholds reduce flicker. A 65 ms debounce prevents brief poses from starting strokes. The controller applies exponential cursor smoothing, handles tracking loss, and uses a latch for undo. The UI processes new video frames only, displays measured processing frame rate, and stops obsolete tracking loops on input changes. The detector processes one hand on-device through the CPU WebAssembly runtime.

The project uses Vite, JavaScript, HTML Canvas, MediaPipe Tasks Vision, Node's built-in test runner and Playwright. Relative production asset paths support a free GitHub Pages deployment. The [MediaPipe Hand Landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) documents the upstream model and SDK.

## Experiments and verification

```sh
npm test
npm run benchmark
npm run build
npx playwright install chromium
npm run test:e2e
```

The benchmark follows a fixed, seeded 800-frame synthetic landmark fixture and compares an instant pinch threshold with the temporal controller. It evaluates state mismatches and pen-down events while keeping the same input sequence.

| Strategy | Wrong drawing-state frames | Pen-down events (10 expected) |
| --- | ---: | ---: |
| Instant threshold | 97/800 | 86 |
| Debounce + hysteresis | 26/800 | 10 |

These results test gesture logic on constructed noisy coordinates. They do not measure real-world landmark detection accuracy. The optional browser model smoke test runs the detector on a simulated camera stream and a local upload of the recorded clip. Run it with `GESTURE_MODEL_SMOKE=1` set in your environment. It requires model and WebAssembly download access. For the locally installed Chrome browser, set `GESTURE_CHROME` to its executable path.

Model quality and responsiveness depend on lighting, camera angle, occlusion and hardware. The gesture controller uses geometric rules. External model assets may be unavailable offline. Mouse, keyboard and the demo still work without them.
