"""Blocks and counts outbound network connections made by this Python process.

Active from the moment the speech model is loaded (a first run may have to download it), or from
the very start with HEARTH_OFFLINE=1. This is a Python-level guard: it covers sockets, name lookups
and asyncio, which is everything Hearth and its Python dependencies use, but it is not a firewall.
Native code inside a library could bypass it.
"""
import asyncio
import functools
import ipaddress
import logging
import os
import socket

logger = logging.getLogger(__name__)

STRICT = os.environ.get("HEARTH_OFFLINE", "").lower() in ("1", "true", "yes")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
if STRICT:
    # Must be set before huggingface_hub is imported; also stops its native downloader.
    os.environ["HF_HUB_OFFLINE"] = "1"

_originals = {}
_allowed_hosts = set()
_blocked = 0


def is_local(host) -> bool:
    if host in (None, "", b"", "localhost") or host in _allowed_hosts:
        return True
    try:
        ip = ipaddress.ip_address(host.decode() if isinstance(host, bytes) else host)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_unspecified


def _refuse_if_remote(address):
    global _blocked
    host = address[0] if isinstance(address, tuple) else None  # a str address is a Unix socket path
    if not is_local(host):
        _blocked += 1
        logger.warning(f"Blocked an outbound network connection to {host}")
        raise PermissionError(f"Hearth is offline: blocked a connection to {host}")


def _guarded(original, address_index):
    @functools.wraps(original)
    def wrapper(*args, **kwargs):
        if len(args) > address_index:
            _refuse_if_remote(args[address_index])
        return original(*args, **kwargs)
    return wrapper


def _guarded_sendto(original):
    @functools.wraps(original)
    def wrapper(self, data, *rest):
        _refuse_if_remote(rest[-1])
        return original(self, data, *rest)
    return wrapper


def _guarded_lookup(original):
    @functools.wraps(original)
    def wrapper(host, *args, **kwargs):
        try:
            ipaddress.ip_address(host)  # already an address: connecting to it is what gets checked
        except ValueError:
            _refuse_if_remote((host,))
        return original(host, *args, **kwargs)
    return wrapper


def install(allowed_hosts=()):
    _allowed_hosts.update(allowed_hosts)
    if _originals:
        return
    targets = [
        (socket.socket, "connect", lambda f: _guarded(f, 1)),
        (socket.socket, "connect_ex", lambda f: _guarded(f, 1)),
        (socket.socket, "sendto", _guarded_sendto),
        (socket, "getaddrinfo", _guarded_lookup),
    ]
    if hasattr(asyncio, "ProactorEventLoop"):
        targets.append((asyncio.ProactorEventLoop, "sock_connect", lambda f: _guarded(f, 2)))
    for owner, name, wrap in targets:
        _originals[owner, name] = getattr(owner, name)
        setattr(owner, name, wrap(_originals[owner, name]))


def uninstall():
    for (owner, name), original in _originals.items():
        setattr(owner, name, original)
    _originals.clear()
    _allowed_hosts.clear()


def status() -> dict:
    return {
        "guard_active": bool(_originals),
        "strict": STRICT,
        "blocked_attempts": _blocked,
        "allowed_remote_hosts": sorted(h for h in _allowed_hosts),
    }
