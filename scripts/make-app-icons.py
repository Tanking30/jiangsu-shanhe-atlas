"""Generate the two local PWA icons; Pillow is only needed to regenerate them."""
from pathlib import Path
from PIL import Image, ImageDraw

SIZE = 1024
root = Path(__file__).resolve().parents[1] / "public" / "icons"
root.mkdir(parents=True, exist_ok=True)
image = Image.new("RGB", (SIZE, SIZE), "#194c42")
draw = ImageDraw.Draw(image)
draw.ellipse((184, 178, 840, 834), fill="#285e50")
draw.ellipse((664, 278, 766, 380), fill="#dfbb79")
draw.polygon([(196, 617), (379, 353), (515, 566), (620, 444), (842, 702), (842, 842), (196, 842)], fill="#a9bd9b")
draw.polygon([(188, 713), (340, 539), (459, 694), (584, 550), (838, 764), (838, 841), (188, 841)], fill="#d7ddc0")
draw.line([(302, 840), (348, 793), (421, 751), (499, 719), (554, 672), (584, 612)], fill="#f7f3db", width=86, joint="curve")
draw.ellipse((259, 797, 345, 883), fill="#f7f3db")
draw.ellipse((541, 572, 627, 658), fill="#f7f3db")
for size in (512, 192):
    image.resize((size, size), Image.Resampling.LANCZOS).save(root / f"icon-{size}.png", optimize=True)
