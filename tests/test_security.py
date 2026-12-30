"""Attacks from websites, hostile files and unsafe names."""

import io
import json
import re
import struct
import zipfile
import zlib

import pytest

from kemptleaf import create_app, prep

ORIGIN = "http://127.0.0.1:5127"
POST_PATHS = ["/api/prep", "/api/zip", "/api/scan/page", "/api/scan/preview", "/api/scan/export"]


@pytest.mark.parametrize("host", [
    "evil.example", "evil.example:5127", "127.0.0.1", "127.0.0.1:9999", "127.0.0.1:5127.evil.example",
    "127.0.0.1@evil.example:5127", "0.0.0.0:5127", "192.168.1.5:5127", "",
])
def test_spoofed_host_is_rejected(client, host):
    assert client.get("/", headers={"Host": host}).status_code == 403


def test_both_local_names_work(client):
    for host in ("127.0.0.1:5127", "localhost:5127"):
        assert client.get("/", headers={"Host": host}).status_code == 200


@pytest.mark.parametrize("path", POST_PATHS)
@pytest.mark.parametrize("headers", [
    {"Origin": "https://evil.example"},
    {"Origin": "null"},
    {"Origin": "http://127.0.0.1:9999"},
    {"Origin": f"{ORIGIN}.evil.example"},
    {"Referer": "https://evil.example/"},
    {"Referer": f"{ORIGIN}.evil.example/"},
    {"X-KemptLeaf-Token": ""},
    {"X-KemptLeaf-Token": "wrong"},
    {"X-KemptLeaf-Token": "é"},
])
def test_forged_posts_are_rejected(client, path, headers):
    response = client.post(path, headers=headers)
    assert response.status_code == 403
    assert "Access-Control-Allow-Origin" not in response.headers


def test_real_page_is_accepted(client, phone_photo):
    response = client.post(
        "/api/prep", headers={"Origin": ORIGIN, "Referer": f"{ORIGIN}/"},
        data={"file": (io.BytesIO(phone_photo), "a.jpg")},
    )
    assert response.status_code == 200


def test_token_is_in_the_page_and_changes_each_start(client):
    token = client.application.config["TOKEN"]
    assert f'data-token="{token}"' in client.get("/").get_data(as_text=True)
    assert len(token) >= 40
    assert create_app().config["TOKEN"] != token


def test_security_headers_are_on_every_response(client, phone_photo):
    photo = client.post("/api/prep", data={"file": (io.BytesIO(phone_photo), "a.jpg")})
    responses = [client.get("/"), client.get("/static/common.js"), client.get("/missing"),
                 client.post("/api/prep"), client.get("/", headers={"Host": "evil.example"}), photo]
    assert [r.status_code for r in responses] == [200, 200, 404, 400, 403, 200]
    for response in responses:
        policy = response.headers["Content-Security-Policy"]
        for rule in ("default-src 'self'", "script-src 'self'", "frame-ancestors 'none'", "object-src 'none'"):
            assert rule in policy
        assert "unsafe" not in policy
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["Referrer-Policy"] == "no-referrer"
        assert response.headers["Cross-Origin-Resource-Policy"] == "same-origin"
        assert response.headers["Cache-Control"] == "no-store"


def test_page_has_no_inline_code(client):
    html = client.get("/").get_data(as_text=True)
    assert not re.search(r"\son\w+=|<style|\sstyle=|javascript:", html)
    assert all("src=" in tag for tag in re.findall(r"<script[^>]*>", html))


@pytest.mark.parametrize("name", [
    "../../evil.exe", "..\\..\\evil.exe", "<script>alert(1)</script>.jpg", 'a"; x="b.jpg',
    "a\r\nSet-Cookie: x=1.jpg", "\u202egpj.exe", "x" * 5000 + ".jpg", "....", "'`.jpg",
])
def test_hostile_filenames_are_made_safe(phone_photo, name):
    made = prep.prepare(phone_photo, name).filename
    assert made.endswith("_ready.jpg")
    assert len(made) <= 90
    assert made.isprintable()
    assert not re.search(r"""[<>:"'`/\\|?*]|^\.""", made)


def test_hostile_zip_names(client):
    def zip_one(name):
        return client.post("/api/zip", data={"files": (io.BytesIO(b"1"), name)})

    assert zip_one("../../evil.exe").status_code == 400
    names = zipfile.ZipFile(io.BytesIO(zip_one("../../x/evil.jpg").data)).namelist()
    assert names == ["evil.jpg"]


@pytest.mark.parametrize("fake", [
    b"just text", b"<html><script>alert(1)</script></html>", b"MZ" + b"\0" * 200,
    b"\xff\xd8\xff\xe0" + b"\0" * 50, b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"%PDF-1.4",
])
def test_fake_images_are_rejected(client, fake):
    for path in ("/api/prep", "/api/scan/page"):
        response = client.post(path, data={"file": (io.BytesIO(fake), "photo.jpg", "image/jpeg")})
        assert response.status_code == 400
        assert "couldn't be read" in response.json["error"]


@pytest.mark.filterwarnings("ignore::PIL.Image.DecompressionBombWarning")
@pytest.mark.parametrize("side", [8_000, 50_000])  # Just over the limit, and far over.
def test_pixel_bombs_are_rejected(client, side):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    bomb = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(b"\0" * 1000)) + chunk(b"IEND", b"")
    )
    response = client.post("/api/prep", data={"file": (io.BytesIO(bomb), "bomb.png")})
    assert response.status_code == 400
    assert "too large" in response.json["error"]


def test_unexpected_errors_reveal_nothing(client, phone_photo, monkeypatch, caplog):
    def explode(*_args, **_kwargs):
        raise RuntimeError(r"C:\Users\someone\private.jpg")

    monkeypatch.setattr(prep, "prepare", explode)
    response = client.post("/api/prep", data={"file": (io.BytesIO(phone_photo), "secret-name.jpg")})
    assert response.status_code == 500
    for text in (json.dumps(response.json), caplog.text):
        assert not any(word in text for word in ("someone", "private", "secret-name", "Traceback"))
