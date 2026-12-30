"""Tab 2: turn phone photos of paper into clean, printable PDF pages."""

import io
import re
from dataclasses import dataclass

from PIL import Image, ImageFilter, ImageMath

from .images import clean_copy, fit_within, flatten, open_image, upright

MODES = ("original", "gray", "bw")

# Every page is 11 inches on its long side at 250 dots per inch, which prints
# well on both Letter and A4.
PAGE_DPI = 250
PAGE_LONG_SIDE = 11 * PAGE_DPI
PREVIEW_LONG_SIDE = 1400


@dataclass(frozen=True)
class ScanSettings:
    """Sliders run from -100 to 100, where 0 is the recommended starting point."""

    mode: str = "gray"
    brightness: int = 0
    contrast: int = 0
    threshold: int = 0

    @classmethod
    def from_dict(cls, values):
        if not isinstance(values, dict):
            values = {}
        mode = values.get("mode")

        def slider(name):
            try:
                return min(max(int(values.get(name, 0)), -100), 100)
            except (TypeError, ValueError, OverflowError):
                return 0

        return cls(
            mode=mode if mode in MODES else "gray",
            brightness=slider("brightness"),
            contrast=slider("contrast"),
            threshold=slider("threshold"),
        )


def load_page(data):
    """Open a page photo upright, in standard colours and without metadata."""
    return flatten(clean_copy(upright(open_image(data))))


def clean_page(page, settings):
    """Apply one cleanup mode. Returns an RGB, grayscale or 1-bit image."""
    if settings.mode == "original":
        return _adjust(page, settings)

    # Mostly-white paper: anything near white becomes white, near black, black.
    gray = _even_lighting(page.convert("L"))
    gray = gray.point([_clamp((v - 40) * 255 / 185) for v in range(256)])
    gray = _adjust(gray, settings)
    if settings.mode == "gray":
        return gray

    # A tiny blur removes paper grain that would otherwise print as specks.
    gray = gray.filter(ImageFilter.GaussianBlur(0.6))
    cutoff = 160 + settings.threshold * 0.9
    return gray.point([255 if v > cutoff else 0 for v in range(256)], mode="1")


def preview_source(data):
    """A smaller, clean JPEG of a page, used for the list and live preview."""
    page = fit_within(load_page(data), PREVIEW_LONG_SIDE, PREVIEW_LONG_SIDE)
    return _to_bytes(page, "JPEG", quality=88)


def render_preview(data, settings):
    page = fit_within(load_page(data), PREVIEW_LONG_SIDE, PREVIEW_LONG_SIDE)
    result = clean_page(page, settings)
    if result.mode == "1":
        return _to_bytes(result, "PNG"), "image/png"
    return _to_bytes(result, "JPEG", quality=85), "image/jpeg"


def build_pdf(pages):
    """Create one PDF from (file bytes, ScanSettings) pairs, in order."""
    finished = [clean_page(_to_page_size(load_page(data)), s) for data, s in pages]
    pdf = _to_bytes(
        finished[0],
        "PDF",
        save_all=True,
        append_images=finished[1:],
        resolution=PAGE_DPI,
        # Pillow adds a title and the current time unless these are switched off.
        title=None,
        creationDate=None,
        modDate=None,
    )
    # Blank out the "created by" comment, keeping its length so that the byte
    # positions recorded inside the PDF stay correct.
    return re.sub(rb"% created by [^\n]*", lambda m: b"%" + b" " * (len(m[0]) - 1), pdf, count=1)


def _to_page_size(page):
    scale = PAGE_LONG_SIDE / max(page.size)
    size = tuple(max(1, round(side * scale)) for side in page.size)
    return page.resize(size, Image.Resampling.LANCZOS)


def _even_lighting(gray):
    """Remove shadows by dividing the page by an estimate of its lighting.

    On a small copy, a "keep the brightest neighbor" filter erases the writing
    and leaves only the paper. The matching "darkest neighbor" filter then moves
    shadow edges back to where they were, so they don't leave a dark halo.
    """
    small = fit_within(gray, 500, 500)
    light = small.filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.MinFilter(15))
    light = light.filter(ImageFilter.GaussianBlur(1.5))
    # The floor stops very dark areas, such as a table edge, becoming noise. It
    # also keeps the division below safe: Pillow 13.0.0 can crash when dividing
    # by -1 (GHSA-rr9w-vmjp-9cg9), but here the divisor is always 50 to 255.
    light = light.point([max(v, 50) for v in range(256)])
    light = light.resize(gray.size, Image.Resampling.BICUBIC)
    return ImageMath.lambda_eval(
        lambda args: args["convert"](
            args["min"](args["page"] * 255 / args["light"], 255), "L"
        ),
        page=gray,
        light=light,
    )


def _adjust(image, settings):
    if not settings.brightness and not settings.contrast:
        return image
    contrast = 1 + settings.contrast / 100 * (2 if settings.contrast > 0 else 0.8)
    shift = settings.brightness * 0.9
    table = [_clamp((v - 128) * contrast + 128 + shift) for v in range(256)]
    return image.point(table * len(image.getbands()))


def _clamp(value):
    return min(max(round(value), 0), 255)


def _to_bytes(image, fmt, **options):
    buffer = io.BytesIO()
    image.save(buffer, fmt, **options)
    return buffer.getvalue()
