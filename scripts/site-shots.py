# Converts the real extension screenshots into small WebP files for the landing page.
# Run after `node scripts/screenshots.mjs en` and `node scripts/screenshots.mjs zh`.
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
for lang, d in [("en", "en-light"), ("zh", "zh_CN-light")]:
    out = root / "site" / "shots" / lang
    out.mkdir(parents=True, exist_ok=True)
    for name, width in [("popup-github-com", 660), ("popup-expired-badssl-com", 660), ("report", 1600)]:
        im = Image.open(root / "store/screenshots/raw" / d / f"{name}.png").convert("RGB")
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        im.save(out / f"{name}.webp", "WEBP", quality=86, method=6)
        print(out / f"{name}.webp", (out / f"{name}.webp").stat().st_size // 1024, "KB")
