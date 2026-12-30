#!/bin/bash
# Double-click to start KemptLeaf on macOS. The first start sets it up.
cd "$(dirname "$0")" || exit 1

fail() {
  echo
  echo "KemptLeaf didn't start. The message above says why."
  read -r -p "Press Return to close."
  exit 1
}

if [ ! -x .venv/bin/python ]; then
  if ! python3 -c "import sys; sys.exit(sys.version_info < (3, 11))" 2>/dev/null; then
    echo "KemptLeaf needs Python 3.11 or newer, which is free."
    echo "Download it from https://www.python.org/downloads/, install it, then open this file again."
    fail
  fi
  echo "Setting up KemptLeaf. This happens once and needs the internet..."
  python3 -m venv .venv || fail
fi

# Install packages on the first start, and again whenever the list changes.
if ! cmp -s requirements.txt .venv/installed.txt; then
  echo "Installing what KemptLeaf needs..."
  .venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt || fail
  cp requirements.txt .venv/installed.txt
fi

echo "Keep this window open while you use KemptLeaf. Close it to stop."
echo
.venv/bin/python run.py "$@" || fail
