# Security

KemptLeaf is a personal tool. The sections below describe the computer version, which runs on one computer for the person sitting at it. The phone version has its own section.

## What it protects against

- **Other devices:** the server listens only on `127.0.0.1`, so nothing else on your network can connect.
- **Websites you visit:** requests must be addressed to KemptLeaf's exact address, come from its own page, and carry a secret that changes every time it starts.
- **Harmful files:** files are checked by decoding them, not by their name. File size, image dimensions and the number of files are limited.
- **Leftover copies:** photos are handled in memory. KemptLeaf doesn't save or log them, and tells the browser not to cache them.
- **Hidden photo data:** location, camera details, embedded previews, comments and similar data are left out of results, unless you turn that option off.

## What it doesn't protect against

- Malware, or other people using your computer or account. Programs on the same computer can reach KemptLeaf too.
- Unknown flaws in the image libraries it uses. Keep them up to date.
- Anything visible in the picture, such as faces, addresses or signs.
- Copies outside KemptLeaf: your originals, your downloads folder, cloud backups, or memory the operating system writes to disk.

## The phone version

The phone version is a web page that does all its work inside the browser. Its security policy blocks the page from sending data anywhere, and only the app's own files are saved for offline use. You are trusting whoever hosts the page you open, so use the official address or host your own copy.

## Don't expose the computer version to the internet

Don't change the address to `0.0.0.0`, forward its port, or put it behind a public proxy or tunnel. It has no user accounts and wasn't designed for that.

## Reporting a problem

Please report vulnerabilities privately: on this repository's GitHub page, open the **Security** tab and choose **Report a vulnerability**. Describe the steps to reproduce it, and don't attach personal photos. If that option isn't available, open an issue asking for a private contact, without including details.

Only the latest version receives fixes.
