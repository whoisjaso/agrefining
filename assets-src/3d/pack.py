"""python pack.py /tmp/frames src/owner/pieces (requires Pillow)."""
from pathlib import Path
from PIL import Image, ImageFilter
import sys

source, dest = map(Path, sys.argv[1:])
dest.mkdir(exist_ok=True,parents=True)
size = 288
for last in sorted(source.glob('*-47.png')):
    name=last.stem[:-3]
    target=dest/f'{name}.webp'
    if target.exists() and target.stat().st_mtime > last.stat().st_mtime:
        continue
    sheet=Image.new('RGBA',(8*size,6*size))
    for i in range(48):
        frame=Image.open(source/f'{name}-{i:02}.png').convert('RGBA')
        assert all(0 < edge < 360 for edge in frame.getbbox()), (name,i)
        frame=frame.filter(ImageFilter.MedianFilter(3)).resize((size,size),Image.Resampling.BILINEAR)
        frame.putalpha(frame.getchannel("A").point(lambda a: round(a/17)*17))
        sheet.paste(frame,(size*(i%8),size*(i//8)))
        if not i:
            frame.save(dest/f'{name}-still.webp',quality=88)
    sheet.save(target,quality=78)
    print(name,target.stat().st_size,flush=True)
