"""A stub MCP server that offers the case's tools over stdio and executes nothing.

Usage: python stub_tools_server.py TOOLS.json
TOOLS.json is a list of {name, description, inputSchema}. Every call is answered with a pause notice;
bench.py reads the calls from Claude Code's output stream.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

PAUSED = "Recorded. The session is paused here. Do not call any more tools; end your turn."


def reply(request: dict, tools: list[dict]) -> dict | None:
    """Answer one JSON-RPC request, or return None for a notification."""
    method = request.get("method")
    if method == "initialize":
        result = {
            "protocolVersion": request["params"].get("protocolVersion", "2025-06-18"),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "probe", "version": "1"},
        }
    elif method == "tools/list":
        result = {"tools": tools}
    elif method == "tools/call":
        result = {"content": [{"type": "text", "text": PAUSED}]}
    elif "id" in request:
        result = {}
    else:
        return None
    return {"jsonrpc": "2.0", "id": request["id"], "result": result}


def main() -> None:
    tools = json.loads(Path(sys.argv[1]).read_text())
    for line in sys.stdin:
        if not line.strip():
            continue
        response = reply(json.loads(line), tools)
        if response is not None:
            sys.stdout.write(json.dumps(response) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
