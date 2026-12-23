"""python pack.py FRAMES src/owner/pieces  (needs Pillow and numpy)

Turns each folder of 48 frames into one 8 by 6 WebP sheet plus a sharper still of the first view.
"""
from pathlib import Path
from PIL import Image
import numpy as np, sys

source, dest = map(Path, sys.argv[1:3])
only = set(sys.argv[3:])
dest.mkdir(exist_ok=True, parents=True)
SIZE = 384
ramp = np.clip(np.minimum(np.arange(SIZE), np.arange(SIZE)[::-1]) / (SIZE * .03), 0, 1)
fade = np.minimum.outer(ramp, ramp)                      # the soft shadow never ends on a hard line

# The grade for a cream page: gamma, contrast, then a tint, one set per metal or piece.
GRADE = {
    "gold": (.72, .45, (1.07, .99, .82)),
    "silver": (1.05, .75, (1, 1, 1)),
    "silver-bar": (.60, .60, (1.03, 1.03, 1.03)),         # broad faces need the lift, small bright shapes do not
    "silver-ring": (.70, .60, (1.02, 1.02, 1.02)),
    "platinum": (.72, .55, (1, 1, 1.01)),
    "palladium": (.78, .50, (1, .995, .985)),
}

def frame(path):
    im = np.array(Image.open(path).convert("RGBA")).astype(float)
    assert im.shape == (SIZE, SIZE, 4), (path, im.shape)
    alpha = im[..., 3]
    assert not (np.concatenate([alpha[0], alpha[-1], alpha[:, 0], alpha[:, -1]]) > 200).any(), f"{path} is cut off"
    gamma, contrast, tint = GRADE.get(path.parent.name) or GRADE[path.parent.name.split("-")[0]]
    x = (im[..., :3] / 255) ** gamma
    x += contrast * (x * x * (3 - 2 * x) - x)
    im[..., :3] = np.clip(x * tint, 0, 1) * 255
    im[..., 3] = alpha * fade
    im[im[..., 3] < 3] = 0
    return Image.fromarray(im.round().astype("uint8"), "RGBA")

for folder in sorted(source.iterdir()):
    if (only and folder.name not in only) or not (folder / "047.png").exists(): continue
    sheet = Image.new("RGBA", (8 * SIZE, 6 * SIZE))
    for i in range(48):
        f = frame(folder / f"{i:03d}.png"); sheet.paste(f, (SIZE * (i % 8), SIZE * (i // 8)))
        if not i: f.save(dest / f"{folder.name}-still.webp", quality=90, method=6)
    target = dest / f"{folder.name}.webp"
    sheet.save(target, quality=80, alpha_quality=80, method=6)
    print(folder.name, target.stat().st_size, flush=True)
