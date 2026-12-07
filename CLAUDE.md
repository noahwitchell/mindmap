# Mind Map — notes for Claude

- Owner: Noah. Mindly-style mind map phone web app (name not final). Core idea: **automatic layout only** —
  nothing is placed by hand, so maps never get sloppy. Views: Focus (one idea in the middle, children in a
  ring, grandchildren as dots), Whole map (radial tree), Outline (indented list, same data), PDF export.
- No build step, no frameworks, no npm deps. ES modules served statically (same setup as Coffea/EveryDay).
  - `js/model.js` tree data + branch colors (each main branch = one hue, deeper levels = lighter shades)
  - `js/layout.js` focus + whole-map layouts
  - `js/app.js` screens, animated renderer (rAF easing, DOM bubbles + SVG lines), gestures, edit sheet, outline
  - `js/print.js` PDF = print layout (page 1 whole map SVG, then each branch: diagram if 3+ children, numbered outline + notes)
- Gestures: tap child = focus it; tap center = edit; hold = edit; hold+drag onto a bubble or breadcrumb = move;
  pinch/drag = look around; double-tap background = fit. Return in the edit sheet adds the next idea.
- Saved in localStorage `mindmap.v1` (per origin — moving hosts loses maps unless exported).
- Steady interface: controls hold size/position; disable, don't remove.
- Dev server: launch.json "mindmap", port 5197 bound to 0.0.0.0 (phone on same Wi-Fi: http://<mac LAN IP>:5197).
- PDF check: `tools/pdf_test.html` + headless Chrome `--print-to-pdf`. Icons: `zsh tools/render_icons.sh`.
- Started 2026-12-06. Public repo github.com/noahwitchell/mindmap, GitHub Pages from main (push = deploy):
  https://noahwitchell.github.io/mindmap/ . Bump CACHE in sw.js when shipping.
