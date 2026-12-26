"""CPU-only Qwen inference. Model downloads carry no user data or credentials."""

import atexit
import ctypes
import hashlib
import json
import os
import tempfile
from functools import lru_cache
from pathlib import Path
from threading import Lock

import httpx
from fastapi import HTTPException

NAME = "embedded:qwen3"
URL = (
    "https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/"
    "50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf"
)
SHA = "ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a"
SIZE = 396705472
CONTEXT = 4096
_lock = Lock()


def _download(f):
    digest = hashlib.sha256()
    with httpx.stream("GET", URL, follow_redirects=True, trust_env=False, timeout=25) as r:
        r.raise_for_status()
        for block in r.iter_bytes(1024 * 256):
            if f.tell() + len(block) > SIZE:
                raise ValueError("Oversize model")
            f.write(block)
            digest.update(block)
    if f.tell() != SIZE or digest.hexdigest() != SHA:
        raise ValueError("Invalid model download")
    f.flush()


def weights():
    directory = Path(os.getenv("BIZPILOT_MODEL_CACHE") or tempfile.gettempdir())
    path = directory / "qwen3-0.6b.gguf"
    if path.is_file():
        with path.open("rb") as cached:
            if hashlib.file_digest(cached, "sha256").hexdigest() == SHA:
                return path
        raise ValueError("Invalid model cache")
    directory.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as output:
        partial = Path(output.name)
    try:
        with partial.open("wb") as f:
            _download(f)
        partial.replace(path)
        return path
    finally:
        partial.unlink(missing_ok=True)


@lru_cache(maxsize=1)
def _runtime():
    # Load bundled Linux dependencies explicitly on hosts without an rpath.
    native = Path(__file__).resolve().parents[2] / "llama_cpp" / "lib"
    if native.is_dir():
        for name in ("libggml-base.so.0", "libggml-cpu.so.0", "libggml.so.0"):
            ctypes.CDLL(str(native / name), mode=ctypes.RTLD_GLOBAL)
    from llama_cpp import Llama

    # llama.cpp synchronizes every layer across threads. On a shared single
    # CPU the waits can cost more than generation itself.
    threads = 1 if os.getenv("VERCEL") == "1" else 2
    options = dict(
        n_ctx=CONTEXT,
        n_threads=threads,
        n_threads_batch=threads,
        n_batch=256,
        verbose=False,
    )
    if os.getenv("VERCEL") == "1":
        # The serverless filesystem is too small for the weights. llama.cpp
        # retains the read-only mapping after the original descriptor closes.
        with os.fdopen(os.memfd_create("qwen3"), "wb") as f:
            _download(f)
            instance = Llama(model_path=f"/proc/self/fd/{f.fileno()}", **options)
    else:
        instance = Llama(model_path=str(weights()), **options)
    atexit.register(instance.close)
    return instance


def _prompt(llm, messages, limit):
    # Apply Qwen's non-thinking template. Only server code supplies role markers.
    def encode(value, special=False):
        return llm.tokenize(value.encode("utf-8"), add_bos=False, special=special)

    def turn(message):
        role = message["role"]
        if role not in ("system", "user", "assistant"):
            raise ValueError("Unknown role")
        return (
            encode(f"<|im_start|>{role}\n", True)
            + encode(message["content"])
            + encode("<|im_end|>\n", True)
        )

    system = turn(messages[0])
    last = turn(messages[-1]) + encode("<|im_start|>assistant\n<think>\n\n</think>\n\n", True)
    available = CONTEXT - limit - len(system) - len(last) - 2
    if available < 0:
        raise HTTPException(422, "Too much text for the compact model. Shorten the input and retry.")
    history = []
    for i in range(len(messages) - 3, 0, -2):
        pair = turn(messages[i]) + turn(messages[i + 1])
        if len(pair) > available:
            break
        history = pair + history
        available -= len(pair)
    return system + history + last


def _grammar_schema(value):
    # llama.cpp expands long bounded strings into thousands of nested rules.
    # Keep the token cap here and enforce exact field lengths in the caller.
    if isinstance(value, dict):
        return {
            key: _grammar_schema(item)
            for key, item in value.items()
            if key != "maxLength" or not isinstance(item, int) or item <= 64
        }
    if isinstance(value, list):
        return [_grammar_schema(item) for item in value]
    return value


def stream(messages, *, max_tokens=384, schema=None):
    # llama.cpp owns a mutable token cache. Never share a generation across requests.
    if not _lock.acquire(timeout=4):
        raise HTTPException(429, "The AI is busy. Please retry in a few seconds.")
    try:
        llm = _runtime()
        from llama_cpp import LlamaGrammar

        prompt = _prompt(llm, messages, max_tokens)
        grammar = (
            LlamaGrammar.from_json_schema(json.dumps(_grammar_schema(schema)), verbose=False)
            if schema
            else None
        )
        llm.reset()
        result = llm.create_completion(
            prompt,
            stream=True,
            max_tokens=max_tokens,
            temperature=0.25,
            repeat_penalty=1.1,
            stop=["<|im_end|>", "<|im_start|>"],
            grammar=grammar,
        )
        finished = False
        for packet in result:
            choice = packet["choices"][0]
            if choice["text"]:
                yield choice["text"]
            if choice.get("finish_reason"):
                finished = choice["finish_reason"] == "stop"
        if not finished:
            raise HTTPException(502, "The AI ran out of space. Try a more focused question.")
    except HTTPException:
        raise
    except Exception as exc:
        import logging

        logging.getLogger(__name__).warning("Embedded inference failed: %s", type(exc).__name__)
        raise HTTPException(503, "The AI could not start. Retry shortly.") from None
    finally:
        _lock.release()
