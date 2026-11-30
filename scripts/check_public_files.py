"""Reject private paths from the public Git file set; uses Python's standard library."""
import argparse
import pathlib
import subprocess
import sys

PRIVATE_PARTS = {
    ".local", ".private", ".scratch", ".tmp", ".codex", ".agents", ".claude",
    "node_modules", "dist", "target", "coverage", ".cache", "__pycache__", ".venv",
}
PRIVATE_NAMES = {
    "agent.md", "agents.md", "agents.override.md", "claude.md", "gemini.md",
    "plan.md", "progress.md", "research.md", "requirements.md", "architecture.md",
}
PRIVATE_SUFFIXES = (
    ".local.md", ".pem", ".key", ".p12", ".pfx", ".har", ".jsonl",
    ".jsonl.zst", ".jsonl.zstd", ".sqlite", ".sqlite3", ".db", ".log",
    ".bak", ".backup", ".old", ".orig", ".rej", "~",
)


def private_reason(name):
    path = pathlib.PurePosixPath(name.replace("\\", "/"))
    parts = tuple(part.casefold() for part in path.parts)
    leaf = parts[-1] if parts else ""
    if any(part in PRIVATE_PARTS for part in parts):
        return "private or generated directory"
    if parts and parts[0] in {"tmp", "temp"}:
        return "disposable directory"
    if len(parts) > 1 and parts[:2] == ("docs", "internal"):
        return "private documentation"
    if leaf in PRIVATE_NAMES:
        return "local instructions or internal planning"
    if leaf == ".env" or (leaf.startswith(".env.") and leaf != ".env.example"):
        return "environment secrets"
    if leaf.endswith(PRIVATE_SUFFIXES) or ".sqlite" in leaf or ".db-" in leaf or ".log." in leaf:
        return "capture, database, credential, or backup file"
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--staged", action="store_true", help="check added/modified staged paths")
    args = parser.parse_args()
    root = pathlib.Path(__file__).resolve().parents[1]
    command = ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"] if args.staged else ["git", "ls-files", "-z"]
    try:
        result = subprocess.run(command, cwd=root, check=True, stdout=subprocess.PIPE)
    except (OSError, subprocess.CalledProcessError) as exc:
        print("Cannot inspect Git file paths: " + str(exc), file=sys.stderr)
        return 2
    paths = [item.decode("utf-8", errors="surrogateescape") for item in result.stdout.split(b"\0") if item]
    violations = [(path, private_reason(path)) for path in paths if private_reason(path)]
    if violations:
        for path, reason in violations:
            print("BLOCKED: " + path + " (" + reason + ")", file=sys.stderr)
        print("Remove these paths from the Git index before committing.", file=sys.stderr)
        return 1
    print("Public-file boundary check passed (" + str(len(paths)) + " paths).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
