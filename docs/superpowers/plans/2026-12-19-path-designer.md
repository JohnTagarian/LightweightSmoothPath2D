# Visual Path Designer implementation plan

One contiguous selection generates one reusable SmoothPath object. The firmware owns command timing, odometry, drive and sequencing. Preserve the original Code editor, examples and playback.

- [x] Model and generator. Validate segment continuity, limits and names. Compile generated declarations and commands against src/.
- [x] Interactive plot. Add points, drag, select and distinguish excluded segments. Use selected start for simulation only.
- [x] Configuration. Edit motion settings and variable name, generate and copy independent declaration and command snippets.
- [x] Integration. Keep drafts separate and run selected paths through the shared WASM worker. Check both browsers, native code, previous functionality and prepare Pages delivery through PR #1.
