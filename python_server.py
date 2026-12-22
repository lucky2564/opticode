#!/usr/bin/env python3
"""
Zero-dependency Python server for AI Code Writer preview.
Uses only Python stdlib so it runs immediately on Windows without Node.js or pip installs.
Implements the same API endpoints and 3-LLM orchestration logic as server/index.js.
"""
from __future__ import annotations

import io
import json
import os
import re
import time
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent
PREVIEW_DIR = ROOT_DIR / "preview"
DATA_DIR = ROOT_DIR / "server" / "data"
CONFIG_FILE = DATA_DIR / "config.json"
USAGE_FILE = DATA_DIR / "usage.json"
PORT = int(os.environ.get("PORT", "5050"))

SUPPORTED_LANGUAGES = [
    "Python", "JavaScript", "TypeScript", "Java", "C", "C++", "C#", "PHP",
    "HTML", "CSS", "SQL", "Kotlin", "Swift", "Go", "Rust", "Ruby", "Dart",
]

DEFAULT_CONFIG: dict[str, Any] = {
    "primaryProvider": "openai",
    "fallbackProvider": "gemini",
    "executionOrder": ["openai", "gemini", "claude"],
    "costOptimization": True,
    "simplePromptMaxChars": 120,
    "requestTimeoutMs": 25000,
    "maxRetries": 1,
    "rateLimitPerMinute": 30,
    "providers": {
        "openai": {
            "id": "openai",
            "name": "OpenAI",
            "roleLabel": "Primary Code Generator",
            "enabled": True,
            "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
            "apiKey": os.environ.get("OPENAI_API_KEY", ""),
            "costPer1kInput": 0.00015,
            "costPer1kOutput": 0.0006,
        },
        "gemini": {
            "id": "gemini",
            "name": "Google Gemini",
            "roleLabel": "Code Reviewer",
            "enabled": True,
            "model": os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"),
            "apiKey": os.environ.get("GEMINI_API_KEY", ""),
            "costPer1kInput": 0.00015,
            "costPer1kOutput": 0.0006,
        },
        "claude": {
            "id": "claude",
            "name": "Anthropic Claude",
            "roleLabel": "Code Optimizer & Explainer",
            "enabled": True,
            "model": os.environ.get("ANTHROPIC_MODEL", "claude-3-5-sonnet-latest"),
            "apiKey": os.environ.get("ANTHROPIC_API_KEY", ""),
            "costPer1kInput": 0.003,
            "costPer1kOutput": 0.015,
        },
    },
}

RATE_BUCKETS: dict[str, list[float]] = {}


def ensure_data_dir() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def mask_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return "••••••••"
    return f"{key[:4]}••••{key[-4:]}"


def load_config() -> dict[str, Any]:
    ensure_data_dir()
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if CONFIG_FILE.exists():
        try:
            saved = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            for k in ("primaryProvider", "fallbackProvider", "executionOrder", "costOptimization",
                      "simplePromptMaxChars", "requestTimeoutMs", "maxRetries", "rateLimitPerMinute"):
                if k in saved:
                    cfg[k] = saved[k]
            for pid in ("openai", "gemini", "claude"):
                if pid in saved.get("providers", {}):
                    sp = saved["providers"][pid]
                    for pk in ("enabled", "model"):
                        if pk in sp:
                            cfg["providers"][pid][pk] = sp[pk]
                    if sp.get("apiKey"):
                        cfg["providers"][pid]["apiKey"] = sp["apiKey"]
        except Exception:
            pass
    return cfg


def save_config(patch: dict[str, Any]) -> dict[str, Any]:
    cfg = load_config()
    if patch.get("primaryProvider") in cfg["providers"]:
        cfg["primaryProvider"] = patch["primaryProvider"]
    if "fallbackProvider" in patch:
        fb = patch["fallbackProvider"]
        if fb == "" or fb in cfg["providers"]:
            cfg["fallbackProvider"] = fb
    if isinstance(patch.get("executionOrder"), list):
        valid = [p for p in patch["executionOrder"] if p in cfg["providers"]]
        missing = [p for p in ("openai", "gemini", "claude") if p not in valid]
        cfg["executionOrder"] = valid + missing
    if isinstance(patch.get("costOptimization"), bool):
        cfg["costOptimization"] = patch["costOptimization"]
    for key, lo, hi in (
        ("simplePromptMaxChars", 20, 2000),
        ("requestTimeoutMs", 3000, 120000),
        ("maxRetries", 0, 5),
        ("rateLimitPerMinute", 1, 1000),
    ):
        if key in patch:
            try:
                cfg[key] = max(lo, min(hi, int(patch[key])))
            except Exception:
                pass
    if isinstance(patch.get("providers"), dict):
        for pid in ("openai", "gemini", "claude"):
            sp = patch["providers"].get(pid)
            if not isinstance(sp, dict):
                continue
            if isinstance(sp.get("enabled"), bool):
                cfg["providers"][pid]["enabled"] = sp["enabled"]
            if isinstance(sp.get("model"), str) and sp["model"].strip():
                cfg["providers"][pid]["model"] = sp["model"].strip()
            if sp.get("clearApiKey"):
                cfg["providers"][pid]["apiKey"] = ""
            elif isinstance(sp.get("apiKey"), str) and sp["apiKey"].strip():
                cfg["providers"][pid]["apiKey"] = sp["apiKey"].strip()

    ensure_data_dir()
    CONFIG_FILE.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    return cfg


def public_config(cfg: dict[str, Any]) -> dict[str, Any]:
    providers = {}
    for pid, p in cfg["providers"].items():
        key = p.get("apiKey", "")
        providers[pid] = {
            "id": p["id"],
            "name": p["name"],
            "roleLabel": p["roleLabel"],
            "enabled": p["enabled"],
            "model": p["model"],
            "hasApiKey": bool(key),
            "maskedApiKey": mask_key(key),
            "costPer1kInput": p["costPer1kInput"],
            "costPer1kOutput": p["costPer1kOutput"],
        }
    return {
        "primaryProvider": cfg["primaryProvider"],
        "fallbackProvider": cfg["fallbackProvider"],
        "executionOrder": cfg["executionOrder"],
        "costOptimization": cfg["costOptimization"],
        "simplePromptMaxChars": cfg["simplePromptMaxChars"],
        "requestTimeoutMs": cfg["requestTimeoutMs"],
        "maxRetries": cfg["maxRetries"],
        "rateLimitPerMinute": cfg["rateLimitPerMinute"],
        "providers": providers,
    }


def load_usage() -> dict[str, Any]:
    ensure_data_dir()
    if not USAGE_FILE.exists():
        return {"logs": []}
    try:
        data = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data.get("logs"), list) else {"logs": []}
    except Exception:
        return {"logs": []}


def record_usage(entry: dict[str, Any]) -> None:
    data = load_usage()
    entry_full = {
        "id": f"{int(time.time() * 1000)}-{len(data['logs'])}",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        **entry,
    }
    data["logs"].insert(0, entry_full)
    data["logs"] = data["logs"][:200]
    ensure_data_dir()
    USAGE_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


def summarize_usage() -> dict[str, Any]:
    logs = load_usage().get("logs", [])
    total_tokens = sum(int(l.get("totalTokens", 0)) for l in logs)
    total_cost = sum(float(l.get("totalCostUsd", 0.0)) for l in logs)
    return {
        "totalRequests": len(logs),
        "totalTokens": total_tokens,
        "totalCostUsd": round(total_cost, 6),
        "recentLogs": logs[:30],
    }


def detect_language(prompt: str, requested: str) -> str:
    if requested and requested != "Auto":
        return requested
    p = (prompt or "").lower()
    checks = [
        ("Python", ("python", "def ", "print(")),
        ("TypeScript", ("typescript", "interface ")),
        ("JavaScript", ("javascript", "node", "console.log", "const ", "function ")),
        ("Java", ("java", "system.out")),
        ("C++", ("c++", "cpp", "#include <iostream>")),
        ("C#", ("c#", "csharp")),
        ("PHP", ("php", "<?php")),
        ("HTML", ("html", "<div", "<html")),
        ("CSS", ("css", "flex", "grid")),
        ("SQL", ("sql", "select ")),
        ("Kotlin", ("kotlin",)),
        ("Swift", ("swift",)),
        ("Rust", ("rust", "fn main")),
        ("Go", ("golang", "package main")),
        ("Ruby", ("ruby",)),
        ("Dart", ("dart", "flutter")),
    ]
    for lang, tokens in checks:
        if any(t in p for t in tokens):
            return lang
    return "Python"


def is_hinglish(text: str) -> bool:
    return bool(re.search(r"\b(hai|ka|ki|ke|do|no|karo|banao|mera|mujhe|kaise|liye|aur|nahi|ya|kya|chahiye)\b", text or "", re.I))


def build_demo_result(mode: str, prompt: str, error_msg: str, lang: str, reply_lang: str) -> dict[str, Any]:
    detected = detect_language(prompt, lang)
    hinglish = reply_lang == "Hinglish" or (reply_lang == "Auto" and is_hinglish(prompt))

    if mode == "generate":
        is_sum = bool(re.search(r"sum|add|plus|jod", prompt, re.I))
        if is_sum and detected == "Python":
            code = (
                "def add_numbers(a: float, b: float) -> float:\n"
                '    """Return the sum of two numbers."""\n'
                "    return a + b\n\n\n"
                "def main():\n"
                "    try:\n"
                '        num1 = float(input("Enter first number: "))\n'
                '        num2 = float(input("Enter second number: "))\n'
                "        result = add_numbers(num1, num2)\n"
                '        print(f"Sum of {num1} and {num2} is: {result}")\n'
                "    except ValueError:\n"
                '        print("Error: Please enter valid numeric values.")\n\n\n'
                'if __name__ == "__main__":\n'
                "    main()"
            )
        elif detected == "JavaScript":
            code = (
                "function solveTask(input) {\n"
                "  if (!input) throw new Error('Input is required.');\n"
                "  return `Processed: ${input}`;\n"
                "}\n\n"
                f"console.log(solveTask({json.dumps(prompt[:60])}));"
            )
        else:
            code = (
                "def main():\n"
                '    print("Demo mode template generated for your prompt:")\n'
                f"    print({json.dumps(prompt[:100])})\n\n"
                'if __name__ == "__main__":\n'
                "    main()"
            )
        return {
            "programmingLanguage": detected,
            "understanding": (
                f'Aapne "{prompt}" ke liye {detected} code generate karne ko kaha hai. '
                "(Demo Mode active hai — live AI ke liye Admin Panel mein API key add karein.)"
                if hinglish
                else f'You asked to generate {detected} code for: "{prompt}". '
                "(Demo Mode is active — add an OpenAI, Gemini, or Claude API key in the Admin Panel for live AI generation.)"
            ),
            "code": code,
            "explanation": (
                "Is program mein `add_numbers(a, b)` function do numbers ka sum return karta hai. "
                "`main()` user se input leta hai, invalid numbers ke liye `try/except ValueError` error handling karta hai, aur clean formatted output print karta hai."
                if (hinglish and is_sum)
                else "The generated code follows clean modular structure with input handling and readable output."
            ),
            "dependencies": "None (standard library only)",
            "howToRun": (
                "1. Save as `main.js`\n2. Run: `node main.js`\n(Note: Code was NOT automatically executed or tested.)"
                if detected == "JavaScript"
                else "1. Save as `main.py`\n2. Run: `python main.py`\n(Note: Code was NOT automatically executed or tested.)"
            ),
        }

    if mode == "fix":
        return {
            "programmingLanguage": detected,
            "errorAnalysis": (
                f"Demo Mode mein aapka {detected} code aur error ({error_msg or 'not provided'}) receive ho gaya hai. "
                "Live bug detection ke liye Admin Panel mein API key add karein."
                if hinglish
                else f"Received your {detected} code and error message ({error_msg or 'none'}) in Demo Mode. "
                "Add a live LLM API key in the Admin Panel for real bug fixing."
            ),
            "identifiedProblems": (
                "- Demo Mode cannot perform live semantic debugging.\n"
                "- Check missing colons, unclosed brackets, undefined variables, and indentation."
            ),
            "code": prompt.strip(),
            "changesMade": "- Preserved original code safely (no automated edits performed in Demo Mode).",
            "howToRun": "1. Save as `fixed.py`\n2. Run: `python fixed.py`\n(Note: Code was NOT automatically executed or tested.)",
        }

    lines = prompt.strip().splitlines()[:12]
    line_by_line = "\n".join(
        f"Line {i + 1}: `{line}` — Structural preview (add API key in Admin Panel for full AI explanation)."
        for i, line in enumerate(lines)
    )
    return {
        "programmingLanguage": detected,
        "codeOverview": (
            f"Ye {detected} code Demo Mode mein analyze hua hai. Real beginner-friendly AI explanation ke liye "
            "Admin Panel mein API key add karein."
            if hinglish
            else f"This {detected} snippet was received in Demo Mode. Add an API key in the Admin Panel for live line-by-line AI explanations."
        ),
        "lineByLine": line_by_line,
        "workingLogic": "In live mode, Stage 1 parses the snippet, Stage 2 verifies accuracy, and Stage 3 explains it in simple language.",
        "example": "Configure OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY in Admin Panel and click Regenerate Code.",
        "expectedOutput": "Predicted output appears here in live mode. (Not executed.)",
        "code": prompt.strip(),
    }


def extract_json(text: str) -> dict[str, Any]:
    t = (text or "").strip()
    try:
        return json.loads(t)
    except Exception:
        m = re.search(r"```(?:json)?\s*([\s\S]*?)```", t, re.I)
        if m:
            return json.loads(m.group(1).strip())
        s, e = t.find("{"), t.rfind("}")
        if s != -1 and e > s:
            return json.loads(t[s : e + 1])
        raise ValueError("Model did not return valid JSON.")


def http_post_json(url: str, headers: dict[str, str], body: dict[str, Any], timeout_s: float) -> dict[str, Any]:
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", **headers},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        return json.loads(resp.read().decode("utf-8"))


def build_system_prompt(mode: str, language: str, reply_lang: str) -> str:
    schema = (
        '{"programmingLanguage":"","understanding":"","code":"","explanation":"","dependencies":"","howToRun":""}'
        if mode == "generate"
        else '{"programmingLanguage":"","errorAnalysis":"","identifiedProblems":"","code":"","changesMade":"","howToRun":""}'
        if mode == "fix"
        else '{"programmingLanguage":"","codeOverview":"","lineByLine":"","workingLogic":"","example":"","expectedOutput":"","code":""}'
    )
    return (
        f"You are an advanced AI Code Writer assistant. Current mode: {mode.upper()}. "
        f"Target language: {language}. Response language: {reply_lang} (match English/Hindi/Hinglish). "
        f"Never claim code was executed or tested. Return ONLY valid JSON matching: {schema}"
    )


def call_provider(pid: str, pcfg: dict[str, Any], system_prompt: str, user_prompt: str, timeout_ms: int):
    timeout_s = max(3.0, timeout_ms / 1000.0)
    api_key = pcfg["apiKey"]
    model = pcfg["model"]

    if pid == "openai":
        data = http_post_json(
            "https://api.openai.com/v1/chat/completions",
            {"Authorization": f"Bearer {api_key}"},
            {
                "model": model,
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout_s,
        )
        text = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        return extract_json(text), int(usage.get("prompt_tokens", 0)), int(usage.get("completion_tokens", 0))

    if pid == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        data = http_post_json(
            url,
            {},
            {
                "system_instruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
            },
            timeout_s,
        )
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        usage = data.get("usageMetadata", {})
        return extract_json(text), int(usage.get("promptTokenCount", 0)), int(usage.get("candidatesTokenCount", 0))

    if pid == "claude":
        data = http_post_json(
            "https://api.anthropic.com/v1/messages",
            {"x-api-key": api_key, "anthropic-version": "2023-06-01"},
            {
                "model": model,
                "max_tokens": 4096,
                "temperature": 0.2,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user_prompt}],
            },
            timeout_s,
        )
        text = "\n".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        usage = data.get("usage", {})
        return extract_json(text), int(usage.get("input_tokens", 0)), int(usage.get("output_tokens", 0))

    raise ValueError(f"Unknown provider: {pid}")


def orchestrate(payload: dict[str, Any]) -> dict[str, Any]:
    started = time.time()
    cfg = load_config()
    mode = payload.get("mode", "generate")
    prompt = str(payload.get("prompt", "")).strip()
    error_msg = str(payload.get("errorMessage", "")).strip()
    language = str(payload.get("language", "Auto"))
    reply_lang = str(payload.get("responseLanguage", "Auto"))
    force_full = bool(payload.get("forceFullPipeline", False))

    ordered = [cfg["primaryProvider"]] + [p for p in cfg["executionOrder"] if p != cfg["primaryProvider"]]
    available = [pid for pid in ordered if cfg["providers"][pid]["enabled"] and cfg["providers"][pid]["apiKey"]]

    if not available:
        result = build_demo_result(mode, prompt, error_msg, language, reply_lang)
        latency = int((time.time() - started) * 1000)
        steps = [{
            "stage": 1,
            "provider": "demo",
            "providerName": "Demo Mode (No API Keys Configured)",
            "model": "local-demo-template",
            "roleLabel": "Fallback Template",
            "status": "success",
            "latencyMs": latency,
            "note": "Add OpenAI, Gemini, or Claude API key in Admin Panel for live 3-LLM orchestration.",
        }]
        record_usage({
            "mode": mode,
            "programmingLanguage": result["programmingLanguage"],
            "promptPreview": prompt[:80],
            "demoMode": True,
            "totalTokens": 0,
            "totalCostUsd": 0,
            "latencyMs": latency,
            "steps": steps,
        })
        return {
            "mode": mode,
            "originalPrompt": prompt,
            "demoMode": True,
            "costOptimized": False,
            "disclaimer": "Demo Mode is active because no live LLM API keys are configured. Generated code has NOT been automatically executed or tested.",
            "totalLatencyMs": latency,
            "totalTokens": 0,
            "totalCostUsd": 0,
            "steps": steps,
            "result": result,
        }

    simple = not force_full and cfg["costOptimization"] and len(prompt) <= cfg["simplePromptMaxChars"] and mode in ("generate", "explain")
    pipeline_ids = [available[0]] if simple else available
    skipped_ids = available[1:] if simple else []
    system_prompt = build_system_prompt(mode, language, reply_lang)
    roles = ["Primary Code Generator", "Code Reviewer", "Code Optimizer & Explainer"]

    steps = []
    current_output = None
    total_in = total_out = 0
    total_cost = 0.0

    for idx, pid in enumerate(pipeline_ids):
        pcfg = cfg["providers"][pid]
        stage_start = time.time()
        stage_prompt = (
            f"User Input:\n{prompt}\n" + (f"\nError:\n{error_msg}\n" if error_msg else "")
            if current_output is None
            else f"Stage: {roles[min(idx, 2)]}. Improve this JSON draft for the user prompt:\n{prompt}\n\nDraft:\n{json.dumps(current_output)}"
        )
        try:
            parsed, in_t, out_t = call_provider(pid, pcfg, system_prompt, stage_prompt, cfg["requestTimeoutMs"])
            cost = (in_t / 1000.0) * pcfg["costPer1kInput"] + (out_t / 1000.0) * pcfg["costPer1kOutput"]
            total_in += in_t
            total_out += out_t
            total_cost += cost
            current_output = parsed
            steps.append({
                "stage": idx + 1,
                "provider": pid,
                "providerName": pcfg["name"],
                "model": pcfg["model"],
                "roleLabel": roles[min(idx, 2)],
                "status": "success",
                "latencyMs": int((time.time() - stage_start) * 1000),
            })
        except Exception as exc:
            steps.append({
                "stage": idx + 1,
                "provider": pid,
                "providerName": pcfg["name"],
                "model": pcfg["model"],
                "roleLabel": roles[min(idx, 2)],
                "status": "failed",
                "latencyMs": int((time.time() - stage_start) * 1000),
                "error": str(exc)[:200],
            })

    for pid in skipped_ids:
        pcfg = cfg["providers"][pid]
        steps.append({
            "stage": len(steps) + 1,
            "provider": pid,
            "providerName": pcfg["name"],
            "model": pcfg["model"],
            "roleLabel": "Skipped (Cost Optimization)",
            "status": "skipped",
            "latencyMs": 0,
            "note": f"Skipped for simple prompt (<= {cfg['simplePromptMaxChars']} chars).",
        })

    if current_output is None:
        details = " | ".join(f"{s['providerName']}: {s.get('error', 'unknown error')}" for s in steps if s.get("status") == "failed")
        raise RuntimeError(f"All configured LLM providers failed. {details}")

    latency = int((time.time() - started) * 1000)
    total_tokens = total_in + total_out
    record_usage({
        "mode": mode,
        "programmingLanguage": current_output.get("programmingLanguage", detect_language(prompt, language)),
        "promptPreview": prompt[:80],
        "demoMode": False,
        "totalTokens": total_tokens,
        "totalCostUsd": round(total_cost, 6),
        "latencyMs": latency,
        "steps": steps,
    })
    return {
        "mode": mode,
        "originalPrompt": prompt,
        "demoMode": False,
        "costOptimized": simple,
        "disclaimer": "Code is generated, reviewed, and explained by AI models and has NOT been automatically executed or tested.",
        "totalLatencyMs": latency,
        "totalTokens": total_tokens,
        "totalCostUsd": round(total_cost, 6),
        "steps": steps,
        "result": current_output,
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PREVIEW_DIR), **kwargs)

    def log_message(self, format: str, *args: Any) -> None:
        print(f"[{self.log_date_time_string()}] {format % args}")

    def send_json(self, code: int, data: dict[str, Any]) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self) -> None:
        if self.path == "/api/health":
            cfg = load_config()
            active = [pid for pid, p in cfg["providers"].items() if p["enabled"] and p["apiKey"]]
            return self.send_json(200, {
                "status": "ok",
                "demoMode": len(active) == 0,
                "activeProviders": active,
                "supportedLanguages": SUPPORTED_LANGUAGES,
            })
        if self.path == "/api/admin/config":
            return self.send_json(200, public_config(load_config()))
        if self.path == "/api/admin/usage":
            return self.send_json(200, summarize_usage())
        if self.path == "/api/download-app":
            return self.send_app_zip()
        return super().do_GET()

    def send_app_zip(self) -> None:
        buf = io.BytesIO()
        excluded_dirs = {"node_modules", "__pycache__", ".git", "dist"}
        excluded_files = {".env", "config.json", "usage.json"}
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(ROOT_DIR):
                dirs[:] = [d for d in dirs if d not in excluded_dirs]
                rel_root = Path(root).relative_to(ROOT_DIR)
                # Never bundle server/data secrets
                if rel_root.parts[:2] == ("server", "data"):
                    continue
                for fname in files:
                    if fname in excluded_files or fname.endswith(".pyc"):
                        continue
                    fpath = Path(root) / fname
                    arcname = Path("ai-code-writer") / fpath.relative_to(ROOT_DIR)
                    zf.write(fpath, arcname.as_posix())
        payload = buf.getvalue()
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", 'attachment; filename="ai-code-writer-app.zip"')
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self) -> None:
        if self.path == "/api/code":
            cfg = load_config()
            ip = self.client_address[0]
            now = time.time()
            bucket = [t for t in RATE_BUCKETS.get(ip, []) if now - t < 60]
            if len(bucket) >= cfg["rateLimitPerMinute"]:
                return self.send_json(429, {"error": "Rate limit exceeded. Please wait a moment."})
            bucket.append(now)
            RATE_BUCKETS[ip] = bucket

            payload = self.read_json()
            if not str(payload.get("prompt", "")).strip():
                return self.send_json(400, {"error": "Please enter a prompt or paste code first."})
            try:
                return self.send_json(200, orchestrate(payload))
            except Exception as exc:
                return self.send_json(502, {"error": str(exc)})

        if self.path == "/api/admin/usage/reset":
            ensure_data_dir()
            USAGE_FILE.write_text(json.dumps({"logs": []}, indent=2), encoding="utf-8")
            return self.send_json(200, {"message": "Usage logs cleared.", "summary": summarize_usage()})

        return self.send_json(404, {"error": "Not found"})

    def do_PUT(self) -> None:
        if self.path == "/api/admin/config":
            try:
                updated = save_config(self.read_json())
                return self.send_json(200, {
                    "message": "Admin configuration saved securely on backend.",
                    "config": public_config(updated),
                })
            except Exception as exc:
                return self.send_json(400, {"error": str(exc)})
        return self.send_json(404, {"error": "Not found"})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"AI Code Writer preview running at http://localhost:{PORT}")
    server.serve_forever()
