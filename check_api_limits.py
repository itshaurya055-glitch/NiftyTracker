"""
NiftyTracker - API Key & Model Token Limit Inspector
Inspects active API keys from .env, tests their connectivity,
and queries live rate limits (TPM, RPM, Remaining Tokens) directly from the providers.
"""

import os
import sys
import json
import requests
from dotenv import load_dotenv

# Ensure stdout handles UTF-8 on Windows
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

# Force load latest .env
load_dotenv(override=True)


def mask_key(key: str) -> str:
    if not key:
        return "[NOT SET]"
    key = key.strip()
    if len(key) <= 12:
        return key[:3] + "..." + key[-2:]
    return f"{key[:8]}...{key[-4:]} (length: {len(key)})"


def check_groq():
    print("=" * 66)
    print(" 1. GROQ API & MODEL TOKEN LIMITS")
    print("=" * 66)

    api_key = os.getenv("GROQ_API_KEY", "").strip()
    print(f"Active Key : {mask_key(api_key)}")

    if not api_key:
        print("[!] ERROR: GROQ_API_KEY is not set in .env")
        return

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "User-Agent": "NiftyTracker-Inspector/1.0",
    }

    # 1. Fetch available models
    try:
        res = requests.get(
            "https://api.groq.com/openai/v1/models",
            headers=headers,
            timeout=10,
        )
        if res.status_code == 200:
            models_data = res.json().get("data", [])
            model_ids = sorted([m["id"] for m in models_data])
            print(f"Key Status : VALID (HTTP 200 OK)")
            print(f"Accessible Models ({len(model_ids)} available):")
            for m_id in model_ids:
                print(f"   * {m_id}")
        else:
            print(f"Key Status : FAILED (HTTP {res.status_code}): {res.text}")
            return
    except Exception as e:
        print(f"Connection Error: {e}")
        return

    # 2. Check limits for NiftyTracker configured models
    models_to_test = [
        ("Primary Model", "openai/gpt-oss-20b"),
        ("Secondary Model", "qwen/qwen3.8-27b"),
    ]

    print("\n--- Live Token & Request Limits per Model ---")

    for label, model_id in models_to_test:
        print(f"\n[Model: {model_id}] ({label})")
        payload = {
            "model": model_id,
            "messages": [{"role": "user", "content": "ping"}],
            "max_tokens": 1,
        }
        try:
            r = requests.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers=headers,
                json=payload,
                timeout=12,
            )

            if r.status_code == 200:
                h = r.headers
                limit_tokens = h.get("x-ratelimit-limit-tokens", "N/A")
                remaining_tokens = h.get("x-ratelimit-remaining-tokens", "N/A")
                reset_tokens = h.get("x-ratelimit-reset-tokens", "N/A")

                limit_reqs = h.get("x-ratelimit-limit-requests", "N/A")
                remaining_reqs = h.get("x-ratelimit-remaining-requests", "N/A")
                reset_reqs = h.get("x-ratelimit-reset-requests", "N/A")

                print(f"  * Token Limit (TPM)     : {limit_tokens} tokens/min")
                print(f"  * Remaining Tokens       : {remaining_tokens} tokens")
                print(f"  * Token Reset In         : {reset_tokens}")
                print(f"  * Request Limit (RPM)   : {limit_reqs} req/day or min")
                print(f"  * Remaining Requests     : {remaining_reqs}")
                print(f"  * Request Reset In       : {reset_reqs}")

                # Usage calculation insight
                try:
                    tpm = int(limit_tokens)
                    avg_call_tokens = 220
                    safe_calls_per_min = tpm // avg_call_tokens
                    print(f"  * Capacity Insight       : ~{safe_calls_per_min} persona evaluations/min without throttling.")
                except Exception:
                    pass
            elif r.status_code == 404:
                print(f"  [!] Model '{model_id}' was not found or has been deprecated on Groq.")
            else:
                print(f"  [!] HTTP {r.status_code}: {r.text}")
        except Exception as ex:
            print(f"  [!] Request error: {ex}")


def check_tavily():
    print("\n" + "=" * 66)
    print(" 2. TAVILY SEARCH API (NEWS INGESTION)")
    print("=" * 66)

    api_key = os.getenv("TAVILY_API_KEY", "").strip()
    print(f"Active Key : {mask_key(api_key)}")

    if not api_key:
        print("[!] ERROR: TAVILY_API_KEY is not set in .env")
        return

    try:
        r = requests.post(
            "https://api.tavily.com/search",
            json={"api_key": api_key, "query": "NIFTY 50", "max_results": 1},
            timeout=10,
        )
        if r.status_code == 200:
            print("Key Status : VALID (HTTP 200 OK)")
            print("Quota Info : Tavily Free Tier grants 1,000 searches/month.")
            print("Usage Tip  : With 1 search/hr during market hours (6/day), NiftyTracker uses ~130/month (well within 1,000).")
        else:
            print(f"Key Status : FAILED (HTTP {r.status_code}): {r.text}")
    except Exception as e:
        print(f"Connection Error: {e}")


def main():
    print("\n" + "#" * 66)
    print("       NiftyTracker - API CREDENTIALS & RATE LIMIT AUDIT")
    print("#" * 66 + "\n")

    check_groq()
    check_tavily()

    print("\n" + "=" * 66)
    print(" AUDIT COMPLETED")
    print("=" * 66 + "\n")


if __name__ == "__main__":
    main()
