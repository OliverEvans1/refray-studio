# REFRAY Procedural B

The reference is commit `230f5b05543bab890546f5a5d2c26a3aa06ccd52`. The regular site and its independent diagnostic modes live there. The experimental scene requires no GLB or Three.js transmission target. All primary views share one indexed UV sphere (128 × 80, 20,224 triangles), the original controller and the original HDR environment. The six small spheres reuse one 40 × 28 mesh. Fusion keeps the original reversible seven-body field, neck easing and intersection code, using the same optical shader as the procedural mesh.

## Build and isolation

- Run `npm ci` in the reference checkout and the procedural checkout. Build the reference with `npm run build:pages`.
- From the reference root run `node <procedural-checkout>/comparison/build.mjs original`. This compiles the original scene with the comparison driver into `dist/procedural/compare/original`. The reference checkout must have the original scene.
- From the procedural checkout run `node node_modules/typescript/bin/tsc -p comparison`, `node node_modules/typescript/bin/tsc --noEmit`, then `node comparison/build.mjs b`. Copy the resulting `dist/procedural` subtree into the reference dist, preserving `compare/original`.
- Set the same VITE_BASE_PATH for all builds, ending with a slash. Serve the combined dist. Public project resources are shared with the root. No production source modules are loaded by the comparison shell until a stage is requested.
- The standalone experiment is at `procedural/`. Add `?perf=1` for the opt-in frame, section, draw call and input diagnostics. The original graphics toggles are inapplicable to this material. Use `procedural/compare/` for the controlled benchmark and synchronized visual inspection.

## Comparison

Visual inspection drives two full-size viewports from one input clock, including when one side is hidden. Use the divider or Side by side. The Tools slider seeks exact scene coordinates from 0 to 7, with scroll computed by inverting the original ScrollTimeline. Use the standalone page for forms, video interaction and ordinary scrolling. The benchmark destroys both inspection contexts, then measures one newly created renderer at a time. Avoid changing orientation or switching tabs. Pick 60 s or 5 min for complete forward/reverse passes. Export JSON includes the raw intervals, 5 s stability windows, per-section totals, resource timings and GPU timer samples when supported. A 15 s run covers only forward travel.

The benchmark drives uncapped RAF with a 3 s warmup. The actual website retains its 60 Hz pacing. CPU duration measures JS submission inside scene.render. GPU duration samples one in five frames asynchronously using EXT_disjoint_timer_query_webgl2. Invalid/disjoint timers return null. Passes count scene renders plus auxiliary render-target binds, excluding driver resolves. Resource Timing totals can include repeated responses and cached items. First frame includes loading, compilation and the next RAF, not physical display latency. GPU and scroll timings are not end-to-end measurements.

## Reproduce the visual audit

With Python, Playwright Chromium, imageio-ffmpeg, numpy and opencv-python installed, run `python comparison/capture.py original`, then `python comparison/capture.py b`, then `python comparison/diff.py`. Each capture accepts a second argument with the full comparison URL ending in a slash (default localhost port 4174). Capture uses time steps of 100 ms in the engine, native scroll positions and exact progress. CSS transitions are disabled for reproducible screenshots. The separate reversal series uses 33.333 ms steps and the live smoothing function. The paired MP4s are 10 fps inspection sequences. View motion at native speed in Compare. Tests save files under output/migration.

The HTML form needs a server at /api/contact. WhatsApp requires VITE_REFRAY_WHATSAPP_NUMBER. No delivery credentials or external messaging are included in this experiment.
