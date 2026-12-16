# Owner Sale Turntables

Run from the repository root with Blender 4.3 and Python 3 with Pillow.

```sh
blender -b --python-exit-code 1 -P assets-src/3d/render.py -- /tmp/ag-frames
python assets-src/3d/pack.py /tmp/ag-frames src/owner/pieces
```

Use a fresh frames directory. Append subject names such as `ring chain` to the Blender command for a partial rebuild. The scene, softbox environment, geometry and metallic finishes are generated in memory. The bar stamps are illustrative and independent of sale pricing.

Each transparent WebP sheet holds 48 views in row order, eight across and six down. Each view is 288 pixels square. The separate first view lets the purity screen preload just the small stills for its metal. Reduced motion loads a sheet only on interaction.

Run `npm run build` and `npm run test:owner` with CHROME_PATH set to Chromium. To capture all combinations, run `node tests/owner-browser.mjs --only ipad-wide --shots /tmp/ag-shots`.
