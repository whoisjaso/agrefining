# Owner Sale Metal Pieces

The pieces that turn on the What Is It? page of `/owner`. Every shape is modelled in `render.py`: comfort-fit bands, a linked chain, hoops, a molar crown, a fork and spoon, a cast and stamped bar, tied wire, scrap and casting grain. Scrap and grain are poured with rigid-body physics so they rest the way loose metal does. Nothing is imported.

Use a virtual environment outside the repository, with Python 3.13:

```sh
uv venv --python 3.13 /tmp/bl
uv pip install --python /tmp/bl/bin/python bpy numpy pillow
AG_FONT=/path/to/manrope-bold.ttf /tmp/bl/bin/python assets-src/3d/render.py /tmp/frames
/tmp/bl/bin/python assets-src/3d/pack.py /tmp/frames src/owner/pieces
```

`bpy` is Blender as a Python module (5.3.1 was used). `AG_FONT` is the typeface stamped into the bars: a static bold cut of `assets/fonts/manrope-latin-wght.woff2` with overlaps removed. Without it Blender uses its own font.

The full set is 1,104 frames, about an hour on four cores. Finished frames are skipped, so a stopped run picks up where it left off. Add `--first` for the first view only, or `--only gold-ring silver-bar` for some of the set. Run two processes with different `--only` lists to use every core.

Each sheet holds 48 views in row order, eight across and six down, 384 pixels each, with the contact shadow baked in. The separate still is the first view: the purity screen preloads only the stills for its metal. The words on the bars are illustrative and have nothing to do with pricing.

Then run `npm run build` and `npm run test:owner`. For pictures of every piece: `node tests/owner-browser.mjs --only ipad-wide --shots /tmp/ag-shots`.
