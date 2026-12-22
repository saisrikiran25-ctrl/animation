# A Single Photon

A ~2-minute, cut-free, looping journey through the universe, told by one particle of light.
Star core → solar system → Pillars-of-Creation nebula → merging stars & kilonova → black hole →
the tesseract beyond the horizon → a new star is born → back to the core.

## Run

```
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (deploy anywhere)
```

## Controls
- **Autoplay** — the film starts the moment the page loads. Browsers block sound until a gesture, so click, press a key or tap the speaker icon to unlock the score (headphones recommended)
- **Scroll / drag** — shuttle through time (forwards and backwards)
- **Space** pause · **← →** ±10 s · **M** mute · **F** fullscreen · **L** letterbox
- Move the mouse: a small gravity lens follows the cursor and the camera drifts with you

## Dev helpers
- `?t=120` start at 120 s · `?q=0.7` render scale
- `window.__film.t = 205` jump in the console

## Layout
- `src/path.js` camera path (keyframes, black-hole orbit)
- `src/volumes.js` nebula, star-interior plasma, black hole geodesic ray-tracer, tesseract
- `src/bodies.js` sun, planets, rings · `src/merger.js` binary + kilonova · `src/sky.js` stars
- `src/post.js` composite, anamorphic streaks, grade · `src/audio.js` generative score

## Image credits
- Pillars of Creation: NASA, ESA, Hubble Heritage Team (STScI/AURA), public domain
- Earth: NASA Blue Marble Next Generation, public domain
- Milky Way panorama: ESO / S. Brunier (CC BY 4.0)
- Jupiter: NASA/JPL Cassini cylindrical map (PIA07782), public domain
- Mars: NASA/USGS Viking MDIM 2.1 color mosaic, public domain
- Sun: NASA SDO/HMI continuum image, public domain
- Black hole, Mercury, Venus, Saturn and rings, Uranus, Neptune, the Moon, merger, tesseract: generated live in shaders

## Credits
- Milky Way panorama: ESO / S. Brunier, CC BY 4.0.
- Pillars of Creation: NASA / ESA / Hubble. Earth, Mars, Jupiter imagery: NASA (public domain).
