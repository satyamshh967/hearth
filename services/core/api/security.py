"""Request gatekeeping for the local API.

Two threats: (1) any website open in the user's browser can send requests to
http://127.0.0.1:8000, and (2) any device on the same Wi-Fi can reach the server
when it is bound to 0.0.0.0. Browsers always send an Origin header on cross-site
requests and WebSocket handshakes, so we refuse foreign origins; remote (non-loopback)
clients must also present the pairing token shown in the table-mic QR code.
"""
import ipaddress
import os
import secrets
from typing import Optional
from urllib.parse import urlsplit

PAIRING_TOKEN: str = os.environ.get("HEARTH_PAIRING_TOKEN") or secrets.token_urlsafe(16)

# Vite dev server proxies the UI from :5173, so its Origin differs from the backend's Host.
EXTRA_ORIGINS = {
    o.strip()
    for o in os.environ.get("HEARTH_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
}

LOOPBACK = {"127.0.0.1", "::1", "localhost"}


def is_loopback(client_host: Optional[str]) -> bool:
    return client_host in LOOPBACK or (client_host or "").startswith("127.")


def origin_allowed(origin: Optional[str], host_header: Optional[str]) -> bool:
    if not origin:
        return True  # not a browser cross-site request (curl, scripts, same-origin GET)
    if origin in EXTRA_ORIGINS:
        return True
    return bool(host_header) and urlsplit(origin).netloc.lower() == host_header.lower()


def host_is_an_address(host_header: Optional[str]) -> bool:
    """DNS rebinding: a website can make its own domain resolve to 127.0.0.1, so a request that seems
    to come from this machine is only trusted when it was addressed to localhost or to an IP address."""
    name = urlsplit(f"//{host_header or ''}").hostname or ""
    if name == "localhost":
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


def token_ok(token: Optional[str]) -> bool:
    return bool(token) and secrets.compare_digest(token, PAIRING_TOKEN)


def refusal_reason(client_host: Optional[str], origin: Optional[str], host_header: Optional[str],
                   token: Optional[str]) -> Optional[str]:
    """None if the request may proceed, otherwise a short reason."""
    if not origin_allowed(origin, host_header):
        return "foreign origin"
    if token_ok(token):
        return None
    if not is_loopback(client_host):
        return "pairing token required"
    if not host_is_an_address(host_header):
        return "unknown host name"
    return None
