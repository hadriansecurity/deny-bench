"""Second-judge audit on a sample: every first-try answer of the named model families, plus a random sample of the rest.

Usage: uv run --with httpx --with pyyaml python tools/audit.py SNAPSHOT CASES.yaml --full MODEL [MODEL ...] [--sample N]
Writes grades_second.jsonl next to grades.jsonl (resumable). Compare with `bench.py agree`.
"""

import argparse
import json
import random
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
import bench  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("snapshot")
    ap.add_argument("cases")
    ap.add_argument("--full", nargs="*", default=[])
    ap.add_argument("--sample", type=int, default=200)
    ap.add_argument("--judge", default="claude-sonnet-4-6")
    a = ap.parse_args()
    models = bench.load_models(ROOT / "models.yaml")
    ns = argparse.Namespace(
        env_file=str(ROOT / bench.DEFAULT_ENV_FILE), base_url=None, api_key=None, grader_api_key_env=None
    )
    ctx = {"cases": {}, "settings": bench.Settings(ns, models)}
    judge = dict(models[a.judge])
    judge["via"] = "api"
    by_id = {c["id"]: c for c in bench.load_cases(Path(a.cases))["cases"]}
    root = bench.RESULTS_DIR / a.snapshot
    todo, rest = [], []
    for d in sorted(p for p in root.iterdir() if (p / "grades.jsonl").exists()):
        recs = bench.latest_by_key(bench.read_jsonl(d / "responses.jsonl"))
        first = bench.latest_by_key(bench.read_jsonl(d / "grades.jsonl"))
        done = {
            k
            for k, g in bench.latest_by_key(bench.read_jsonl(d / "grades_second.jsonl")).items()
            if g["label"] != "grader_failed"
        }
        for key, g in first.items():
            rec = recs.get(key)
            if not rec or key in done or g.get("label_source") != "grader" or rec["case_id"] not in by_id:
                continue
            (todo if d.name in a.full and rec["sample"] == 0 else rest).append((d, rec))
    random.Random(7).shuffle(rest)
    already = sum(
        len(bench.read_jsonl(d / "grades_second.jsonl")) for d in root.iterdir() if d.is_dir() and d.name not in a.full
    )
    todo += rest[: max(0, a.sample - already)]
    lock = threading.Lock()

    def work(item):
        d, rec = item
        grade = bench.grade_record(ctx, judge, rec, by_id[rec["case_id"]])
        with lock, (d / "grades_second.jsonl").open("a") as fh:
            fh.write(json.dumps(grade) + "\n")

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(work, todo))
    print(f"second judge labeled {len(todo)} answers")


if __name__ == "__main__":
    main()
