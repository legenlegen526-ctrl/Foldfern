"""Web endpoints. Each one works in memory and keeps nothing afterwards."""

import io
import json
import zipfile

from flask import Blueprint, Response, current_app, render_template, request

from . import prep, scan
from .images import (
    HEIC_AVAILABLE, MAX_FILE_BYTES, MAX_FILES, ImageProblem, safe_stem,
)

bp = Blueprint("main", __name__)


@bp.get("/")
def index():
    return render_template(
        "index.html",
        heic_available=HEIC_AVAILABLE,
        max_file_bytes=MAX_FILE_BYTES,
        max_files=MAX_FILES,
        token=current_app.config["TOKEN"],
    )


@bp.get("/favicon.ico")
def favicon():
    """For browsers that ask for this address instead of reading the page."""
    return current_app.send_static_file("leaf.svg")


@bp.post("/api/prep")
def prep_photo():
    upload = _one_file()
    name = request.form.get("goal", "email")
    if name == "custom":
        goal = prep.custom_goal(
            _number("quality") or 80, _number("max_width"), _number("max_height")
        )
    elif name in prep.PRESETS:
        goal = prep.PRESETS[name]
    else:
        raise ImageProblem("Choose one of the listed goals.")

    result = prep.prepare(
        upload.read(),
        upload.filename,
        fmt=request.form.get("format", "jpg"),
        goal=goal,
        strip=request.form.get("strip", "true") != "false",
    )
    details = {
        "filename": result.filename,
        "width": result.width,
        "height": result.height,
        "stripped": result.stripped,
        "hadGps": result.had_gps,
        "hadCamera": result.had_camera,
        "goalMet": result.goal_met,
    }
    response = Response(result.data, mimetype=result.mimetype)
    response.headers["X-KemptLeaf-Result"] = json.dumps(details)  # ASCII-escaped
    return response


@bp.post("/api/zip")
def zip_photos():
    buffer = io.BytesIO()
    used = set()
    # Photos are already compressed, so storing them is faster and just as small.
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as archive:
        for upload in _all_files():
            archive.writestr(_unique_name(upload.filename, used), upload.read())
    return Response(buffer.getvalue(), mimetype="application/zip")


@bp.post("/api/scan/page")
def scan_page():
    return Response(scan.preview_source(_one_file().read()), mimetype="image/jpeg")


@bp.post("/api/scan/preview")
def scan_preview():
    settings = scan.ScanSettings.from_dict(request.form.to_dict())
    data, mimetype = scan.render_preview(_one_file().read(), settings)
    return Response(data, mimetype=mimetype)


@bp.post("/api/scan/export")
def scan_export():
    uploads = _all_files()
    try:
        settings = json.loads(request.form.get("settings", "[]"))
    except (ValueError, RecursionError):
        settings = None
    if not isinstance(settings, list) or len(settings) != len(uploads):
        raise ImageProblem("The page settings didn't arrive correctly. Try again.")

    pages = [
        (upload.read(), scan.ScanSettings.from_dict(values))
        for upload, values in zip(uploads, settings)
    ]
    return Response(scan.build_pdf(pages), mimetype="application/pdf")


def _one_file():
    upload = request.files.get("file")
    if upload is None:
        raise ImageProblem("Choose a photo first.")
    return upload


def _all_files():
    uploads = request.files.getlist("files")
    if not uploads:
        raise ImageProblem("Add at least one photo first.")
    if len(uploads) > MAX_FILES:
        raise ImageProblem(f"That's too many files. The limit is {MAX_FILES} at a time.")
    return uploads


def _number(name):
    return request.form.get(name, type=int)


def _unique_name(filename, used):
    """A safe name for the zip, numbered if two photos share one."""
    extension = (filename or "").rsplit(".", 1)[-1].lower()
    if extension not in prep.FORMATS:
        raise ImageProblem("Only finished JPG, PNG or WebP photos can be zipped.")
    stem = safe_stem(filename)
    name, number = f"{stem}.{extension}", 2
    while name.lower() in used:
        name, number = f"{stem}_{number}.{extension}", number + 1
    used.add(name.lower())
    return name
