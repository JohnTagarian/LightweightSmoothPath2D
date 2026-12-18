# SmoothPath2D playground

[Open the simulator](https://irap-foundation.github.io/LightweightSmoothPath2D/). Press **Run** or **Ctrl+Enter**. The compiler and the sketch run locally in the browser. Allow about 60 MB for the first toolchain download. Cache availability depends on the browser.

## Try the first curve

Run the initial sketch, pause near the first waypoint and press **Compare**. Change the corner radius from 1 to 0.1 m and run again. The orange trace is the previous run. Scrub the timeline to compare both robots at the same time. A rounded path cuts inside the waypoint.

Drag a point in a single literal `moveTo` or `follow` command and choose **Apply & run**. Use **Undo** to revert the edit. Computed and multi-command paths should be edited in C++. Copy your edits before reloading the page.

## Short C++

Define a global `SmoothPath path` and `setup()`. The default loop updates the path at 100 Hz and finishes on arrival. Here is a custom loop that redirects after one second.

```cpp
SmoothPath path(1.0f);

void setup() {
  path.moveTo({4, 0});
}

void loop() {
  if (millis() == 1000) path.moveTo({1, 2});
  Command c = path.update(odomX, odomY);
  driveWorld(c.vx, c.vy);
  if (c.done) simFinish();
}
```

The last velocity in a tick is integrated once over 10 ms, in metres per second in world coordinates. A missing command means zero velocity. The model assumes perfect tracking and omits slip, sensor noise and motor dynamics.

## Full sketch

Choose any of the eight examples. The seven motion examples include an editable trace call added to the original sketch. BasicUsage prints geometry and speed and draws a static arc. Full mode calls setup once and loop at time zero and each 10 ms tick. Set **Horizon** to 1–60 seconds. Call `simFinish()` to end early. Full sketches own their integration.

```cpp
float x = 0;
void setup() { Serial.begin(115200); }
void loop() {
  if (millis()) x += 0.01f;
  simTrace(x, 0, 1, 0);
  if (millis() >= 2000) simFinish();
}
```

The optional arguments to `simTrace(x,y,vx,vy,yaw,progress,done,&path)` supply radians, fractional progress, completion and live goal information. Use `NAN` for unavailable floating-point fields and -1 for unknown completion. Remove simulation hooks and supply real odometry and drive functions before using a robot.

The browser compiles C++14 with a small Arduino compatibility layer for Serial, PI, millis and micros. Hardware APIs, external Arduino libraries, blocking delays and background interrupts are outside the simulator. Stop cancels a run. A worker has 60 seconds of wall time, 32 MiB of guest linear memory and 8 MiB of output including trace data. Compiler memory is separate. The console displays up to 65,536 characters.

## Build and test

Use Node 24, npm and g++ on Linux. Run from the repository root.

```sh
cd simulator
npm ci
npm run prepare:compiler
npm run dev
```

Open http://localhost:5173/LightweightSmoothPath2D/ on the default Vite port. Repeat `npm run prepare:compiler` after changing library headers or sources. The script verifies SHA-256 hashes of [wasm-clang](https://github.com/binji/wasm-clang/tree/648c4a89997a351eef75cdaec3ef5b89d4937dec) and precompiles both library translation units. It writes generated assets under `public/toolchain/`. The production build includes upstream notices there and frontend licenses in `third-party-licenses.md`.

```sh
npx playwright install --with-deps chromium firefox
npx tsc
npm run build
npm test
```

Playwright exercises the production build under the project URL prefix. Separate tests use local Vite servers to exercise compiler and runtime interfaces, checking native traces within 1 mm and completion times within one tick. The Pages workflow publishes the tested dist directory from main and the approved PR #1 branch. Pull request events run verification only.

## Local measurements

One headless session per browser on a Ryzen 7 5700U with loopback HTTP, using the first curve followed by two edited runs. First load includes navigation, a fresh browser cache and compilation. Peak PSS sums sampled browser processes, including the browser itself. Network download times on Pages will vary.

| Browser | First trace | Edited runs | Peak PSS |
|---|---:|---:|---:|
| Chromium 161.0.8219.4 | 2.127 s | 488 / 464 ms | 559 MiB |
| Firefox 162.0.1 | 5.871 s | 701 / 749 ms | 1,037 MiB |
