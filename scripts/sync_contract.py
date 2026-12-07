#!/usr/bin/env python3
"""Copy the contract into another project, or check such a copy. Standard library only.

The same as scripts/sync-contract.mjs, for projects that do not run Node.js.

Usage, run from anywhere:
    python3 <this repo>/scripts/sync_contract.py --to <dir>
    python3 <this repo>/scripts/sync_contract.py --check <dir> [--tag <tag>]

--to copies the contract files from this repository's working tree into <dir>, keeping their
paths, and writes <dir>/manifest.json with the versions, the SHA-256 of each file and where
they came from. --check verifies that the files in <dir> match its manifest and that the
manifest matches this repository's working tree, or a tagged release with --tag.
Exit codes: 0 in sync; 1 out of sync; 2 the check could not run.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = "contract/manifest.json"
# Git calls read this repository by path. Variables a git hook exports (GIT_DIR, GIT_INDEX_FILE, ...)
# would point them at whatever repository runs the hook, so they are dropped.
GIT_ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}


def sha256(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def git(*args: str) -> bytes | None:
    try:
        return subprocess.run(
            ["git", "-C", str(ROOT), *args], check=True, capture_output=True, env=GIT_ENV
        ).stdout
    except (OSError, subprocess.CalledProcessError):
        return None


def reader(tag: str | None):
    if tag is None:

        def read(path: str) -> bytes | None:
            full = ROOT / path
            return full.read_bytes() if full.is_file() else None

        return read
    if git("rev-parse", "--verify", "--quiet", f"refs/tags/{tag}") is None:
        print(f"No tag {tag} in {ROOT}.", file=sys.stderr)
        sys.exit(2)

    def read(path: str) -> bytes | None:
        return git("show", f"refs/tags/{tag}:{path}")

    return read


def main() -> int:
    parser = argparse.ArgumentParser(description="Copy or check the contract.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--to", help="copy the contract into this directory")
    group.add_argument("--check", help="check the copy in this directory")
    parser.add_argument("--tag", help="with --check, compare with this tagged release")
    args = parser.parse_args()
    if args.to and args.tag:
        parser.error("--tag only works with --check")

    read = reader(args.tag)
    where = f"tag {args.tag}" if args.tag else "this repository"
    raw = read(MANIFEST)
    if raw is None:
        print(f"{where} has no {MANIFEST}: build the contract first (npm run build).", file=sys.stderr)
        return 2
    manifest = json.loads(raw)
    for path, digest in manifest["files"].items():
        data = read(path)
        if data is None or sha256(data) != digest:
            print(f"{path} does not match {MANIFEST} in {where}: run npm run build there.", file=sys.stderr)
            return 1

    if args.to:
        target = Path(args.to).resolve()
        for path in manifest["files"]:
            dest = target / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(read(path))
        head = git("rev-parse", "HEAD")
        status = git("status", "--porcelain", "--", *manifest["files"])
        copy = dict(manifest)
        copy["source"] = {
            "commit": head.decode().strip() if head else None,
            "dirty": (status.decode().strip() != "") if status is not None else None,
        }
        (target / "manifest.json").write_text(json.dumps(copy, indent=2) + "\n")
        print(
            f"Copied {len(manifest['files'])} contract files to {target} "
            f"(interface {manifest['interface_version']}, registry {manifest['registry_version']})."
        )
        return 0

    target = Path(args.check).resolve()
    copy_path = target / "manifest.json"
    if not copy_path.is_file():
        print(f"{copy_path} is missing: run sync_contract.py --to {args.check}.", file=sys.stderr)
        return 1
    copy = json.loads(copy_path.read_text())
    problems = []
    for path, digest in copy.get("files", {}).items():
        full = target / path
        if not full.is_file():
            problems.append(f"{path} is missing from the copy")
        elif sha256(full.read_bytes()) != digest:
            problems.append(f"{path} was changed after it was copied")
    for key in ("interface_version", "registry_version"):
        if copy.get(key) != manifest[key]:
            problems.append(f"{key} is {copy.get(key)} in the copy and {manifest[key]} in {where}")
    for path, digest in manifest["files"].items():
        if copy.get("files", {}).get(path) != digest:
            problems.append(f"{path} differs from {where}")
    for path in copy.get("files", {}):
        if path not in manifest["files"]:
            problems.append(f"{path} is in the copy but not in {where}")
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        print(f"The contract copy in {target} is out of sync with {where}.", file=sys.stderr)
        return 1
    print(
        f"The contract copy in {target} matches {where} "
        f"(interface {manifest['interface_version']}, registry {manifest['registry_version']})."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
