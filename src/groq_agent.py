"""
src/groq_agent.py
-----------------
Parallel multi-agent LLM inference wrapper targeting **Llama-3.3-70B-Instruct**.

Supports ANY OpenAI-compatible provider (Groq, OpenRouter, Together, Fireworks,
NVIDIA NIM, DeepInfra, HuggingFace Router, self-hosted vLLM) with zero extra SDK
dependencies (uses stdlib urllib + httpx if available, or Groq SDK when using Groq).

Environment variables (.env):
  LLM_API_KEY      - API key for your chosen provider (falls back to GROQ_API_KEY)
  LLM_BASE_URL     - OpenAI-compatible base URL (optional; auto-detected for gsk_* keys)
  LLM_MODEL        - Default: Llama-3.3-70B-Instruct
                     (auto-maps to llama-3.3-70b-versatile on Groq API)
  LLM_MAX_WORKERS  - Parallel agent call concurrency (default: 4)
"""

import concurrent.futures
import json
import logging
import os
import re
import time
import httpx
from dotenv import load_dotenv

from src.agents import AGENTS
from src.sectors import CANONICAL_SECTORS, normalize_sector

load_dotenv(override=True)

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"
NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"
GROQ_LLAMA_33_MODEL = "llama-3.3-70b-versatile"

# Backwards-compatible exports
MODEL_PRIMARY = os.getenv("LLM_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
MODEL_SECONDARY = os.getenv("LLM_MODEL_SECONDARY", "").strip()
AVAILABLE_MODELS = {"nemotron-3.5-super-120b": MODEL_PRIMARY}
if MODEL_SECONDARY:
    AVAILABLE_MODELS["secondary"] = MODEL_SECONDARY


def get_llm_config() -> dict:
    """
    Resolve API key, base URL, model ID, and concurrency from environment.
    Priority:
      1. Explicit LLM_API_KEY (+ optional LLM_BASE_URL / LLM_MODEL)
      2. NVIDIA_API_KEY (uses https://integrate.api.nvidia.com/v1 and nemotron-3.5-super-vl-120b-a12b)
      3. GROQ_API_KEY (legacy fallback)
    """
    llm_key = os.getenv("LLM_API_KEY", "").strip()
    nvidia_key = os.getenv("NVIDIA_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    base_url = os.getenv("LLM_BASE_URL", "").strip().rstrip("/")
    model = os.getenv("LLM_MODEL", "").strip()

    if llm_key:
        api_key = llm_key
        if not base_url:
            if api_key.startswith("nvapi-"):
                base_url = NVIDIA_BASE_URL
            elif api_key.startswith("gsk_"):
                base_url = GROQ_BASE_URL
            else:
                base_url = NVIDIA_BASE_URL
        if not model:
            model = DEFAULT_MODEL
    elif nvidia_key:
        api_key = nvidia_key
        base_url = base_url or NVIDIA_BASE_URL
        model = model or DEFAULT_MODEL
    else:
        api_key = groq_key
        base_url = base_url or GROQ_BASE_URL
        model = model or GROQ_LLAMA_33_MODEL

    # Normalize bare nemotron model name if user omits the "nvidia/" prefix
    if "integrate.api.nvidia.com" in base_url and model == "nemotron-3.5-super-vl-120b-a12b":
        model = DEFAULT_MODEL

    # Groq serves Llama 3.3 70B Instruct under the model ID "llama-3.3-70b-versatile"
    if "api.groq.com" in base_url and model.lower() in (
        "llama-3.3-70b-instruct",
        "meta-llama/llama-3.3-70b-instruct",
    ):
        model = GROQ_LLAMA_33_MODEL

    try:
        max_workers = max(1, min(16, int(os.getenv("LLM_MAX_WORKERS", "4"))))
    except ValueError:
        max_workers = 4

    provider = "nvidia" if "integrate.api.nvidia.com" in base_url else ("groq" if "api.groq.com" in base_url else "custom")
    return {
        "provider": provider,
        "api_key": api_key,
        "base_url": base_url,
        "model": model,
        "max_workers": max_workers,
    }


def _extract_json(text: str) -> dict:
    """Clean markdown fences / stray prose and parse JSON object."""
    if not text:
        raise ValueError("Empty LLM response")
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.I)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.S)
        if match:
            return json.loads(match.group(0))
        raise


def _chat_json(system_prompt: str, user_prompt: str, model: str | None = None, temperature: float = 0.1) -> dict:
    cfg = get_llm_config()
    if not cfg["api_key"]:
        raise RuntimeError("LLM_API_KEY / GROQ_API_KEY is not set in .env")

    endpoint = f"{cfg['base_url']}/chat/completions"
    target_model = model or cfg["model"]
    headers = {
        "Authorization": f"Bearer {cfg['api_key']}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": target_model,
        "temperature": temperature,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "response_format": {"type": "json_object"},
    }

    last_err = None
    for attempt in range(3):
        try:
            with httpx.Client(timeout=75.0) as client:
                resp = client.post(endpoint, headers=headers, json=payload)
                # Some OpenAI-compatible hosts reject response_format={"type":"json_object"}
                if resp.status_code == 400 and "response_format" in resp.text.lower():
                    payload.pop("response_format", None)
                    resp = client.post(endpoint, headers=headers, json=payload)
                if resp.status_code == 429:
                    time.sleep(2.0 * (attempt + 1))
                    continue
                resp.raise_for_status()
                body = resp.json()
                content = body["choices"][0]["message"]["content"]
                return _extract_json(content)
        except Exception as exc:
            last_err = exc
            if attempt < 2:
                time.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"LLM request failed ({target_model}): {last_err}")


def _sanitize_signal(raw: dict, fallback_sector: str = "MARKET") -> dict:
    direction = str(raw.get("direction", "HOLD")).strip().upper()
    if direction not in ("BUY", "HOLD", "SELL"):
        direction = "HOLD"

    try:
        confidence = int(round(float(raw.get("confidence", 50))))
    except Exception:
        confidence = 50
    confidence = max(0, min(100, confidence))

    sector = normalize_sector(raw.get("sector") or fallback_sector)
    if sector == "MARKET" and fallback_sector and fallback_sector != "MARKET":
        sector = normalize_sector(fallback_sector)

    event_type = str(raw.get("event_type", "UNKNOWN")).strip().upper() or "UNKNOWN"
    impact = str(raw.get("impact", "MEDIUM")).strip().upper()
    if impact not in ("LOW", "MEDIUM", "HIGH"):
        impact = "MEDIUM"

    return {
        "direction": direction,
        "confidence": confidence,
        "sector": sector,
        "event_type": event_type,
        "impact": impact,
    }


def analyze_news(title: str, content: str, agent_prompt: str, fallback_sector: str = "MARKET", model_name: str | None = None) -> dict:
    """Single blind agent evaluation (no access to any other agent's vote)."""
    sectors_str = "/".join(CANONICAL_SECTORS + ["MARKET"])
    user_prompt = (
        "Analyze this Indian equity market news article strictly from your assigned perspective.\n"
        "Return ONLY valid JSON with these exact keys:\n\n"
        f"Title: {title}\n"
        f"Content: {content[:1800]}\n\n"
        "{\n"
        '  "direction": "BUY" | "HOLD" | "SELL",\n'
        '  "confidence": 0-100,\n'
        f'  "sector": "{sectors_str}",\n'
        '  "event_type": "EARNINGS" | "POLICY" | "MACRO" | "M&A" | "REGULATORY" | "UNKNOWN",\n'
        '  "impact": "LOW" | "MEDIUM" | "HIGH"\n'
        "}"
    )
    raw = _chat_json(
        system_prompt=f"{agent_prompt}\nRespond with valid JSON only.",
        user_prompt=user_prompt,
        model=model_name,
        temperature=0.1,
    )
    return _sanitize_signal(raw, fallback_sector=fallback_sector)


def analyze_news_multi_agent(
    title: str,
    content: str,
    model_name: str | None = None,
    fallback_sector: str = "MARKET",
    agent_keys: list[str] | None = None,
) -> dict:
    """
    Run all configured agents (16 structured agents across Core / Sector / Horizon)
    as INDEPENDENT parallel calls so no agent is anchored to another agent's output.
    """
    cfg = get_llm_config()
    selected = agent_keys or list(AGENTS.keys())
    results: dict[str, dict] = {}

    def _run_one(key: str):
        meta = AGENTS[key]
        sig = analyze_news(
            title=title,
            content=content,
            agent_prompt=meta["prompt"],
            fallback_sector=meta.get("focus_sector") or fallback_sector,
            model_name=model_name or cfg["model"],
        )
        sig["camp"] = meta["camp"]
        return key, sig

    with concurrent.futures.ThreadPoolExecutor(max_workers=cfg["max_workers"]) as pool:
        future_map = {pool.submit(_run_one, key): key for key in selected}
        for fut in concurrent.futures.as_completed(future_map):
            key = future_map[fut]
            try:
                k, sig = fut.result()
                results[k] = sig
            except Exception as exc:
                logger.warning("[LLM] Agent '%s' failed for '%s': %s", key, title[:40], exc)

    if not results:
        raise RuntimeError("All agents failed for article")
    return results


def analyze_news_both_models(title: str, content: str, fallback_sector: str = "MARKET") -> dict:
    """
    Run the 16 independent agents through primary model (Llama-3.3-70B-Instruct)
    and optional secondary model if LLM_MODEL_SECONDARY is configured.
    """
    cfg = get_llm_config()
    short_key = "nemotron-3.5-super-120b" if "nemotron" in cfg["model"].lower() else cfg["model"].split("/")[-1]
    models = {short_key: cfg["model"]}
    if MODEL_SECONDARY:
        models["secondary"] = MODEL_SECONDARY

    out = {}
    for short_name, full_model in models.items():
        try:
            agents_out = analyze_news_multi_agent(
                title,
                content,
                model_name=full_model,
                fallback_sector=fallback_sector,
            )
            out[short_name] = {
                "model": full_model,
                "agents": agents_out,
                "status": "ok",
            }
        except Exception as exc:
            logger.warning("[MultiAgent] %s failed for '%s': %s", short_name, title[:50], exc)
            out[short_name] = {
                "model": full_model,
                "agents": {},
                "status": "error",
                "error": str(exc),
            }
    return out
