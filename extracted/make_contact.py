from PIL import Image, ImageDraw
import glob, os, math
files = glob.glob(r"C:/Users/moli/Documents/deepseek-harness/default-workspace/bloomwind-web/extracted/images/*.webp")
print("files", len(files))
thumb = (240, 150); cols = 5; rows = math.ceil(len(files)/cols)
sheet = Image.new("RGB", (cols*thumb[0], rows*(thumb[1]+24)), (28,34,40))
d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    try:
        im = Image.open(f).convert("RGB"); im.thumbnail(thumb)
        x=(i%cols)*thumb[0]; y=(i//cols)*(thumb[1]+24)
        sheet.paste(im,(x,y))
        d.text((x+3,y+152), os.path.basename(f)[5:30], fill=(235,235,205))
    except Exception as e:
        print("skip", os.path.basename(f), str(e)[:60])
sheet.save(r"C:/Users/moli/Documents/deepseek-harness/default-workspace/bloomwind-web/extracted/contact.jpg", quality=88)
print("saved contact.jpg")
