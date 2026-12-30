import io

import pytest
from PIL import Image
from pypdf import PdfReader

from kemptleaf import scan
from kemptleaf.scan import ScanSettings

INK = [(100, 500), (700, 500)]
PAPER = [(50, 500), (250, 500), (400, 500), (550, 500), (750, 500)]


def test_test_page_is_really_shadowy(shadowy_page):
    """The darkest paper is darker than half the brightest, so cleanup matters."""
    page = scan.load_page(shadowy_page).convert("L")
    levels = [page.getpixel(spot) for spot in PAPER]
    assert min(levels) < max(levels) / 1.8


def test_original_mode_keeps_the_picture(shadowy_page):
    page = scan.load_page(shadowy_page)
    assert scan.clean_page(page, ScanSettings("original")).tobytes() == page.tobytes()


def test_grayscale_removes_shadows(shadowy_page):
    result = scan.clean_page(scan.load_page(shadowy_page), ScanSettings("gray"))
    assert result.mode == "L"
    assert all(result.getpixel(spot) > 235 for spot in PAPER)
    assert all(result.getpixel(spot) < 90 for spot in INK)


def test_black_and_white_is_clean(shadowy_page):
    result = scan.clean_page(scan.load_page(shadowy_page), ScanSettings("bw"))
    assert result.mode == "1"
    assert all(result.getpixel(spot) == 255 for spot in PAPER)
    assert all(result.getpixel(spot) == 0 for spot in INK)


def test_hard_shadow_edge_leaves_little_ink():
    page = Image.new("RGB", (800, 1000), (230, 230, 230))
    page.paste((110, 110, 110), (400, 0, 800, 1000))
    result = scan.clean_page(page, ScanSettings("bw"))
    assert result.histogram()[0] < 0.01 * 800 * 1000


def test_sliders_change_the_result(shadowy_page):
    page = scan.load_page(shadowy_page)

    def average(**values):
        histogram = scan.clean_page(page, ScanSettings(**values)).convert("L").histogram()
        return sum(level * count for level, count in enumerate(histogram)) / sum(histogram)

    assert average(mode="original", brightness=50) > average(mode="original")
    assert average(mode="original", contrast=80) != average(mode="original")
    assert average(mode="bw", threshold=90) < average(mode="bw", threshold=-90)


def test_settings_are_cleaned_up():
    settings = ScanSettings.from_dict({"mode": "nope", "brightness": "999", "contrast": "x"})
    assert settings == ScanSettings("gray", 100, 0, 0)
    assert ScanSettings.from_dict("junk") == ScanSettings()


def test_multi_page_pdf(shadowy_page, phone_photo):
    pdf = scan.build_pdf([
        (shadowy_page, ScanSettings("bw")),
        (phone_photo, ScanSettings("original")),
        (shadowy_page, ScanSettings("gray")),
    ])
    pages = PdfReader(io.BytesIO(pdf)).pages
    assert len(pages) == 3
    for page in pages:  # Upright, with an 11 inch (792 point) long side.
        assert page.mediabox.height == pytest.approx(792, abs=1)
        assert page.mediabox.width < page.mediabox.height
    red, _, blue = pages[1].images[0].image.convert("RGB").getpixel((500, 200))
    assert red > 200 and blue < 60


def test_pdf_has_no_photo_metadata(phone_photo):
    pdf = scan.build_pdf([(phone_photo, ScanSettings("original"))])
    for secret in (b"TestCamera", b"Model T", b"private note", b"Exif"):
        assert secret not in pdf
