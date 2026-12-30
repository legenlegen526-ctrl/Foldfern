"""Safe helpers for opening photos: validation, rotation, colour and filenames."""

import io
import re
import warnings

from PIL import Image, ImageCms, ImageOps

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    HEIC_AVAILABLE = True
except ImportError:
    HEIC_AVAILABLE = False

MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_PIXELS = 60_000_000
MAX_FILES = 30

# Pillow's own guard against "decompression bombs": tiny files that unpack into
# enormous images. It normally only warns at this size, so make that an error.
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
warnings.simplefilter("error", Image.DecompressionBombWarning)

# "JPEG" also covers MPO, a variant many phones use for portrait and 3D photos.
ALLOWED_FORMATS = ["JPEG", "PNG", "WEBP"] + (["HEIF"] if HEIC_AVAILABLE else [])

HEIC_BRANDS = {b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1"}


class ImageProblem(Exception):
    """A problem with a file that is safe to explain to the user."""


def looks_like_heic(data):
    return data[4:8] == b"ftyp" and data[8:12] in HEIC_BRANDS


def open_image(data):
    """Decode an uploaded file, checking its real contents, not its extension."""
    if not data:
        raise ImageProblem("This file is empty.")
    if len(data) > MAX_FILE_BYTES:
        limit = MAX_FILE_BYTES // (1024 * 1024)
        raise ImageProblem(f"This file is too big. The limit is {limit} MB per photo.")
    if looks_like_heic(data) and not HEIC_AVAILABLE:
        raise ImageProblem(
            "HEIC photos need a small add-on. Close KemptLeaf, run "
            '"python -m pip install -r requirements-heic.txt", then start it again.'
        )

    try:
        image = Image.open(io.BytesIO(data), formats=ALLOWED_FORMATS)
        # The size is known before any pixels are decoded, so check it first.
        if image.width * image.height > MAX_PIXELS:
            raise ImageProblem(
                f"This image is too large. The limit is {MAX_PIXELS // 1_000_000} megapixels."
            )
        image.load()
    except ImageProblem:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise ImageProblem(
            f"This image is too large. The limit is {MAX_PIXELS // 1_000_000} megapixels."
        ) from None
    except Exception:
        # Decoders raise many different errors on damaged files.
        raise ImageProblem(
            "This file couldn't be read. It may be damaged, or not a JPG, PNG, WebP or HEIC photo."
        ) from None
    return image


def upright(image):
    """Turn the photo the right way up. Must run before metadata is removed."""
    try:
        return ImageOps.exif_transpose(image)
    except Exception:
        return image  # Unreadable rotation info: leave the pixels alone.


def clean_copy(image):
    """Return an RGB or RGBA copy in standard colours, carrying no metadata.

    Phone photos often use a wider colour range described by an embedded
    profile. Converting to sRGB first keeps colours right once it is gone.
    """
    has_alpha = image.mode in ("RGBA", "LA", "PA", "RGBa", "La") or "transparency" in image.info
    mode = "RGBA" if has_alpha else "RGB"
    profile = image.info.get("icc_profile")

    if image.mode.startswith("I"):  # 16-bit greyscale
        image = image.convert("I").point(lambda value: value * (1 / 256)).convert("L")
    if image.mode not in ("RGB", "RGBA", "L", "CMYK"):
        image = image.convert(mode)

    converted = None
    if profile:
        try:
            converted = ImageCms.profileToProfile(
                image,
                ImageCms.ImageCmsProfile(io.BytesIO(profile)),
                ImageCms.createProfile("sRGB"),
                outputMode=mode,
            )
        except (ImageCms.PyCMSError, OSError, ValueError):
            pass  # Broken or mismatched profile: fall back to a plain conversion.
    if converted is None:
        converted = image.convert(mode)

    # Copying only pixels onto a new image guarantees nothing hidden comes along.
    fresh = Image.new(mode, converted.size)
    fresh.paste(converted)
    return fresh


def flatten(image):
    """Put a transparent image on a white background."""
    if image.mode != "RGBA":
        return image.convert("RGB")
    page = Image.new("RGB", image.size, "white")
    page.paste(image, mask=image.getchannel("A"))
    return page


def fit_within(image, max_width, max_height):
    """Shrink to fit inside a box, keeping proportions. Never enlarges."""
    scale = min(max_width / image.width, max_height / image.height, 1)
    if scale == 1:
        return image
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    return image.resize(size, Image.Resampling.LANCZOS)


def safe_stem(filename, fallback="photo"):
    """Reduce an uploaded filename to a harmless base name without extension."""
    name = re.split(r"[\\/]", filename or "")[-1]
    stem = name.rsplit(".", 1)[0] if "." in name else name
    stem = "".join(c for c in stem if c.isprintable() and c not in "<>:|?*\"'`")
    return stem.strip(" .")[:80] or fallback
