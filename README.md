# KemptLeaf

A tiny photo and scan helper that runs entirely on your own computer or phone. It does two jobs:

1. **Ready to Upload:** converts and shrinks photos, and removes hidden details such as GPS location and camera info, in one click.
2. **Scan to Clean PDF:** turns shadowy phone photos of worksheets, notes or forms into crisp, printable PDFs.

## Privacy promise

- **Offline:** KemptLeaf works without internet once it's installed. The phone version only checks its own web address for app updates.
- **Local only:** on a computer, it listens on `127.0.0.1`, so other devices can't reach it.
- **Nothing kept:** photos are processed in memory and never saved to disk by the app.
- **Originals untouched:** every result is a new download, such as `photo_ready.jpg` or `notes_clean_scan.pdf`.
- **No accounts, ads, analytics or telemetry.**

## Start it on a computer

1. Install [Python](https://www.python.org/downloads/) 3.11 or newer, if you don't have it.
2. On this GitHub page, choose **Code > Download ZIP**, then unzip it. On Windows, right-click the file and choose **Extract All**.
3. Open the unzipped folder and double-click:
   - **Windows:** `Start KemptLeaf.bat`
   - **macOS:** `Start KemptLeaf.command`

Your browser opens with KemptLeaf ready to use. The first start needs the internet and takes a little longer, because it downloads what it needs. After that it works offline. Keep the small text window open while you use KemptLeaf, and close it to stop.

Your computer may warn you about a file from the internet. On Windows, choose **More info** or **Run** if you trust it. On macOS, right-click the file and choose **Open**, or allow it under **System Settings > Privacy & Security**.

## Use it on a phone

The phone version does the same two jobs inside your phone's browser. It lives in the [docs](docs) folder, ready for GitHub Pages. Open its web address on your phone, then add it to your home screen:

- **iPhone:** in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** in Chrome, tap the menu, then **Add to Home screen** or **Install app**.

It then works without internet. Your photos are never uploaded: the page is blocked from sending data anywhere.

It differs from the computer version in a few ways: hidden metadata is always removed, photos above 16 megapixels are reduced to that size, and which formats work depends on the phone's browser. Safari opens HEIC photos but can't save WebP, for example.

## Start it with commands instead

**Windows (PowerShell)**

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python run.py
```

**macOS (Terminal)**

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python run.py
```

KemptLeaf opens at <http://127.0.0.1:5127>. If that port is busy, it uses the next free one and prints the address. Press `Ctrl+C` to stop it.

### iPhone HEIC photos (optional)

To open `.heic` files on a computer, start KemptLeaf once, close it, then install the add-on from a terminal in its folder. Use the first command on Windows and the second on macOS.

```powershell
.venv\Scripts\python -m pip install -r requirements-heic.txt
```

```bash
.venv/bin/python -m pip install -r requirements-heic.txt
```

## Good to know

- **Limits:** 50 MB and 60 megapixels per photo, 30 photos at a time.
- **Size goals are per photo**, not for the whole batch. If a photo can't reach the goal, its result says so.
- **What stripping removes:** hidden data inside the file. It can't hide things visible in the picture, such as a street sign, or a name in the filename.
- **PNG files** keep full quality, so photos saved as PNG stay large. Choose JPG for the smallest files.
- **Animated images** are saved as a still of the first frame.

## Keep it up to date

Image libraries get security fixes regularly. Every so often, download the latest KemptLeaf and run the install command from the setup section again. If you maintain a copy, watch for GitHub's Dependabot alerts, update the versions in the `requirements` files, and run the tests.

## Limitations and no warranty

- KemptLeaf is free software provided "as is", with no warranty of any kind. See the [license](LICENSE).
- Open a result and check it before relying on it, especially for official forms or sensitive documents.
- Black-and-white cleanup can lose faint pencil marks or light ink. Keep your originals.
- It is a personal tool for one computer. Don't put it on the internet or a shared server.

See [SECURITY.md](SECURITY.md) for what it does and doesn't protect against.

## Small and permissive on purpose

KemptLeaf is [MIT licensed](LICENSE), and the standard install uses only permissively licensed packages: Flask and Pillow, plus the small libraries Flask needs. That means you can use, change and share it freely.

Every package and its license is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

HEIC support is separate for that reason. The `pillow-heif` code is BSD licensed, but its prebuilt downloads [include GPL and LGPL libraries](https://github.com/bigcat88/pillow_heif/blob/master/LICENSES_bundled.txt). Using it on your own computer is fine. If you redistribute KemptLeaf bundled with it, check those terms first.

It does two things and aims to do them well, so it is unlikely to grow into a general converter.

## Run the tests

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
```

On macOS, use `.venv/bin/python` instead. The test images are generated in memory. HEIC tests are skipped if the add-on isn't installed.

The phone version has its own tests, which need [Node.js](https://nodejs.org/):

```powershell
node --test tests/phone/phone.test.mjs
```
