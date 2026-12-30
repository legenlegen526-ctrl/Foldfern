"""Dummy images generated in memory, so no real photos live in this repo."""

import io
import sys
from pathlib import Path

import pytest
from flask.testing import FlaskClient
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kemptleaf import create_app  # noqa: E402


def encode(image, fmt="JPEG", **options):
    buffer = io.BytesIO()
    image.save(buffer, fmt, **options)
    return buffer.getvalue()


def decode(data):
    image = Image.open(io.BytesIO(data))
    image.load()
    return image


def make_exif(orientation=1):
    exif = Image.Exif()
    exif[0x010F] = "TestCamera"
    exif[0x0110] = "Model T"
    exif[0x0112] = orientation
    exif.get_ifd(0x8825).update({1: "N", 2: (51.0, 30.0, 0.0), 3: "W", 4: (0.0, 7.0, 0.0)})
    return exif


@pytest.fixture
def phone_photo():
    """A sideways photo: red on the left, which is the top once upright."""
    image = Image.new("RGB", (400, 200), "blue")
    image.paste("red", (0, 0, 200, 200))
    # Orientation 6 means "turn 90 degrees clockwise to view".
    return encode(image, exif=make_exif(orientation=6), comment=b"private note", quality=95)


@pytest.fixture
def shadowy_page():
    """Paper that fades from bright to dark, with a line of ink on each side."""
    page = Image.linear_gradient("L").rotate(90).resize((800, 1000))
    page = page.point([90 + v * 150 // 255 for v in range(256)])
    draw = ImageDraw.Draw(page)
    for x in (100, 700):
        paper = page.getpixel((x, 500))
        draw.rectangle((x - 4, 300, x + 4, 700), fill=paper // 4)
    return encode(page.convert("RGB"), quality=95)


class PageClient(FlaskClient):
    """A browser with KemptLeaf's own page open."""

    def open(self, *args, **kwargs):
        kwargs.setdefault("base_url", "http://127.0.0.1:5127")
        return super().open(*args, **kwargs)


@pytest.fixture
def client():
    app = create_app(port=5127)
    app.test_client_class = PageClient
    client = app.test_client()
    client.environ_base["HTTP_X_KEMPTLEAF_TOKEN"] = app.config["TOKEN"]
    return client
