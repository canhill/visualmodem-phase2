from __future__ import annotations

import http.server
import os
import socket
import ssl
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent
CERT_DIR = ROOT / ".cert"
CERT_FILE = CERT_DIR / "visualmodem.crt"
KEY_FILE = CERT_DIR / "visualmodem.key"
PORT = int(os.environ.get("PORT", "5443"))


def local_ip() -> str:
    try:
        en0_ip = subprocess.check_output(["ipconfig", "getifaddr", "en0"], text=True, timeout=0.5).strip()
        if en0_ip:
            return en0_ip
    except (OSError, subprocess.SubprocessError):
        pass

    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    probe.settimeout(0.5)
    try:
        probe.connect(("8.8.8.8", 80))
        return probe.getsockname()[0]
    except OSError:
        hostname = socket.gethostname()
        try:
            return socket.gethostbyname(hostname)
        except OSError:
            return "127.0.0.1"
    finally:
        probe.close()


def ensure_cert() -> None:
    CERT_DIR.mkdir(exist_ok=True)
    if CERT_FILE.exists() and KEY_FILE.exists():
        return
    ip = local_ip()
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "365",
            "-keyout",
            str(KEY_FILE),
            "-out",
            str(CERT_FILE),
            "-subj",
            "/CN=VisualModem Local",
            "-addext",
            f"subjectAltName=DNS:localhost,IP:127.0.0.1,IP:{ip}",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def main() -> None:
    print("Starting VisualModem Phase 2 HTTPS server...", flush=True)
    ensure_cert()
    print("Certificate ready.", flush=True)
    ip = local_ip()
    print(f"Local IP detected: {ip}", flush=True)
    handler = http.server.SimpleHTTPRequestHandler
    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), handler)
    print(f"Listening socket created on port {PORT}.", flush=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(CERT_FILE, KEY_FILE)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    print("VisualModem Phase 2 is running:", flush=True)
    print(f"  This Mac: https://127.0.0.1:{PORT}", flush=True)
    print(f"  Browser/Phone: https://{ip}:{PORT}", flush=True)
    print("If the browser warns about the certificate, choose to continue for local testing.", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    os.chdir(ROOT)
    main()
