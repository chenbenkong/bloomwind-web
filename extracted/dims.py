from PIL import Image
import glob, os
files = sorted(glob.glob(r"C:/Users/moli/Documents/deepseek-harness/default-workspace/bloomwind-web/extracted/images/*.webp"), key=lambda f: -os.path.getsize(f))
for f in files:
    try:
        im = Image.open(f)
        print(os.path.basename(f), "|", im.size[0], "x", im.size[1], "|", round(os.path.getsize(f)/1024), "KB")
    except Exception as e:
        print(os.path.basename(f), "ERR", str(e)[:40])
