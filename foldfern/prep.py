"""Tab 1: convert, shrink and strip a photo in one step."""

import io
from dataclasses import dataclass

from PIL import Image

from .images import (
    ImageProblem, clean_copy, fit_within, flatten, open_image, safe_stem, upright,
)

FORMATS = {
    "jpg": ("JPEG", "image/jpeg"),
    "png": ("PNG", "image/png"),
    "webp": ("WEBP", "image/webp"),
}

MB = 1024 * 1024
LARGEST_SIDE = 16_383  # The most WebP can store.
LOWEST_QUALITY = 45
SMALLEST_SIDE = 320

GPS_TAG = 0x8825
CAMERA_TAGS = (0x010F, 0x0110)  # Make, Model

# Technical details Pillow reports about any image. Everything else it finds,
# such as EXIF, XMP, IPTC, comments or PNG text, counts as hidden metadata.
HARMLESS_INFO = {
    "jfif", "jfif_version", "jfif_unit", "jfif_density", "progressive", "progression",
    "loop", "background", "timestamp", "duration",
}


@dataclass(frozen=True)
class Goal:
    quality: int
    max_width: int = LARGEST_SIDE
    max_height: int = LARGEST_SIDE
    target_bytes: int | None = None


PRESETS = {
    "email": Goal(quality=85, max_width=4096, max_height=4096, target_bytes=20 * MB),
    "portal": Goal(quality=82, max_width=2400, max_height=2400, target_bytes=2 * MB),
    "web": Goal(quality=75, max_width=1280, max_height=1280, target_bytes=300 * 1024),
}


@dataclass
class Result:
    data: bytes
    filename: str
    mimetype: str
    width: int
    height: int
    stripped: bool
    had_gps: bool
    had_camera: bool
    goal_met: bool


def custom_goal(quality, max_width=None, max_height=None):
    return Goal(
        quality=min(max(quality, 10), 95),
        max_width=min(max(max_width or LARGEST_SIDE, 1), LARGEST_SIDE),
        max_height=min(max(max_height or LARGEST_SIDE, 1), LARGEST_SIDE),
    )


def prepare(data, filename, fmt="jpg", goal=PRESETS["email"], strip=True):
    if fmt not in FORMATS:
        raise ImageProblem("Choose JPG, PNG or WebP as the output format.")
    pillow_format, mimetype = FORMATS[fmt]

    original = open_image(data)
    had_gps, had_camera = _describe_metadata(original)
    # Rotation lives in the metadata, so apply it before removing anything.
    turned = upright(original)
    exif = b"" if strip else _exif_bytes(turned)
    image = clean_copy(turned)
    if fmt == "jpg":
        image = flatten(image)

    output, size = _compress(image, pillow_format, goal, exif)

    return Result(
        data=output,
        filename=f"{safe_stem(filename)}_ready.{fmt}",
        mimetype=mimetype,
        width=size[0],
        height=size[1],
        # Checked on the finished file rather than assumed.
        stripped=strip and not has_metadata(output),
        had_gps=had_gps,
        had_camera=had_camera,
        goal_met=goal.target_bytes is None or len(output) <= goal.target_bytes,
    )


def has_metadata(data):
    """True if a finished file holds anything beyond the picture itself."""
    with Image.open(io.BytesIO(data)) as image:
        image.load()  # PNG text can come after the pixels.
        return bool(len(image.getexif()) or set(image.info) - HARMLESS_INFO)


def _describe_metadata(image):
    try:
        exif = image.getexif()
        return bool(exif.get_ifd(GPS_TAG)), any(tag in exif for tag in CAMERA_TAGS)
    except Exception:
        return False, False  # Damaged metadata: nothing useful to report.


def _exif_bytes(image):
    try:
        exif = image.getexif()
        data = exif.tobytes() if len(exif) else b""
        return data if len(data) < 65_000 else b""  # The most a JPG can hold.
    except Exception:
        return b""


def _encode(image, pillow_format, quality, exif):
    options = {
        "JPEG": {"quality": quality, "optimize": True, "progressive": True},
        "WEBP": {"quality": quality, "method": 4},
        "PNG": {"optimize": True},
    }[pillow_format]
    if exif:
        options["exif"] = exif
    buffer = io.BytesIO()
    image.save(buffer, pillow_format, **options)
    return buffer.getvalue()


def _compress(image, pillow_format, goal, exif):
    """Lower quality first, then dimensions, until the target size is met."""
    image = fit_within(image, goal.max_width, goal.max_height)
    quality = goal.quality
    while True:
        output = _encode(image, pillow_format, quality, exif)
        target = goal.target_bytes
        if target is None or len(output) <= target:
            return output, image.size
        if pillow_format != "PNG" and quality > LOWEST_QUALITY:
            quality = max(LOWEST_QUALITY, quality - 10)
            continue
        if max(image.size) <= SMALLEST_SIDE:
            return output, image.size
        # File size roughly follows the pixel count, so estimate the next step.
        scale = min(0.9, (target / len(output)) ** 0.5 * 0.97)
        side = max(SMALLEST_SIDE, int(max(image.size) * scale))
        image = fit_within(image, side, side)
