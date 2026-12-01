# Bloomwind · 御风山谷

A painterly valley flight experience, reimagined as a **pure WebGL2 website**.
Based on the visual language of the *Bloomwind* desktop game (a Godot 4 scenic-flight title), rebuilt from scratch in Three.js for instant, dependency-free play in the browser.

**Live:** https://chenbenkong.github.io/bloomwind-web/

## Why a rewrite instead of a WASM port

The original is a ~186 MB Godot 4 installer with a packed game archive. Exporting it to WebAssembly would preserve exact game logic but ship a huge download and run slower in a browser — the opposite of the goal. This project deliberately re-creates the *look and feel* with a purpose-built GPU pipeline that is:

- **Small** — ~128 KB gzipped JS plus a handful of optimized WebP paintings extracted from the original game (2 MB → ~210 KB each).
- **Fast** — everything is generated on the GPU; grass, trees, rocks are GPU-instanced (up to 22k blades in one draw call).
- **Adaptive** — a built-in quality controller watches FPS and scales instance counts and render resolution automatically.

## Features

- Original Bloomwind title/valley paintings extracted from the installer, optimized to WebP and used as the menu parallax and in-world sky band
- Color palettes ported from the original Godot shaders (valley_ground / valley_grass / sky / valley_water): the exact artist-tuned meadow greens, clay/sandy earth, blue-violet mountains, snow peaks, sky gradient and depth-graded water
- The original's ground-mask texture drives real terrain coloring (grass coverage + pink/lilac flower speckles)
- The original's grass wind model (directional bend + two-frequency flutter + gust lime brightening)
- The game's 1024² painted data texture is decoded to a compact height field and blended into terrain elevation, so the valley layout follows original asset data rather than pure noise
- Procedural painterly terrain with value-noise height field, two-tone lighting and distance haze
- GPU-instanced grass with per-blade wind sway (vertex shader)
- Instanced trees and low-poly rocks scattered on the exact terrain height field
- Animated water shader with ripples and fresnel reflections
- Procedural sky dome with sun glow and layered fbm clouds
- Flight controls: mouse-drag look, WASD move, Q/E climb, Shift boost, wheel throttle
- Four quality levels plus automatic adaptation; HUD with live FPS/speed/altitude
- Touch controls for mobile; responsive UI from 360px to 1920px

## Development

```bash
npm install
npm run dev      # local dev server
npm run build    # typecheck + production build to dist/
npm run preview  # serve dist locally
```

## Deployment

GitHub Pages via `.github/workflows/deploy.yml` on every push to `main`.