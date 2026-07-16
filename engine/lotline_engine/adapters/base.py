"""Adapter contract.

An adapter knows how to talk to one *kind* of source (Socrata, ArcGIS, RSS,
CSV, REST) and returns raw records plus a new incremental watermark. Adding a
new county means writing a SourceConfig — a new adapter class is only needed
for a genuinely new protocol.

Adapters must only touch publicly accessible endpoints: no authentication
bypass, no rate-limit evasion (page sizes stay small and polls are scheduled
adaptively), no fabricated data.
"""

from __future__ import annotations

import abc
import ipaddress
import socket

import httpx

from ..models import FetchBatch, SourceConfig

DEFAULT_TIMEOUT_S = 20.0
USER_AGENT = "lotline-engine/0.1 (public-records research; contact: site operator)"
MAX_REDIRECTS = 5
# A hostile upstream can return an unbounded body; cap what we will buffer.
MAX_RESPONSE_BYTES = 50 * 1024 * 1024

_BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal")


def _is_private_ip(ip: str) -> bool:
    try:
        return not ipaddress.ip_address(ip).is_global
    except ValueError:
        return True  # unparseable → treat as unsafe


def guard_request(request: httpx.Request) -> None:
    """SSRF guard, fired on every request INCLUDING redirect hops: a
    compromised source returning a 3xx (or an injected href on an index page)
    must not be able to pivot the engine into loopback/link-local/private/
    metadata targets. Mirrors src/lib/ai/safe-fetch.ts on the Next.js side.
    """
    if request.url.scheme not in ("http", "https"):
        raise httpx.RequestError(f"blocked non-HTTP scheme: {request.url.scheme!r}", request=request)
    host = (request.url.host or "").strip("[]").lower()
    if not host:
        raise httpx.RequestError("blocked request with no host", request=request)
    if host == "localhost" or host.endswith(_BLOCKED_HOST_SUFFIXES):
        raise httpx.RequestError(f"blocked internal host: {host}", request=request)
    try:
        addresses = [str(ipaddress.ip_address(host))]
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, None)
        except OSError as e:
            raise httpx.RequestError(f"cannot resolve {host}: {e}", request=request) from e
        addresses = [info[4][0] for info in infos]
    for addr in addresses:
        if _is_private_ip(addr):
            raise httpx.RequestError(f"blocked private address for {host}: {addr}", request=request)


class SourceAdapter(abc.ABC):
    kind: str = "abstract"

    def __init__(self, client: httpx.Client | None = None):
        self._owns_client = client is None
        self.client = client or httpx.Client(
            timeout=DEFAULT_TIMEOUT_S,
            headers={"User-Agent": USER_AGENT},
            follow_redirects=True,
            max_redirects=MAX_REDIRECTS,
            event_hooks={"request": [guard_request]},
        )

    def close(self) -> None:
        """Close the HTTP client if this adapter created it; callers that
        passed a shared client keep ownership of it."""
        if self._owns_client:
            self.client.close()

    def get(self, url: str, params: dict | None = None) -> httpx.Response:
        """GET with the body streamed under MAX_RESPONSE_BYTES so a hostile
        upstream can't exhaust memory before parsing even starts."""
        with self.client.stream("GET", url, params=params) as resp:
            body = bytearray()
            for chunk in resp.iter_bytes():
                body.extend(chunk)
                if len(body) > MAX_RESPONSE_BYTES:
                    raise ValueError(f"response exceeded {MAX_RESPONSE_BYTES} bytes: {url}")
        # iter_bytes already decoded any content-encoding, so those headers
        # must not survive into the rebuilt response
        headers = {
            k: v for k, v in resp.headers.items()
            if k.lower() not in ("content-encoding", "content-length", "transfer-encoding")
        }
        return httpx.Response(
            resp.status_code, headers=headers, content=bytes(body), request=resp.request
        )

    @abc.abstractmethod
    def fetch(self, cfg: SourceConfig, watermark: str | None) -> FetchBatch:
        """Fetch records newer than `watermark` (or a bounded head page if None)."""
        raise NotImplementedError
