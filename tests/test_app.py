import io
import json
import os
import re
import socket
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

from conftest import decode
from kemptleaf import InMemoryRequest

ROOT = Path(__file__).resolve().parent.parent


def upload(data, name="photo.jpg"):
    return (io.BytesIO(data), name)


def test_page_and_its_files_load_without_outside_links(client):
    html = client.get("/").get_data(as_text=True)
    assert "100% Local" in html
    assert "http" not in html
    assets = re.findall(r'(?:src|href)="(/static/[^"]+)"', html)
    assert len(assets) >= 6
    for asset in assets:
        assert client.get(asset).status_code == 200


def test_prep_endpoint(client, phone_photo):
    response = client.post("/api/prep", data={"file": upload(phone_photo, "../été.jpg"), "format": "webp"})
    details = json.loads(response.headers["X-KemptLeaf-Result"])
    assert response.status_code == 200
    assert details["filename"] == "été_ready.webp"
    assert details["stripped"] and details["hadGps"]
    assert decode(response.data).format == "WEBP"


def test_custom_goal(client, phone_photo):
    response = client.post("/api/prep", data={
        "file": upload(phone_photo), "goal": "custom", "quality": "60", "max_width": "50", "max_height": "",
    })
    assert decode(response.data).size == (50, 100)


def test_bad_uploads_get_friendly_errors(client):
    for path in ("/api/prep", "/api/scan/page", "/api/scan/preview"):
        for data in ({}, {"file": upload(b"junk")}):
            response = client.post(path, data=data)
            assert response.status_code == 400
            assert response.json["error"]
    for path in ("/api/zip", "/api/scan/export"):
        assert client.post(path).status_code == 400


def test_zip_has_safe_unique_names(client):
    response = client.post("/api/zip", data={
        "files": [upload(b"1", "../a_ready.jpg"), upload(b"2", "A_ready.jpg"), upload(b"3", "b_ready.png")],
    })
    archive = zipfile.ZipFile(io.BytesIO(response.data))
    assert archive.namelist() == ["a_ready.jpg", "A_ready_2.jpg", "b_ready.png"]
    assert archive.read("A_ready_2.jpg") == b"2"


def test_scan_endpoints(client, shadowy_page):
    small = client.post("/api/scan/page", data={"file": upload(shadowy_page)})
    assert decode(small.data).format == "JPEG"
    preview = client.post("/api/scan/preview", data={"file": upload(small.data), "mode": "bw"})
    assert preview.mimetype == "image/png"
    pdf = client.post("/api/scan/export", data={
        "files": [upload(shadowy_page), upload(shadowy_page)],
        "settings": json.dumps([{"mode": "bw"}, {"mode": "gray"}]),
    })
    assert pdf.data.startswith(b"%PDF")


def test_scan_export_rejects_mismatched_settings(client, shadowy_page):
    for settings in ("[]", "{", "5"):
        response = client.post("/api/scan/export", data={"files": [upload(shadowy_page)], "settings": settings})
        assert response.status_code == 400


def test_large_uploads_stay_in_memory():
    data = b"--x\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a\"\r\n\r\n" + b"0" * 2_000_000 + b"\r\n--x--\r\n"
    request = InMemoryRequest.from_values(
        method="POST", input_stream=io.BytesIO(data), content_length=len(data),
        content_type="multipart/form-data; boundary=x",
    )
    assert type(request.files["file"].stream) is io.BytesIO


def test_server_starts_on_this_computer_only():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = subprocess.Popen(
        [sys.executable, "run.py", "--no-browser", "--port", str(port)],
        cwd=ROOT, stdout=subprocess.PIPE, text=True,
    )
    try:
        assert f"http://127.0.0.1:{port}" in server.stdout.readline()
        for address in socket.gethostbyname_ex(socket.gethostname())[2]:
            if not address.startswith("127."):
                with socket.socket() as other:  # This computer's network address.
                    other.settimeout(1)
                    assert other.connect_ex((address, port)) != 0
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=10) as response:
            assert response.status == 200
            assert "Python" not in response.headers["Server"]
    finally:
        server.terminate()
        server.wait(timeout=10)


def raw_post(client, path, files, settings=""):
    """Post a form built in memory. Flask's own test tool uses temp files for this."""
    body = f'--x\r\nContent-Disposition: form-data; name="settings"\r\n\r\n{settings}\r\n'.encode()
    for field, data in files:
        header = f'--x\r\nContent-Disposition: form-data; name="{field}"; filename="a.jpg"\r\n\r\n'
        body += header.encode() + data + b"\r\n"
    body += b"--x--\r\n"
    return client.post(path, data=body, content_type="multipart/form-data; boundary=x")


def test_nothing_is_written_to_disk_or_sent_out(client, phone_photo):
    """Watch Python itself for file writes and connections while photos are used."""
    events = []
    watching = True

    def watch(event, args):
        if not watching:
            return
        writes = event == "open" and isinstance(args[2], int) and args[2] & (os.O_WRONLY | os.O_RDWR)
        # Python may cache its own compiled code the first time it loads a module.
        if writes and "__pycache__" not in str(args[0]):
            events.append((event, args[0]))
        elif event in ("socket.connect", "socket.getaddrinfo", "tempfile.mkstemp"):
            events.append((event, args))

    sys.addaudithook(watch)
    try:
        photo = phone_photo + b"\0" * 1_000_000  # Big enough for Flask's temp files.
        for path in ("/api/prep", "/api/scan/page", "/api/scan/preview"):
            assert raw_post(client, path, [("file", photo)]).status_code == 200
        for path in ("/api/scan/export", "/api/zip"):
            assert raw_post(client, path, [("files", photo)], '[{"mode": "bw"}]').status_code == 200
    finally:
        watching = False
    assert events == []
