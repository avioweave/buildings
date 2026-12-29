# Credits

- **three.js** (MIT, © 2010–2024 three.js authors) — vendored for the demo in `docs/vendor/` (`three.module.min.js`
  r170, `OrbitControls.js`, `RoomEnvironment.js`); licence in `docs/vendor/three-LICENSE`. The library itself only
  peer-depends on `three`.
- **Textures:** none are downloaded. Every material (brick, lap siding, vinyl, board-and-batten, stucco, block,
  stone, metal panel, shingle siding, concrete, asphalt shingles, standing seam, slate, clay tile, membrane, wood
  shake, corrugated metal, paint, dark metal, pavement, grass, asphalt, wood boards, fiber cement) is painted in code
  at start-up by [`src/textures.js`](../src/textures.js) (value noise + Sobel normals). No CC0 or other third-party
  image assets are used, so there is nothing else to credit and the texture download size is zero.
- **Research sources** for the style bands are listed in [ERAS.md](ERAS.md).
- No brand logos, trademarks or readable business names are drawn: signs are plain lit panels, flags are plain bands.
