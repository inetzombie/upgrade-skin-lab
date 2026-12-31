# UpGrade Skin Lab

A live, editable browser sandbox for a shapeshifting mascot whose body is a **shape mask** filled per pixel by a **generative fill rule**, never one flat color. Built to experiment with skins and to find the cheapest way to render them on a low-end Android phone.

Static site, no build step, no dependencies. Open `index.html` from any static host.

## Features

- **Shapes (masks):** face (sphere with two glowing oval eyes), puddle, wire/tendril, paperclip, blob, and a draw-your-own mask (finger or mouse, with eraser). Pick shape A and shape B and blend them with the morph slider (signed-distance-field blending), or let it auto-morph. Size slider with a pixel-count readout.
- **Fill rules:** copper liquid metal, rainbow obsidian sheen, Cherenkov glow, seeded hash-noise static, bit-ops / bytebeat patterns, data-driven bytes mapped to a palette, ASCII text word-wrapped inside the silhouette, falling sand with per-grain color jitter (grains pour and settle when the shape changes), and Conway's Game of Life inside the mask.
- **Data sources:** seeded ones and zeros, hex bytes of a short Bitcoin white paper excerpt, the first 10,001 digits of pi (computed on load), the page's own source code, any local file (read with FileReader, never uploaded), or pasted text. A data-offset slider shifts the dataset.
- **Live code editor:** edit the JavaScript `fill(x, y, t, i, data, rnd)` used by Canvas2D and low-res, or the GLSL `fill(p, t, i)` used by WebGL. Hot reload on edit; compile and runtime errors are shown and the last working version keeps rendering.
- **Efficiency lab:** FPS, ms/frame, pixels/frame, mask pixels; backend switch (Canvas2D ImageData, WebGL fragment shader, low-res + nearest-neighbor upscale with pixel scale 1–8); frame cap 15/30/60; benchmark button that times every fill on every backend for about 2 seconds each and fills a results table (saved in the browser, copyable).

## Backends

| Backend | How it works |
|---|---|
| Canvas2D | CPU loop over pixels writing an `ImageData` buffer, then blit |
| WebGL | Mask, data and state uploaded as textures; fragment shader colors each pixel. Game of Life runs on the GPU via ping-pong framebuffers. Falls back to WebGL1 if WebGL2 is missing |
| Low-res | Canvas2D at 1/N resolution, nearest-neighbor upscaled |

## License

MIT, Copyright (c) 2026 der_zuhalter
