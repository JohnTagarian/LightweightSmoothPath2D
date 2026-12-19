# SmoothPath2D browser simulator

## User decisions

Open the project on GitHub Pages, edit C++, press Run and see the robot move. Team members can also drag waypoints and copy the resulting code. No installation, account or compilation service. The teaching goal is to connect each command to motion before trying hardware.

## Approaches

A local g++ server simplifies compilation but requires a running service. A static viewer with prebuilt trajectories cannot run user logic. The user chose browser compilation for portability, accepting that the compiler must download on first use.

## Proposed experience

    Examples | Run (Ctrl+Enter) | Stop | Reset | Compare
    C++ editor + diagnostics   | XY grid, draggable points, trail, goal
    Console + telemetry        | velocity graph and playback timeline

Open directly on the editable (0,0) via (1,1) to (2,5) example with radius 1 m and max speed 1 m/s. Preload tools while editing. Queue Run during loading and show download, compile and execution states with retry. Run resets simulated time and starts playback automatically. Pause, step, seek and change playback rate independently of simulation. Compare overlays a pinned previous run aligned by simulated time. Show velocity vector, progress, done, goal tolerance and distance to goal. Distinguish waypoint guides from measured trace. Show yaw only when supplied.

Offer syntax highlighting, library completions, source line errors and serial output. Dragging updates numeric literals only in unambiguous supported follow/moveTo calls. Preview edits, allow undo and rerun. For computed or ambiguous points explain why dragging is disabled and preserve source. Provide all eight examples from examples/ with a geometry view and console for BasicUsage. Keep the original sketches available.

## Proposed implementation and boundaries

First prove Clang and LLD built for WebAssembly with a compatible WASI C++ sysroot can compile and link an edited sketch on a static project subpath. Prebuild src/ with the same toolchain. Bundle licensed assets locally, verify Pages size constraints, use relative paths and versioned caches. Avoid reliance on cross-origin isolation. Measure cold load, warm Run latency and memory in Chromium and Firefox. Target warm playback within two seconds on a reference laptop. Report measured results and revisit tooling if infeasible.

Use disposable workers for compilation and execution. Expose only virtual files, deterministic time, bounded output and trace imports to guest code. Cap memory, exit on traps, terminate workers on Stop or wall timeout and preserve edits. Keep UI responsive on infinite loops. No hardware, arbitrary Arduino libraries or physical traction model.

Provide a short sketch wrapper with SmoothPath imports, odomX/Y, driveWorld and default loop calling path.update then integrating world velocity at 10 ms intervals. Full sketch mode uses explicit setup and loop, virtual Arduino clock, Serial and math helpers. Advance time once per tick. Instrument existing examples to sample their own simulated state without integrating twice. Record timestamped positions, commands and events. End on explicit finish or a configurable horizon (default 30 s), preserving multi-stage commands across done.

## Acceptance

Build and deploy static assets via Pages workflow. Test a clean browser under the repository prefix without any compiler API. Change radius, add a conditional redirect and verify each changes the trace. Compare all eight examples against native C++ runs at matching ticks within documented float tolerances. Check compile errors, infinite loop recovery, replay, dragging and source preservation. Record toolchain versions and loading measurements before release. Editor library, rendering library and compiler distribution remain engineering choices subject to the feasibility test.

## Custom loop contract

In short mode, defining loop() replaces only the default loop. The same odomX, odomY and driveWorld(vx, vy) remain available. The last velocity submitted each tick is integrated exactly once after loop returns, with zero as the default each tick. Sample odometry automatically. Full sketches owning their physics call simTrace(x, y, vx, vy) after updating position, optionally supplying yaw. This records state only. Provide adapters for bundled examples. For code without samples show console output and a trace hint. Mark unavailable telemetry fields as unknown.
