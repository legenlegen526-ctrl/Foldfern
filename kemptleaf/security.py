"""Keeps other websites and devices from using the local server.

A web page you visit can try to send requests to programs on your computer.
Every request must therefore be addressed to this exact server, and every
upload must also carry a secret that only KemptLeaf's own page knows.
"""

import hmac
import secrets

from flask import jsonify, request

TOKEN_HEADER = "X-KemptLeaf-Token"

HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self'; "
        "img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; "
        "base-uri 'none'; form-action 'self'; object-src 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cache-Control": "no-store",
}


def protect(app, port):
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
    if port == 80:  # Browsers leave out the standard port.
        hosts |= {"127.0.0.1", "localhost"}
    app.config["TOKEN"] = secrets.token_urlsafe(32)  # New every time it starts.

    @app.before_request
    def check_request():
        # Read directly: this must be the header exactly as the browser sent it.
        host = request.headers.get("Host", "")
        if host not in hosts:
            return _refuse("KemptLeaf only answers at its own address.")
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return None

        own_origin = f"http://{host}"
        origin = request.headers.get("Origin")
        referer = request.headers.get("Referer")
        if origin is not None and origin != own_origin:
            return _refuse("KemptLeaf only accepts photos from its own page.")
        if referer is not None and not referer.startswith(f"{own_origin}/"):
            return _refuse("KemptLeaf only accepts photos from its own page.")

        token = request.headers.get(TOKEN_HEADER, "")
        if not hmac.compare_digest(token.encode(), app.config["TOKEN"].encode()):
            return _refuse("KemptLeaf was restarted. Refresh this page and add your photos again.")
        return None

    @app.after_request
    def add_headers(response):
        response.headers.update(HEADERS)
        return response


def _refuse(message):
    return jsonify(error=message), 403
