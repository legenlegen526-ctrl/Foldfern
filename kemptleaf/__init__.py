"""KemptLeaf: a small, offline photo and scan helper."""

import io

from flask import Flask, Request, jsonify
from werkzeug.exceptions import HTTPException

from .images import ImageProblem
from .security import protect

DEFAULT_PORT = 5127
MAX_REQUEST_BYTES = 500 * 1024 * 1024


class InMemoryRequest(Request):
    """Keeps uploads in memory. Flask would write larger ones to temp files."""

    def _get_file_stream(self, *args, **kwargs):
        return io.BytesIO()


def create_app(port=DEFAULT_PORT):
    app = Flask(__name__)
    app.request_class = InMemoryRequest
    app.config["MAX_CONTENT_LENGTH"] = MAX_REQUEST_BYTES
    protect(app, port)

    from .routes import bp

    app.register_blueprint(bp)

    @app.errorhandler(ImageProblem)
    def image_problem(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(413)
    def too_big(_error):
        return jsonify(error="That's too much at once. Try fewer or smaller photos."), 413

    @app.errorhandler(HTTPException)
    def http_problem(error):
        return jsonify(error=error.description), error.code

    @app.errorhandler(Exception)
    def unexpected(error):
        # Only the kind of error: full details can include paths and file contents.
        app.logger.error("Unexpected %s", type(error).__name__)
        return jsonify(error="Something went wrong with that file. Try another photo."), 500

    return app
