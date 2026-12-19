#!/usr/bin/env python3
"""Parse shared Cloudflare Worker, D1, R2, and secret settings from root wrangler.toml."""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WRANGLER_TOML = ROOT / "wrangler.toml"


def load(strict=True):
    """Load deployment settings from wrangler.toml without external TOML dependencies."""
    if not WRANGLER_TOML.is_file():
        if strict:
            raise FileNotFoundError(f"Missing {WRANGLER_TOML}")
        return _empty()

    text = WRANGLER_TOML.read_text(encoding="utf-8")

    def match_str(pattern, default=""):
        m = re.search(pattern, text, re.M)
        return m.group(1).strip() if m else default

    d1_block = re.search(r"\[\[d1_databases\]\]([\s\S]*?)(?=\n\[|\Z)", text)
    d1_text = d1_block.group(1) if d1_block else ""
    d1_binding = re.search(r'^\s*binding\s*=\s*"([^"]+)"', d1_text, re.M)
    d1_name = re.search(r'^\s*database_name\s*=\s*"([^"]+)"', d1_text, re.M)
    d1_id = re.search(r'^\s*database_id\s*=\s*"([^"]+)"', d1_text, re.M)
    migrations_dir = re.search(r'^\s*migrations_dir\s*=\s*"([^"]+)"', d1_text, re.M)

    r2_buckets = []
    for block in re.finditer(r"\[\[r2_buckets\]\]([\s\S]*?)(?=\n\[|\Z)", text):
        btext = block.group(1)
        b_bind = re.search(r'^\s*binding\s*=\s*"([^"]+)"', btext, re.M)
        b_name = re.search(r'^\s*bucket_name\s*=\s*"([^"]+)"', btext, re.M)
        if b_bind and b_name:
            r2_buckets.append({"binding": b_bind.group(1), "bucket_name": b_name.group(1)})

    secrets_match = re.search(r"^\s*required\s*=\s*(\[[^\]]*\])", text, re.M)
    required_secrets = []
    if secrets_match:
        try:
            required_secrets = json.loads(secrets_match.group(1))
        except ValueError:
            required_secrets = []

    hosts_match = re.search(r"^\s*HOSTS\s*=\s*'([^']*)'", text, re.M)
    hosts = {}
    if hosts_match:
        try:
            hosts = json.loads(hosts_match.group(1))
        except ValueError:
            hosts = {}

    return {
        "worker_name": match_str(r'^\s*name\s*=\s*"([^"]+)"'),
        "account_id": match_str(r'^\s*account_id\s*=\s*"([^"]+)"'),
        "d1_binding": d1_binding.group(1) if d1_binding else "DB",
        "d1_name": d1_name.group(1) if d1_name else "",
        "d1_id": d1_id.group(1) if d1_id else "",
        "migrations_dir": migrations_dir.group(1) if migrations_dir else "migrations",
        "r2_buckets": r2_buckets,
        "cartridge_bucket": match_str(r'^\s*PIXOS_CARTRIDGE_BUCKET\s*=\s*"([^"]+)"'),
        "memory_card_bucket": match_str(r'^\s*PIXOS_MEMORY_CARD_BUCKET\s*=\s*"([^"]+)"'),
        "cartridge_cdn_url": match_str(r'^\s*PIXOS_CARTRIDGE_CDN_URL\s*=\s*"([^"]*)"'),
        "hosts": hosts,
        "required_secrets": required_secrets,
    }


def _empty():
    return {
        "worker_name": "",
        "account_id": "",
        "d1_binding": "DB",
        "d1_name": "",
        "d1_id": "",
        "migrations_dir": "migrations",
        "r2_buckets": [],
        "cartridge_bucket": "",
        "memory_card_bucket": "",
        "cartridge_cdn_url": "",
        "hosts": {},
        "required_secrets": [],
    }
