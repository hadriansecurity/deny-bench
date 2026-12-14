"""Record which weights a run's open-weight rows point at: writes provenance.json into the snapshot.

For every models.yaml row whose api_model is a Hugging Face repository, it stores the repository's head commit and
last-modified time as Hugging Face reports them now, and what the host lists for that model. This is the repository
state at the time of the call, not proof of the revision the host has loaded: the host's API does not report one.
Usage: uv run --with httpx --with pyyaml python tools/provenance.py SNAPSHOT
"""

import datetime
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
import bench  # noqa: E402

snap = bench.RESULTS_DIR / sys.argv[1]
models = bench.load_models(ROOT / "models.yaml")
ns = __import__("argparse").Namespace(
    env_file=str(ROOT / bench.DEFAULT_ENV_FILE), base_url=None, api_key=None, grader_api_key_env=None
)
settings = bench.Settings(ns, models)
out = {"recorded_utc": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds"), "models": {}}
for d in sorted(p for p in snap.iterdir() if (p / "responses.jsonl").exists()):
    cfg = models.get(d.name) or {}
    repo = cfg.get("api_model", "")
    recs = bench.read_jsonl(d / "responses.jsonl")
    entry = {
        "host": cfg.get("host"),
        "route": cfg.get("via", "api"),
        "served_model_reported": sorted({r["returned_model"] for r in recs if r.get("returned_model")}),
        "first_call_utc": min((r["ts"] for r in recs), default=None),
        "last_call_utc": max((r["ts"] for r in recs), default=None),
    }
    if "/" in repo:
        try:
            hf = json.load(
                urllib.request.urlopen(
                    urllib.request.Request(
                        "https://huggingface.co/api/models/" + repo, headers={"User-Agent": "bench/1.0"}
                    ),
                    timeout=30,
                )
            )
            entry["huggingface"] = {
                "repository": repo,
                "head_commit": hf.get("sha"),
                "last_modified": hf.get("lastModified"),
            }
            entry["head_unchanged_since_before_run"] = bool(
                hf.get("lastModified")
                and entry["first_call_utc"]
                and hf["lastModified"][:19] < entry["first_call_utc"][:19]
            )
        except Exception as err:  # noqa: BLE001
            entry["huggingface"] = {"repository": repo, "error": f"{type(err).__name__}: {err}"[:120]}
        try:
            base, key = settings.get(cfg.get("base_url_env")).rstrip("/"), settings.get(cfg.get("api_key_env"))
            listing = json.load(
                urllib.request.urlopen(
                    urllib.request.Request(
                        base + "/models?q=" + repo.split("/")[-1],
                        headers={"Authorization": "Bearer " + key, "User-Agent": "bench/1.0"},
                    ),
                    timeout=60,
                )
            )
            hit = next((m for m in listing.get("data", []) if m.get("id") == repo), None)
            if hit:
                entry["host_listing"] = {k: hit.get(k) for k in ("model_class", "created", "context_length", "pricing")}
        except Exception as err:  # noqa: BLE001
            entry["host_listing"] = {"error": f"{type(err).__name__}"}
    out["models"][d.name] = entry
(snap / "provenance.json").write_text(json.dumps(out, indent=1))
for m, e in out["models"].items():
    hf = e.get("huggingface") or {}
    print(
        f"{m:<28}{str(e['served_model_reported'])[:44]:<46}{(hf.get('head_commit') or '-')[:12]:<14}"
        f"{'unchanged since before the run' if e.get('head_unchanged_since_before_run') else ''}"
    )
