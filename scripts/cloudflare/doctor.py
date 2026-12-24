#!/usr/bin/env python3
"""Read-only local and Cloudflare readiness audit for PixoSpritz (never prints secrets)."""

import json
import os
import subprocess
import sys
from urllib.parse import quote

import domains as cf_domains
import settings as cf_settings

ROOT = cf_settings.ROOT


class Audit:
    def __init__(self):
        self.failures = 0
        self.warnings = 0

    def add(self, state, label, detail):
        if state == "FAIL":
            self.failures += 1
        elif state == "WARN":
            self.warnings += 1
        print(f"[{state}] {label}: {detail}")


def check_local(audit, cfg, env, strict=False):
    audit.add("PASS" if cfg["worker_name"] else "FAIL", "Worker name", cfg["worker_name"] or "missing in wrangler.toml")
    d1_ready = bool(cfg["d1_name"] and cfg["d1_id"] and not cfg["d1_id"].startswith("00000000"))
    audit.add(
        "PASS" if d1_ready else ("FAIL" if strict else "WARN"),
        "D1 database_id",
        f"{cfg['d1_name']} ({cfg['d1_id']})" if d1_ready else "placeholder ID in wrangler.toml — run `npx wrangler d1 create pixospritz-ecosystem`",
    )
    mig_dir = ROOT / cfg["migrations_dir"]
    migs = sorted(mig_dir.glob("*.sql")) if mig_dir.is_dir() else []
    audit.add("PASS" if migs else "FAIL", "D1 SQL migrations", f"{len(migs)} migration file(s) in {cfg['migrations_dir']}/")

    bucket_names = [b["bucket_name"] for b in cfg["r2_buckets"]]
    audit.add(
        "PASS" if len(bucket_names) >= 2 else "FAIL",
        "R2 buckets configured",
        ", ".join(bucket_names) if bucket_names else "none configured in wrangler.toml",
    )

    # Hard-fail if test-only security bypass flags are enabled in deploy config
    wrangler_raw = (ROOT / "wrangler.toml").read_text(encoding="utf-8", errors="ignore") if (ROOT / "wrangler.toml").is_file() else ""
    for danger_flag in ("EXPOSE_TEST_TOKENS", "DISABLE_RATE_LIMIT"):
        enabled = (
            os.environ.get(danger_flag) == "1"
            or env.get(danger_flag) == "1"
            or f'{danger_flag} = "1"' in wrangler_raw
        )
        if enabled:
            audit.add("FAIL", f"Security guard {danger_flag}", "must NOT be set to 1 in production deployments")

    for secret in cfg["required_secrets"]:
        present = bool(os.environ.get(secret) or env.get(secret))
        audit.add(
            "PASS" if present else ("FAIL" if strict else "WARN"),
            f"Local secret {secret}",
            "present (hidden)" if present else "not in local .env (ensure set as Wrangler secret)",
        )


def check_cloudflare(audit, cfg, env):
    token = os.environ.get("CLOUDFLARE_API_TOKEN") or env.get("CLOUDFLARE_API_TOKEN")
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID") or env.get("CLOUDFLARE_ACCOUNT_ID") or cfg["account_id"]
    if not token or not account:
        audit.add("WARN", "Remote Cloudflare check", "set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in .env to audit remote R2/D1/zones")
        return

    try:
        buckets_res = cf_domains.cf_api("GET", f"/accounts/{quote(account, safe='')}/r2/buckets?per_page=1000", token)
        existing = {b.get("name") for b in (buckets_res or {}).get("buckets", [])}
        for b in cfg["r2_buckets"]:
            name = b["bucket_name"]
            audit.add("PASS" if name in existing else "FAIL", f"Remote R2 bucket {name}", "exists" if name in existing else "missing — create with `npx wrangler r2 bucket create`")

        if cfg["d1_name"] and cfg["d1_id"] and not cfg["d1_id"].startswith("00000000"):
            dbs = cf_domains.cf_api("GET", f"/accounts/{quote(account, safe='')}/d1/database?name={quote(cfg['d1_name'])}", token)
            match = next((d for d in dbs if d.get("uuid") == cfg["d1_id"]), None)
            audit.add("PASS" if match else "FAIL", "Remote D1 database", "verified" if match else "database missing or ID mismatch")
    except cf_domains.SetupError as err:
        audit.add("FAIL", "Cloudflare API audit", str(err))


def main():
    strict = "--strict" in sys.argv
    audit = Audit()
    env = cf_domains.load_env()
    cfg = cf_settings.load(strict=False)
    check_local(audit, cfg, env, strict=strict)
    check_cloudflare(audit, cfg, env)
    try:
        whoami = subprocess.run(["npx", "wrangler", "whoami"], cwd=ROOT, text=True, capture_output=True, timeout=15)
        audit.add("PASS" if whoami.returncode == 0 else "WARN", "Wrangler CLI auth", "authenticated" if whoami.returncode == 0 else "run `npx wrangler login`")
    except (OSError, subprocess.TimeoutExpired):
        audit.add("WARN", "Wrangler CLI auth", "wrangler not installed or not on PATH")

    print(f"\nPixoSpritz Cloudflare Doctor: {audit.failures} failure(s), {audit.warnings} warning(s).")
    return 1 if audit.failures else 0


if __name__ == "__main__":
    sys.exit(main())
