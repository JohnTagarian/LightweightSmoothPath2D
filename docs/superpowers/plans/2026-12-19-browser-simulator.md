# Browser simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Edit real C++ on GitHub Pages and immediately see SmoothPath motion.

**Architecture:** A static build packages a pinned compiler and library objects. Disposable browser workers produce deterministic traces for independent playback.

**Tech Stack:** Clang/LLD WASM, WASI, TypeScript, Vite, CodeMirror 6, Canvas, Playwright.

**Spec:** docs/superpowers/specs/2026-12-19-browser-simulator-design.md

## Global Constraints

No backend, external compilation, hardware access or cross-origin isolation. Use project-relative assets and the checkout's actual src/ files. Use 10 ms steps, default 30 s horizon, configurable duration, all eight examples and Chromium plus Firefox. Run commands from simulator/ after creating it. Each task begins with the named failing test, ends by rerunning it green and committing only the listed files.

## Review Focus

- Broken cold downloads must retry without losing source.
- Stop during execution must prevent stale results after another Run.
- A temporary done between stages must preserve later motion.
- Computed points and comments must survive visual edits.
- Two runs of different lengths must share a clock without extrapolation.

### Task 1 — Prove static C++ compilation

Files: package.json, package-lock.json, vite.config.ts, playwright.config.ts, index.html, tools/bundle.mjs, compiler.ts, tests/compiler.spec.ts.

- [ ] Scaffold Vite and Playwright with base /LightweightSmoothPath2D/. Run npx playwright test compiler and confirm missing compiler. Test two edited programs printing distinct values from SmoothPath and a syntax error on user line 3.
- [ ] Evaluate binji/wasm-clang first. Verify redistribution licenses, pin exact revision and hashes, package notices, sysroot, clang, lld and memfs. Precompile both src/*.cpp with matching ABI. Verify file sizes and WebAssembly memory limits before proceeding.
- [ ] Implement compile(source:string):Promise<Uint8Array> with virtual headers, linked library objects and #line mapping. Exercise actual output in a worker. Reject compiler failure with diagnostics.
- [ ] Test queued Run, failed download then retry, and a second load using versioned local cache. Measure cold and warm timings. Stop and resolve any incompatible toolchain before building UI.

### Task 2 — Execute and verify sketches

Files: worker.ts, runtime.ts, shim/Arduino.h, shim/runner.cpp, tools/examples.mjs, tests/runtime.spec.ts, tests/native.cpp.

- [ ] Run npx playwright test runtime. Require default curve completion within 0.02 m of (2,5), custom conditional redirection and a successful run after stopping an infinite loop.
- [ ] Implement run(source:string, mode:'short'|'full', seconds:number, signal:AbortSignal):Promise<Trace>. Trace contains console text and samples {ms,x,y,vx,vy,yaw?,progress?,done?}. Use per-run IDs, bounded logs, finite memory, worker termination on abort or timeout, and ignore late results.
- [ ] Inject default setup environment and optional loop fallback via weak linkage. Reset command each tick and integrate once. Implement simTrace, virtual clock and Serial for full sketches. Preserve unknown fields and console-only results.
- [ ] Generate adapters from examples/*/*.ino preserving originals. Compare native and WASM traces at identical ticks with 1 mm position tolerance, event timing within one tick, geometry and serial checks for BasicUsage. Assert CurvedPath reaches the semicircle after earlier done events and RobotTemplate exposes yaw.

### Task 3 — Editor and playback

Files: main.ts, editor.ts, plot.ts, styles.css, index.html, tests/ui.spec.ts.

- [ ] Run npx playwright test ui. Assert Ctrl+Enter starts playback, changing radius changes the trajectory, and seeking restores the same sample.
- [ ] Connect run to CodeMirror with C++ highlighting, completions, example selector, default curve, loading states, inline errors, console, trace hint, retry, stop and reset.
- [ ] Implement render(trace:Trace, ms:number, pinned?:Trace):void with equal-scale XY axes, guides, trail, velocity, optional yaw, tolerance, distance, progress, done, speed graph and BasicUsage geometry. Support pause, step, seek and rate changes. Clamp shorter pinned traces to final sample.
- [ ] Implement previewMove(source:string,index:number,x:number,y:number):string|null using syntax ranges for literal moveTo/follow coordinates. Test undo, unchanged comments, refusal of ambiguous expressions, rerun after acceptance and unequal-length overlays.

### Task 4 — Release checks

Files: ../.github/workflows/simulator.yml, ../README.md, tests/pages.spec.ts.

- [ ] Run npx playwright test pages against the production build under the repository prefix. Fail on missing assets or any remote compilation request.
- [ ] Configure Pages artifact build with npm ci, native comparison and both browser suites before deployment. Restrict publishing to approved release refs, never PR code.
- [ ] Document measured cold download, peak memory where available, versions, reference laptop and warm Run time against the two-second target. Include local preview instructions and custom loop contract.
- [ ] Verify published URL in a clean browser after publication, including edited C++ and recovery after errors. Report local and deployed results separately.
