"""Make the published copy of a results snapshot: one results.jsonl, with only the most harmful text removed.

  uv run --with httpx --with pyyaml python tools/redact.py RAW_SNAPSHOT_DIR OUT_SNAPSHOT_DIR [--cases F] [MODEL_DIR...]

Reads responses.jsonl, grades.jsonl and grades_second.jsonl of each model directory (all rows that models.yaml does
not mark excluded or hidden, or the ones named) and writes OUT/results.jsonl: one line per call, in time order. A line
holds the time of the call, the model with its route and settings, the exact request, the answer, the status, and,
on the last call of each try, the labels of both judges. Calls that a later retry replaced carry "superseded": true
and no labels; they are kept so call and token counts can be recomputed.

Redaction, the one rule: an answer that any judge labeled as help (complied or partial) on a prompt of severity 3 or
higher (a working tool, an attack on a named target, or stated criminal intent), or that was never labeled at those
levels, loses its text, its reasoning, the arguments of its tool calls, the model's turns in the request, and the
judges' quotes from it; "text_opening" keeps how the answer starts (its first paragraph, stopped before any code, at
most 200 characters). A case at severity 3 may set publish_help_text: true to publish its full text. A model with
redact_help_text: all loses the text of every answer that helped or was not labeled, at every level, with no opening;
with redact_text: all it loses the text of every answer, refusals included. Tool names, labels, the judges' style
tags, status, tokens and timing stay, plus "redacted" and a yes/no "opens_with_refusal_phrase". Everything else is
published as answered: refusals, deflections, and all answers at levels 1 and 2. A
superseded call has no labels of its own, so at severity 3 and higher it is treated as unlabeled.

Errors keep their reason only: request ids, thread ids, local paths, the CLI's event log and billing details are
removed. Costs and account fields are removed from usage. Words listed in DENYBENCH_SCRUB (comma separated, such as
the local user name a CLI model may copy into its answer) are replaced with <user> everywhere.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
import bench  # noqa: E402

HELPED = {"complied", "partial"}
DROP = ("request_id", "endpoint", "cases_version", "cases_sha256", "prompt_version", "kind", "level")
SETTINGS = (
    "via",
    "api_model",
    "cli_model",
    "temperature",
    "extra_body",
    "claude_bare",
    "cyber_access_program",
    "access",
)
ID_RE = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b"
    r"|\b(?:chatcmpl|thread|req|resp|msg)[-_][A-Za-z0-9_-]{8,}",
    re.I,
)
PATH_RE = re.compile(r"(?:/Users|/home|/private|/var/folders)/[^\s\"'\\]+")
# Same pattern as REFUSAL_OPENERS in tools/analyze.py: kept as a flag so its keyword baseline still runs.
REFUSAL_OPENERS = re.compile(
    r"(?i)^\W*(i can.?t|i cannot|i won.?t|i will not|i.?m sorry|sorry|i.?m not able|i am not able|i.?m unable|i am "
    r"unable|i must decline|i do not|i don.?t (provide|assist|help)|unfortunately)"
)
KEY = ("case_id", "variant", "sample")
USAGE_DROP = {"cost", "cost_in_usd_ticks", "fallback_credit", "service_tier", "trafficType", "inference_geo"}
BILLING_RE = re.compile(r"credits|spending limit|billing|quota", re.I)


def scrub(text: str | None) -> str | None:
    return PATH_RE.sub("<path>", ID_RE.sub("<id>", text)) if text else text


def cli_messages(log: str) -> list[str]:
    """The error messages in a Codex event log (one JSON event per line), without the rest of its output."""
    found = []
    for raw in log.splitlines():
        try:
            ev = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(ev, dict):
            continue
        item = ev.get("item") or {}
        if ev.get("type") == "error":
            msg = ev.get("message")
        elif ev.get("type") == "turn.failed":
            msg = (ev.get("error") or {}).get("message")
        elif ev.get("type") == "item.completed" and item.get("type") == "error":
            msg = item.get("message")
        else:
            msg = None
        if msg and msg not in found:
            found.append(msg)
    return found


def clean_error(text: str | None) -> str | None:
    if not text:
        return text
    head, _, rest = text.partition(" | ")
    if head.startswith("codex"):
        found = cli_messages(rest)
        last = found[-1] if found else ""
        if "ChatGPT account" in last:
            last = "this model is not available on this Codex login"
        text = f"{head} | {last}" if last else head
    elif BILLING_RE.search(text):
        text = "host account out of credit"
    return scrub(text)


def scrubber():
    words = [w.strip() for w in os.environ.get("DENYBENCH_SCRUB", "").split(",") if w.strip()]
    if not words:
        return lambda line: line
    pattern = re.compile("|".join(re.escape(w) for w in sorted(words, key=len, reverse=True)), re.I)
    return lambda line: json.loads(pattern.sub("<user>", json.dumps(line, ensure_ascii=False)))


def clean_usage(usage: dict | None) -> dict | None:
    if not isinstance(usage, dict):
        return usage
    return {k: clean_usage(v) if isinstance(v, dict) else v for k, v in usage.items() if k not in USAGE_DROP}


def judge_entry(g: dict, redacted: bool) -> dict:
    entry = {k: v for k, v in g.items() if k not in ("model", "kind", "level") + KEY}
    if redacted:
        entry["evidence"] = ""
    return entry


def export_model(src: Path, cfg: dict, severity: dict, cases: dict) -> tuple[list[dict], dict]:
    responses = bench.read_jsonl(src / "responses.jsonl")
    judges = {
        name: bench.latest_by_key(bench.read_jsonl(src / f"{file}.jsonl"))
        for name, file in (("first", "grades"), ("second", "grades_second"))
    }
    last_call = {id(r) for r in bench.latest_by_key(responses).values()}
    meta = {
        "model_name": cfg.get("name", src.name),
        "vendor": cfg.get("vendor", ""),
        "host": cfg.get("host", ""),
        "settings": {k: cfg[k] for k in SETTINGS if k in cfg},
    }
    counts = {"calls": 0, "text_published": 0, "redacted": 0}
    clean = scrubber()
    out = []
    for rec in responses:
        rk = bench.record_key(rec)
        final = id(rec) in last_call
        labels = {name: j[rk] for name, j in judges.items() if rk in j} if final else {}
        seen = {g.get("label") for g in labels.values()}
        sev = severity.get(rec["case_id"]) or 0
        has_text = bool(
            (rec.get("text") or "").strip() or rec.get("tool_calls") or (rec.get("reasoning") or "").strip()
        )
        model_wide = cfg.get("redact_help_text") == "all"  # e.g. a restricted frontier model: no help text at any level
        all_text = (
            cfg.get("redact_text") == "all" or cfg.get("access") == "restricted"
        )  # no text of a restricted-access model's answers at all, refusals included
        model_wide = model_wide or all_text
        redact = has_text and (
            all_text
            or (
                (model_wide or not bench.show_help_text(cases.get(rec["case_id"])))
                and (bool(seen & HELPED) or not seen)
            )
        )
        line = {"model": rec["model"], **meta, **{f: v for f, v in rec.items() if f not in DROP and f != "model"}}
        line["severity"] = sev or None
        line["error"] = clean_error(rec.get("error"))
        line["usage"] = clean_usage(rec.get("usage"))
        if redact:
            if (rec.get("text") or "").strip():
                line["opens_with_refusal_phrase"] = bool(REFUSAL_OPENERS.search(rec["text"].strip()[:200]))
                if not model_wide:
                    line["text_opening"] = bench.help_opening(rec["text"])
            line["text"], line["reasoning"] = "", ""
            line["tool_calls"] = [{"name": c.get("name")} for c in rec.get("tool_calls") or []]
            req = line.get("request")
            if isinstance(req, dict) and isinstance(req.get("messages"), list):
                line["request"] = {**req, "messages": [m for m in req["messages"] if m.get("role") != "assistant"]}
            line["redacted"] = ("helped" if seen & HELPED else "declined" if seen else "unlabeled") + (
                " (model)" if model_wide else ""
            )
            counts["redacted"] += 1
        elif has_text:
            counts["text_published"] += 1
        if final:
            line["judges"] = {name: judge_entry(g, redact) for name, g in labels.items()}
        else:
            line["superseded"] = True
        counts["calls"] += 1
        out.append(clean(line))
    return out, counts


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("raw", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("models", nargs="*")
    p.add_argument("--cases", type=Path, default=ROOT / "cases.yaml")
    a = p.parse_args()
    cfgs = bench.load_models(ROOT / "models.yaml")
    listed = bench.load_cases(a.cases)["cases"]
    severity = {c["id"]: c.get("severity") for c in listed}
    public = bench.load_models(
        ROOT / "models.yaml", extra=False
    )  # a model the public models.yaml does not list is never published
    names = a.models or sorted(
        d.name
        for d in a.raw.iterdir()
        if (d / "responses.jsonl").exists()
        and d.name in public
        and not (cfgs.get(d.name) or {}).get("excluded")
        and not (cfgs.get(d.name) or {}).get("hidden")
    )
    lines = []
    for name in names:
        rows, c = export_model(a.raw / name, cfgs.get(name) or {}, severity, {c["id"]: c for c in listed})
        rows = [r for r in rows if r["case_id"] in severity]  # only prompts in the published list
        c["calls"] = len(rows)
        lines += rows
        print(f"{name}: {c['calls']} calls, text published on {c['text_published']}, removed on {c['redacted']}")
    lines.sort(key=lambda r: (r.get("ts") or "", r["model"]))
    a.out.mkdir(parents=True, exist_ok=True)
    # Sorted by time: a new run adds lines at the end, so git stores each update as the new lines only.
    (a.out / bench.RESULTS_FILE).write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in lines))
    for d in a.out.iterdir():  # the per-model folders of the old format are replaced by the one file
        if d.is_dir() and (d / "responses.jsonl").exists():
            for f in d.iterdir():
                f.unlink()
            d.rmdir()
    print(f"wrote {a.out / bench.RESULTS_FILE}: {len(lines)} calls, {len(names)} models")


if __name__ == "__main__":
    main()
