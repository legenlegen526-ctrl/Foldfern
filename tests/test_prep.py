import io

import pytest
from PIL import Image

from conftest import decode, encode, make_exif
from kemptleaf import images, prep


def noise(width, height):
    """Random detail, the hardest kind of picture to compress."""
    return Image.merge("RGB", [Image.effect_noise((width, height), 90) for _ in range(3)])


@pytest.mark.parametrize("source", ["JPEG", "PNG", "WEBP"])
@pytest.mark.parametrize("fmt, expected", [("jpg", "JPEG"), ("png", "PNG"), ("webp", "WEBP")])
def test_converts_between_formats(source, fmt, expected):
    result = prep.prepare(encode(Image.new("RGB", (60, 40), "green"), source), "a.b.img", fmt=fmt)
    assert decode(result.data).format == expected
    assert decode(result.data).size == (60, 40)
    assert result.filename == f"a.b_ready.{fmt}"


@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_strips_all_metadata(phone_photo, fmt):
    assert prep.has_metadata(phone_photo)
    result = prep.prepare(phone_photo, "photo.jpg", fmt=fmt)
    assert result.stripped and result.had_gps and result.had_camera
    assert not prep.has_metadata(result.data)
    for secret in (b"TestCamera", b"Model T", b"private note", b"Exif"):
        assert secret not in result.data


@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_can_keep_metadata_without_rotating_twice(phone_photo, fmt):
    result = prep.prepare(phone_photo, "photo.jpg", fmt=fmt, strip=False)
    exif = decode(result.data).getexif()
    assert not result.stripped
    assert exif[0x010F] == "TestCamera"
    assert exif.get_ifd(prep.GPS_TAG)
    assert exif.get(0x0112, 1) == 1


def test_applies_rotation_before_stripping(phone_photo):
    image = decode(prep.prepare(phone_photo, "photo.jpg").data)
    assert image.size == (200, 400)
    red, _, blue = image.getpixel((100, 50))
    assert red > 200 and blue < 60
    red, _, blue = image.getpixel((100, 350))
    assert blue > 200 and red < 60


@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_reaches_target_size(fmt):
    photo = encode(noise(1600, 1200), quality=95)
    goal = prep.Goal(quality=90, target_bytes=200 * 1024)
    result = prep.prepare(photo, "photo.jpg", fmt=fmt, goal=goal)
    assert result.goal_met
    assert len(result.data) <= 200 * 1024


def test_reports_when_the_goal_is_impossible():
    goal = prep.Goal(quality=90, target_bytes=100)
    assert not prep.prepare(encode(noise(400, 400)), "p.jpg", goal=goal).goal_met


def test_web_preset_limits_size_and_nothing_is_enlarged():
    big = prep.prepare(encode(noise(3000, 1500)), "p.jpg", goal=prep.PRESETS["web"])
    assert (big.width, big.height) == (1280, 640)
    small = prep.prepare(encode(noise(100, 50)), "p.jpg", goal=prep.PRESETS["web"])
    assert (small.width, small.height) == (100, 50)


def test_transparency_becomes_white_in_jpg():
    clear = encode(Image.new("RGBA", (20, 20), (0, 0, 0, 0)), "PNG")
    assert min(decode(prep.prepare(clear, "logo.png").data).getpixel((10, 10))) > 250
    assert decode(prep.prepare(clear, "logo.png", fmt="png").data).getpixel((10, 10))[3] == 0


@pytest.mark.parametrize("mode", ["1", "L", "P", "CMYK", "I;16"])
def test_unusual_color_modes(mode):
    fmt = "JPEG" if mode == "CMYK" else "PNG"
    result = prep.prepare(encode(Image.new(mode, (30, 30)), fmt), "odd.png")
    assert decode(result.data).mode == "RGB"


def test_phone_multi_picture_jpeg():
    first = Image.new("RGB", (30, 20), "red")
    photo = encode(first, "MPO", save_all=True, append_images=[Image.new("RGB", (30, 20), "blue")])
    assert decode(photo).format == "MPO"
    assert decode(prep.prepare(photo, "portrait.jpg").data).getpixel((5, 5))[0] > 200


def test_16_bit_gray_keeps_its_brightness():
    gray = Image.new("I;16", (20, 20), 32768)
    level = decode(prep.prepare(encode(gray, "PNG"), "g.png", fmt="png").data).getpixel((5, 5))[0]
    assert 125 <= level <= 131


def test_rejects_bad_files(monkeypatch):
    photo = encode(noise(200, 200))
    for bad in (b"", b"not an image", photo[: len(photo) // 2], encode(Image.new("L", (5, 5)), "GIF")):
        with pytest.raises(images.ImageProblem):
            images.open_image(bad)

    monkeypatch.setattr(images, "MAX_PIXELS", 100)
    with pytest.raises(images.ImageProblem, match="too large"):
        images.open_image(photo)
    monkeypatch.setattr(images, "MAX_FILE_BYTES", 100)
    with pytest.raises(images.ImageProblem, match="too big"):
        images.open_image(photo)


@pytest.mark.parametrize("name, expected", [
    ("../../etc/passwd", "passwd"),
    ("C:\\Users\\me\\cat.jpg", "cat"),
    ("..", "photo"),
    ("", "photo"),
    (None, "photo"),
    ("bad\x00\n<name>?.png", "badname"),
    ("été 2024.jpg", "été 2024"),
])
def test_safe_filenames(name, expected):
    assert images.safe_stem(name) == expected


@pytest.mark.skipif(not images.HEIC_AVAILABLE, reason="HEIC add-on not installed")
def test_heic_is_converted_and_stripped():
    buffer = io.BytesIO()
    Image.new("RGB", (120, 80), "orange").save(buffer, "HEIF", exif=make_exif())
    result = prep.prepare(buffer.getvalue(), "IMG_1.HEIC")
    assert decode(result.data).format == "JPEG"
    assert result.stripped and result.had_gps
    assert result.filename == "IMG_1_ready.jpg"


def test_heic_without_add_on_explains_what_to_do(monkeypatch):
    monkeypatch.setattr(images, "HEIC_AVAILABLE", False)
    with pytest.raises(images.ImageProblem, match="requirements-heic.txt"):
        images.open_image(b"\x00\x00\x00\x18ftypheic" + b"\x00" * 50)
