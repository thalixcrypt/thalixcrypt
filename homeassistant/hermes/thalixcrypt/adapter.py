# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Djordje Pavlovic
"""thalixcrypt platform adapter (Hermes plugin).

thalixcrypt is an end-to-end encrypted messenger (MLS with X-Wing). The
encryption core is JavaScript, so this plugin starts the small thalixcrypt
bot (``bot.js`` next to this file, needs Node.js 18+) as a child process and
talks to it only via 127.0.0.1:

    GET  /events?after=<n>&wait=<s>   incoming messages (long poll)
    POST /send {to, text}             send an encrypted message
    GET  /status                      bot name and accepted contacts

The bot keeps its account, keys and an API token in
``~/.hermes/thalixcrypt/`` (mode 0600). On first start it creates its own
account (random password) and sends a contact request to every allowed user.

Environment variables (``~/.hermes/.env``):

    THALIXCRYPT_BOT_NAME       Username of the bot account (required)
    THALIXCRYPT_ALLOWED_USERS  Comma-separated usernames allowed to chat (required)
    THALIXCRYPT_HOME_CHANNEL   Username for cron delivery (default: first allowed)
    THALIXCRYPT_GREETING       First message after a contact request was accepted
    THALIXCRYPT_API_PORT       Local port (default 8791)
    THALIXCRYPT_NODE           Path to node (default: node from PATH)
    THALIXCRYPT_SERVER         Server (testing only, default https://thalixcrypt.de)
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    import httpx
    HTTPX_AVAILABLE = True
except ImportError:
    HTTPX_AVAILABLE = False
    httpx = None  # type: ignore[assignment]

from gateway.config import Platform, PlatformConfig
from gateway.platforms.base import (
    BasePlatformAdapter,
    MessageEvent,
    MessageType,
    SendResult,
)

logger = logging.getLogger(__name__)

MAX_MESSAGE_LENGTH = 4000
DEFAULT_PORT = 8791
BOT_JS = Path(__file__).with_name("bot.js")
POLL_WAIT_SECONDS = 25
RESTART_DELAY_SECONDS = 5


def _data_dir() -> Path:
    try:
        from hermes_constants import get_hermes_home
        home = Path(get_hermes_home())
    except Exception:
        home = Path(os.path.expanduser(os.getenv("HERMES_HOME", "~/.hermes")))
    return home / "thalixcrypt"


def _allowed() -> List[str]:
    return [u.strip().lstrip("@") for u in os.getenv("THALIXCRYPT_ALLOWED_USERS", "").split(",") if u.strip()]


def _port() -> int:
    try:
        return int(os.getenv("THALIXCRYPT_API_PORT", "") or DEFAULT_PORT)
    except ValueError:
        return DEFAULT_PORT


def _api_base() -> str:
    return f"http://127.0.0.1:{_port()}"


def _api_token() -> str:
    try:
        return (_data_dir() / "api-token").read_text().strip()
    except OSError:
        return ""


def _node() -> Optional[str]:
    return os.getenv("THALIXCRYPT_NODE", "").strip() or shutil.which("node")


def check_requirements() -> bool:
    """Passive check: httpx, node, bot.js and the two required settings."""
    return bool(
        HTTPX_AVAILABLE
        and _node()
        and BOT_JS.exists()
        and os.getenv("THALIXCRYPT_BOT_NAME", "").strip()
        and _allowed()
    )


def validate_config(config) -> bool:
    return bool(os.getenv("THALIXCRYPT_BOT_NAME", "").strip() and _allowed())


def is_connected(config) -> bool:
    return validate_config(config)


class ThalixcryptAdapter(BasePlatformAdapter):
    """Runs bot.js and bridges its local API to the Hermes gateway."""

    MAX_MESSAGE_LENGTH = MAX_MESSAGE_LENGTH

    def __init__(self, config: PlatformConfig):
        super().__init__(config=config, platform=Platform("thalixcrypt"))
        self._proc: Optional[asyncio.subprocess.Process] = None
        self._watch_task: Optional[asyncio.Task] = None
        self._poll_task: Optional[asyncio.Task] = None
        self._client: Optional["httpx.AsyncClient"] = None
        self._after = 0

    # -- Bot process --------------------------------------------------------

    def _write_options(self) -> Path:
        data = _data_dir()
        data.mkdir(mode=0o700, parents=True, exist_ok=True)
        opts: Dict[str, Any] = {
            "name": os.getenv("THALIXCRYPT_BOT_NAME", "").strip(),
            "allowed_users": _allowed(),
            "greeting": True,
        }
        greeting = os.getenv("THALIXCRYPT_GREETING", "").strip()
        if greeting:
            opts["greeting_text"] = greeting
        server = os.getenv("THALIXCRYPT_SERVER", "").strip()
        if server:
            opts["server"] = server
        path = data / "options.json"
        path.write_text(json.dumps(opts, ensure_ascii=False, indent=1))
        path.chmod(0o600)
        return data

    async def _start_bot(self) -> None:
        data = self._write_options()
        env = {k: v for k, v in os.environ.items() if not k.startswith(("SUPERVISOR_", "THX_HA_"))}
        env.update({"THX_DATA": str(data), "THX_API_PORT": str(_port())})
        log = os.fdopen(os.open(data / "bot.log", os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "ab")
        self._proc = await asyncio.create_subprocess_exec(
            _node(), str(BOT_JS), env=env, stdout=log, stderr=log, stdin=asyncio.subprocess.DEVNULL,
        )
        log.close()
        logger.info("[%s] bot.js started (pid %s), log: %s", self.name, self._proc.pid, data / "bot.log")

    async def _watch_bot(self) -> None:
        """Restart bot.js if it exits while the adapter is running."""
        while self._running:
            if self._proc is None:
                await self._start_bot()
            code = await self._proc.wait()
            if not self._running:
                return
            logger.warning("[%s] bot.js exited (%s) – restarting in %ds", self.name, code, RESTART_DELAY_SECONDS)
            self._proc = None
            await asyncio.sleep(RESTART_DELAY_SECONDS)

    async def _wait_ready(self, seconds: float = 60) -> bool:
        loop = asyncio.get_running_loop()
        end = loop.time() + seconds
        while loop.time() < end:
            if self._proc is not None and self._proc.returncode is not None:
                return False
            tok = _api_token()
            if tok:
                try:
                    r = await self._client.get(f"{_api_base()}/status", headers=self._headers(), timeout=5)
                    if r.status_code == 200:
                        return True
                except Exception:
                    pass
            await asyncio.sleep(1)
        return False

    def _headers(self) -> Dict[str, str]:
        return {"Authorization": f"Bearer {_api_token()}"}

    # -- Connection lifecycle -----------------------------------------------

    async def connect(self, *, is_reconnect: bool = False) -> bool:
        if not check_requirements():
            logger.warning("[%s] Not configured (THALIXCRYPT_BOT_NAME / THALIXCRYPT_ALLOWED_USERS, node, httpx)", self.name)
            return False
        self._client = httpx.AsyncClient(timeout=None)
        self._mark_connected()
        await self._start_bot()
        if not await self._wait_ready():
            logger.error("[%s] bot.js did not start – see %s", self.name, _data_dir() / "bot.log")
            await self.disconnect()
            return False
        self._watch_task = asyncio.create_task(self._watch_bot())
        self._poll_task = asyncio.create_task(self._poll_loop())
        logger.info("[%s] Connected as %s", self.name, os.getenv("THALIXCRYPT_BOT_NAME"))
        return True

    async def disconnect(self) -> None:
        self._mark_disconnected()
        for task in (self._poll_task, self._watch_task):
            if task:
                task.cancel()
                try:
                    await task
                except (asyncio.CancelledError, Exception):
                    pass
        self._poll_task = self._watch_task = None
        if self._proc is not None and self._proc.returncode is None:
            self._proc.terminate()
            try:
                await asyncio.wait_for(self._proc.wait(), 10)
            except asyncio.TimeoutError:
                self._proc.kill()
        self._proc = None
        if self._client:
            await self._client.aclose()
            self._client = None
        logger.info("[%s] Disconnected", self.name)

    # -- Inbound ------------------------------------------------------------

    async def _poll_loop(self) -> None:
        while self._running:
            try:
                r = await self._client.get(
                    f"{_api_base()}/events",
                    params={"after": self._after, "wait": POLL_WAIT_SECONDS},
                    headers=self._headers(),
                    timeout=POLL_WAIT_SECONDS + 15,
                )
                if r.status_code != 200:
                    raise RuntimeError(f"HTTP {r.status_code}")
                data = r.json()
                if data.get("last", 0) < self._after:
                    self._after = 0  # bot restarted, numbering starts again
                    continue
                for ev in data.get("events", []):
                    self._after = max(self._after, int(ev.get("seq", 0)))
                    await self._on_event(ev)
            except asyncio.CancelledError:
                return
            except Exception as e:
                if not self._running:
                    return
                logger.debug("[%s] poll: %s", self.name, e)
                await asyncio.sleep(3)

    async def _on_event(self, ev: Dict[str, Any]) -> None:
        text = (ev.get("text") or "").strip()
        sender = (ev.get("from") or "").strip()
        if not text or not sender:
            return
        # Gateway allowlists compare exactly; use the spelling from THALIXCRYPT_ALLOWED_USERS.
        user_id = next((u for u in _allowed() if u.lower() == sender.lower()), sender)
        source = self.build_source(
            chat_id=sender.lower(), chat_name=user_id, chat_type="dm", user_id=user_id, user_name=user_id,
        )
        try:
            ts = datetime.fromtimestamp(int(ev.get("ts", 0)) / 1000, tz=timezone.utc)
        except (ValueError, OSError, TypeError):
            ts = datetime.now(tz=timezone.utc)
        await self.handle_message(MessageEvent(
            text=text, message_type=MessageType.TEXT, source=source,
            message_id=str(ev.get("id") or ev.get("seq")), raw_message=ev, timestamp=ts,
        ))

    # -- Outbound -----------------------------------------------------------

    async def send(self, chat_id: str, content: str, reply_to: Optional[str] = None,
                   metadata: Optional[Dict[str, Any]] = None) -> SendResult:
        if not self._client:
            return SendResult(success=False, error="not connected")
        res = await _post_send(self._client, chat_id, content)
        if res.get("success"):
            return SendResult(success=True, message_id=res.get("message_id"))
        return SendResult(success=False, error=res.get("error"))

    async def send_typing(self, chat_id: str, metadata=None) -> None:
        pass

    async def get_chat_info(self, chat_id: str) -> Dict[str, Any]:
        return {"name": chat_id, "type": "dm"}


async def _post_send(client, chat_id: str, message: str) -> Dict[str, Any]:
    try:
        r = await client.post(
            f"{_api_base()}/send",
            json={"to": chat_id, "text": message},
            headers={"Authorization": f"Bearer {_api_token()}"},
            timeout=60,
        )
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        if r.status_code == 200 and data.get("ok"):
            return {"success": True, "platform": "thalixcrypt", "chat_id": chat_id, "message_id": data.get("id")}
        hint = {"not_contact": f"{chat_id} has not accepted the bot's contact request yet",
                "not_allowed": f"{chat_id} is not in THALIXCRYPT_ALLOWED_USERS"}.get(data.get("error"), "")
        return {"error": f"thalixcrypt HTTP {r.status_code}: {hint or data.get('error') or r.text[:200]}"}
    except Exception as e:
        return {"error": f"thalixcrypt send failed (is the gateway running?): {e}"}


def _env_enablement() -> dict | None:
    name = os.getenv("THALIXCRYPT_BOT_NAME", "").strip()
    allowed = _allowed()
    if not name or not allowed:
        return None
    home = os.getenv("THALIXCRYPT_HOME_CHANNEL", "").strip().lstrip("@") or allowed[0]
    return {"bot_name": name, "home_channel": {"chat_id": home.lower(), "name": home}}


async def _standalone_send(pconfig, chat_id: str, message: str, *, thread_id: Optional[str] = None,
                           media_files: Optional[List[str]] = None, force_document: bool = False) -> Dict[str, Any]:
    """Cron outside the gateway process: the bot runs inside the gateway, so send through its local API."""
    if not HTTPX_AVAILABLE:
        return {"error": "thalixcrypt standalone send: httpx not installed"}
    target = chat_id or os.getenv("THALIXCRYPT_HOME_CHANNEL", "").strip() or (_allowed() or [""])[0]
    async with httpx.AsyncClient() as client:
        last: Dict[str, Any] = {}
        for i in range(0, len(message), MAX_MESSAGE_LENGTH):
            last = await _post_send(client, target, message[i:i + MAX_MESSAGE_LENGTH])
            if not last.get("success"):
                return last
        return last


def register(ctx) -> None:
    ctx.register_platform(
        name="thalixcrypt",
        label="thalixcrypt",
        adapter_factory=lambda cfg: ThalixcryptAdapter(cfg),
        check_fn=check_requirements,
        validate_config=validate_config,
        is_connected=is_connected,
        required_env=["THALIXCRYPT_BOT_NAME", "THALIXCRYPT_ALLOWED_USERS"],
        install_hint="Node.js 18+ (sudo apt install nodejs) – httpx is already a Hermes dependency",
        env_enablement_fn=_env_enablement,
        cron_deliver_env_var="THALIXCRYPT_HOME_CHANNEL",
        standalone_sender_fn=_standalone_send,
        allowed_users_env="THALIXCRYPT_ALLOWED_USERS",
        allow_all_env="THALIXCRYPT_ALLOW_ALL_USERS",
        max_message_length=MAX_MESSAGE_LENGTH,
        emoji="🔐",
        pii_safe=True,
        allow_update_command=True,
        platform_hint=(
            "You are chatting via thalixcrypt, an end-to-end encrypted messenger. "
            "Messages are shown as plain text: no Markdown tables, headings or code fences; "
            "use short paragraphs and simple dashes for lists. Text only, no attachments."
        ),
    )
