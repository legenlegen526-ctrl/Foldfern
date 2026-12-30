"""Start KemptLeaf and open it in your browser."""

import argparse
import logging
import socket
import sys
import threading
import warnings
import webbrowser

HOST = "127.0.0.1"  # This computer only. Never change this to 0.0.0.0.
DEFAULT_PORT = 5127


def port_in_use(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(0.5)
        return probe.connect_ex((HOST, port)) == 0


def main():
    parser = argparse.ArgumentParser(description="KemptLeaf, a private photo and scan helper")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--no-browser", action="store_true", help="don't open a browser window")
    args = parser.parse_args()

    # Library warnings can describe a photo's contents, so keep them off screen.
    warnings.simplefilter("ignore")

    try:
        from werkzeug.serving import WSGIRequestHandler, make_server

        from kemptleaf import create_app
    except ModuleNotFoundError as error:
        sys.exit(
            f"KemptLeaf is missing a package ({error.name}).\n"
            "Run this first:  python -m pip install -r requirements.txt"
        )

    port = next((p for p in range(args.port, args.port + 10) if not port_in_use(p)), None)
    if port is None:
        sys.exit("No free port found. Try again with:  python run.py --port 8123")

    class PrivateHandler(WSGIRequestHandler):
        """Logs nothing and doesn't announce software versions."""

        def log(self, *_args):
            pass

        def version_string(self):
            return "KemptLeaf"

    logging.getLogger("werkzeug").setLevel(logging.CRITICAL)
    server = make_server(
        HOST, port, create_app(port), threaded=True, request_handler=PrivateHandler
    )
    url = f"http://{HOST}:{port}"
    print(f"KemptLeaf is running at {url}\nPress Ctrl+C to stop.", flush=True)

    if not args.no_browser:
        threading.Timer(0.5, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        print("KemptLeaf stopped.")


if __name__ == "__main__":
    main()
