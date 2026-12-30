"""Hidden data of every kind must be gone from finished photos and PDFs."""

import io
import re
import struct

import pytest
from PIL import ExifTags, Image, ImageCms, PngImagePlugin
from pypdf import PdfReader

from conftest import decode, encode, make_exif
from kemptleaf import prep, scan

SECRET = b"SECRET-7f3a"
XMP = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><exif:GPSLatitude>SECRET-7f3a</exif:GPSLatitude></x:xmpmeta>'


def segment(marker, payload):
    return b"\xff" + bytes([marker]) + struct.pack(">H", len(payload) + 2) + payload


def loaded_jpeg():
    """A JPG carrying every common kind of hidden data."""
    picture = Image.new("RGB", (64, 48), "teal")
    exif = make_exif()
    exif[0x010E] = SECRET.decode()  # Description
    tiff = exif.tobytes()
    # Link a second EXIF directory holding a small preview, as cameras do.
    preview = encode(picture.resize((16, 12))) + SECRET
    body = bytearray(tiff[6:] if tiff.startswith(b"Exif") else tiff)
    order = "<" if body[:2] == b"II" else ">"
    first = struct.unpack_from(order + "I", body, 4)[0]
    count = struct.unpack_from(order + "H", body, first)[0]
    struct.pack_into(order + "I", body, first + 2 + count * 12, len(body))
    start = len(body) + 2 + 2 * 12 + 4
    body += struct.pack(order + "H", 2)
    body += struct.pack(order + "HHII", 0x0201, 4, 1, start)
    body += struct.pack(order + "HHII", 0x0202, 4, 1, len(preview))
    body += struct.pack(order + "I", 0) + preview

    iptc = b"\x1c\x02\x50" + struct.pack(">H", len(SECRET)) + SECRET
    photoshop = b"Photoshop 3.0\x008BIM\x04\x04\0\0" + struct.pack(">I", len(iptc)) + iptc + b"\0" * (len(iptc) % 2)
    plain = encode(picture, icc_profile=ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes())
    return (
        plain[:2]
        + segment(0xE1, b"Exif\0\0" + bytes(body))
        + segment(0xE1, b"http://ns.adobe.com/xap/1.0/\0" + XMP)
        + segment(0xED, photoshop)
        + segment(0xFE, SECRET)
        + plain[2:]
        + SECRET  # Phones also append whole videos after the picture.
    )


def loaded_png():
    text = PngImagePlugin.PngInfo()
    text.add_text("Author", SECRET.decode())
    text.add_text("Comment", SECRET.decode(), zip=True)
    text.add_itxt("XML:com.adobe.xmp", XMP.decode())
    return encode(Image.new("RGB", (64, 48), "teal"), "PNG", pnginfo=text, exif=make_exif(), dpi=(300, 300))


def loaded_webp():
    exif = make_exif()
    exif[0x010E] = SECRET.decode()
    return encode(Image.new("RGB", (64, 48), "teal"), "WEBP", exif=exif, xmp=XMP)


SOURCES = {"jpg": loaded_jpeg, "png": loaded_png, "webp": loaded_webp}


def test_samples_really_contain_hidden_data():
    jpeg = decode(loaded_jpeg())
    assert jpeg.getexif().get_ifd(prep.GPS_TAG)
    assert jpeg.getexif().get_ifd(ExifTags.IFD.IFD1)[0x0202] > 0  # The preview directory.
    assert {"xmp", "comment", "photoshop", "icc_profile"} <= set(jpeg.info)
    assert loaded_jpeg().count(SECRET) >= 6
    assert decode(loaded_png()).text["Comment"] == SECRET.decode()
    assert decode(loaded_webp()).info["xmp"]


@pytest.mark.parametrize("source", SOURCES)
@pytest.mark.parametrize("fmt", ["jpg", "png", "webp"])
def test_no_hidden_data_survives(source, fmt):
    result = prep.prepare(SOURCES[source](), "x", fmt=fmt)
    assert result.stripped and result.had_gps
    for trace in (SECRET, b"TestCamera", b"Exif", b"EXIF", b"adobe", b"8BIM", b"ICC_PROFILE"):
        assert trace not in result.data

    # Check the file's own building blocks, so unknown kinds are caught as well.
    if fmt == "jpg":
        header = result.data[: result.data.index(b"\xff\xda")]
        assert not re.search(rb"\xff[\xe1-\xef\xfe]", _segment_markers(header))
    elif fmt == "png":
        assert set(_chunks(result.data, 8, ">")) == {b"IHDR", b"IDAT", b"IEND"}
    else:
        assert set(_chunks(result.data, 12, "<")) <= {b"VP8 ", b"VP8L"}


@pytest.mark.parametrize("source", SOURCES)
def test_checker_notices_hidden_data(source):
    assert prep.has_metadata(SOURCES[source]())


@pytest.mark.parametrize("mode", scan.MODES)
def test_pdf_contains_no_hidden_data(client, mode):
    response = client.post("/api/scan/export", data={
        "files": (io.BytesIO(loaded_jpeg()), "my-private-filename.jpg"),
        "settings": f'[{{"mode": "{mode}"}}]',
    })
    pdf = response.data
    reader = PdfReader(io.BytesIO(pdf), strict=True)
    assert len(reader.pages) == 1
    assert not reader.metadata
    assert reader.xmp_metadata is None
    for trace in (
        b"/Author", b"/Creator", b"/Producer", b"/Title", b"/Subject", b"/Keywords",
        b"/CreationDate", b"/ModDate", b"Pillow", b"my-private", b"TestCamera", b"Exif", SECRET,
    ):
        assert trace not in pdf


def _segment_markers(header):
    """The marker bytes of each JPG section before the pixels."""
    markers, position = b"", 2
    while position < len(header):
        markers += header[position:position + 2]
        position += 2 + struct.unpack_from(">H", header, position + 2)[0]
    return markers


def _chunks(data, position, order):
    """The four-letter names of each PNG or WebP section."""
    while position + 8 <= len(data):
        if order == ">":
            size, name = struct.unpack_from(">I4s", data, position)
            position += 12 + size
        else:
            name, size = struct.unpack_from("<4sI", data, position)
            position += 8 + size + size % 2
        yield name
