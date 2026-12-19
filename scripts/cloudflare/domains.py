#!/usr/bin/env python3
"""Connect Cloudflare zone, Namecheap DNS delegation, Worker custom domains, and R2 buckets."""

import getpass
import json
import os
import re
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import settings as cf_settings

ROOT = cf_settings.ROOT
ENV_FILE = ROOT / ".env"
CF_API = "https://api.cloudflare.com/client/v4"
NAMECHEAP_API = "https://api.namecheap.com/xml.response"


class SetupError(Exception):
    pass


def load_env():
    if not ENV_FILE.is_file():
        return {}
    loaded = {}
    for raw in ENV_FILE.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            key = k.strip()
            val = v.strip().strip("\"'")
            loaded[key] = val
            os.environ.setdefault(key, val)
    return loaded


def save_local_settings(values):
    """Atomically persist API credentials to .env (mode 0600, gitignored)."""
    if ENV_FILE.is_symlink():
        raise SetupError(f"Refusing to write credentials through symlink: {ENV_FILE}")
    for name, value in values.items():
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", name):
            raise SetupError(f"Invalid setting name: {name}")
        if not isinstance(value, str) or "\n" in value or "\r" in value:
            raise SetupError(f"Setting {name} must be a single line")
    lines = ENV_FILE.read_text(encoding="utf-8").splitlines() if ENV_FILE.exists() else []
    pending = dict(values)
    updated = []
    for line in lines:
        key = line.split("=", 1)[0] if "=" in line else ""
        if key in values:
            if key in pending:
                updated.append(f"{key}={pending.pop(key)}")
        else:
            updated.append(line)
    updated.extend(f"{k}={v}" for k, v in pending.items())
    fd, tmp_path = tempfile.mkstemp(prefix=".env-", dir=ROOT, text=True)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write("\n".join(updated) + "\n")
        os.replace(tmp_path, ENV_FILE)
        os.chmod(ENV_FILE, 0o600)
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


def cf_api(method, path, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(
        CF_API + path,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "pixospritz-ops/1",
        },
    )
    try:
        with urlopen(req, timeout=30) as resp:
            payload = json.loads(resp.read().decode())
    except HTTPError as err:
        detail = err.read().decode("utf-8", "replace")
        raise SetupError(f"Cloudflare API HTTP {err.code}: {detail[:300]}") from err
    except (URLError, TimeoutError) as err:
        raise SetupError(f"Cloudflare API request failed: {err}") from err
    if not payload.get("success"):
        msgs = "; ".join(e.get("message", "") for e in payload.get("errors", []))
        raise SetupError(f"Cloudflare API error: {msgs or 'unknown error'}")
    return payload.get("result")


def namecheap_request(command, params, credentials):
    query = {
        "ApiUser": credentials["NAMECHEAP_API_USER"],
        "ApiKey": credentials["NAMECHEAP_API_KEY"],
        "UserName": credentials["NAMECHEAP_USERNAME"],
        "ClientIp": credentials["NAMECHEAP_CLIENT_IP"],
        "Command": command,
        **params,
    }
    req = Request(
        NAMECHEAP_API + "?" + urlencode(query),
        headers={"User-Agent": "pixospritz-ops/1"},
    )
    try:
        with urlopen(req, timeout=30) as resp:
            root = ET.fromstring(resp.read())
    except (HTTPError, URLError, TimeoutError, ET.ParseError) as err:
        raise SetupError(f"Namecheap API failed: {err}") from err
    if root.attrib.get("Status") != "OK":
        errors = [n.text or "" for n in root.iter() if n.tag.rsplit("}", 1)[-1] == "Error"]
        raise SetupError("Namecheap API error: " + ("; ".join(errors) or "unknown error"))
    return root


def test_cloudflare_connection(token=None, account_id=None):
    token = token or os.environ.get("CLOUDFLARE_API_TOKEN")
    if not token:
        return {"ok": False, "message": "CLOUDFLARE_API_TOKEN is not set."}
    try:
        cf_api("GET", "/user/tokens/verify", token)
        account_id = account_id or os.environ.get("CLOUDFLARE_ACCOUNT_ID")
        if account_id:
            acc = cf_api("GET", f"/accounts/{account_id}", token)
            return {"ok": True, "message": f"Token valid · Account: {(acc or {}).get('name', account_id)}"}
        return {"ok": True, "message": "Cloudflare API token is active."}
    except SetupError as err:
        return {"ok": False, "message": str(err)}


def test_namecheap_connection(credentials=None):
    creds = credentials or {k: os.environ.get(k, "") for k in (
        "NAMECHEAP_API_USER", "NAMECHEAP_API_KEY", "NAMECHEAP_USERNAME", "NAMECHEAP_CLIENT_IP"
    )}
    missing = [k for k, v in creds.items() if not v]
    if missing:
        return {"ok": False, "message": f"Missing Namecheap env vars: {', '.join(missing)}"}
    try:
        namecheap_request("namecheap.users.getBalances", {}, creds)
        return {"ok": True, "message": "Namecheap API authenticated."}
    except SetupError as err:
        return {"ok": False, "message": str(err)}


def test_stripe_connection(secret_key=None):
    key = secret_key or os.environ.get("STRIPE_SECRET_KEY")
    if not key:
        return {"ok": False, "message": "STRIPE_SECRET_KEY is not set."}
    req = Request("https://api.stripe.com/v1/balance", headers={"Authorization": f"Bearer {key}"})
    try:
        with urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode())
        mode = "LIVE" if data.get("livemode") else "TEST / Sandbox"
        return {"ok": True, "message": f"Stripe connected ({mode})"}
    except HTTPError as err:
        return {"ok": False, "message": f"Stripe rejected key (HTTP {err.code})"}
    except Exception as err:
        return {"ok": False, "message": f"Stripe connection error: {err}"}


def existing_worker_domain(account_id, hostname, token):
    domains = cf_api("GET", f"/accounts/{account_id}/workers/domains?hostname={hostname}", token)
    return next((d for d in domains if d.get("hostname", "").lower() == hostname.lower()), None)


def existing_r2_domain(account_id, hostname, bucket, token):
    res = cf_api("GET", f"/accounts/{account_id}/r2/buckets/{bucket}/domains/custom", token)
    return next((d for d in (res or {}).get("domains", []) if d.get("domain", "").lower() == hostname.lower()), None)


def import_namecheap_records(apex, zone_id, token, credentials, sld, tld):
    root = namecheap_request("namecheap.domains.dns.getHosts", {"SLD": sld, "TLD": tld}, credentials)
    host_res = next((n for n in root.iter() if n.tag.rsplit("}", 1)[-1] == "DomainDNSGetHostsResult"), None)
    if host_res is None or host_res.attrib.get("IsUsingOurDNS", "false").lower() != "true":
        raise SetupError("Namecheap DNS is not active for this domain; refusing nameserver switch.")
    supported = {"A", "AAAA", "CNAME", "MX", "TXT"}
    existing = cf_api("GET", f"/zones/{zone_id}/dns_records?per_page=5000", token)
    existing_keys = {
        (r.get("type"), r.get("name", "").lower().rstrip("."), r.get("content", ""), r.get("priority"))
        for r in existing
    }
    added = 0
    for node in host_res:
        if node.tag.rsplit("}", 1)[-1] != "Host":
            continue
        rtype = node.attrib.get("Type", "").upper()
        if rtype not in supported:
            continue
        label = node.attrib.get("Name", "@")
        rname = apex if label == "@" else f"{label}.{apex}"
        content = node.attrib.get("Address", "")
        if not content:
            continue
        rec = {"type": rtype, "name": rname, "content": content, "proxied": False, "ttl": 1800}
        if rtype == "MX":
            rec["priority"] = int(node.attrib.get("MXPref", "10"))
        key = (rtype, rname.lower(), content, rec.get("priority"))
        if key not in existing_keys:
            cf_api("POST", f"/zones/{zone_id}/dns_records", token, rec)
            existing_keys.add(key)
            added += 1
    return added


def ask(question, default=""):
    suffix = f" [{default}]" if default else ""
    try:
        answer = input(f"{question}{suffix}: ").strip()
    except (EOFError, KeyboardInterrupt):
        print()
        return default
    return answer or default


def require_setting(name, prompt, secret=False):
    val = os.environ.get(name, "").strip()
    if val:
        return val
    val = (getpass.getpass(prompt + ": ") if secret else input(prompt + ": ")).strip()
    if not val:
        raise SetupError(f"{name} is required.")
    if ask(f"Save {name} in .env (gitignored, mode 0600)? [y/N]", "n").lower() == "y":
        save_local_settings({name: val})
    os.environ[name] = val
    return val


def normalize_domain(value, label):
    val = value.strip().lower().rstrip(".")
    if "://" in val:
        val = val.split("://", 1)[1].split("/", 1)[0]
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?", val) or ".." in val:
        raise SetupError(f"Invalid {label}: {val}")
    return val


def split_domain_parts(apex):
    compound = {"co.uk", "org.uk", "com.au", "co.nz", "com.br", "co.jp", "co.in"}
    tld = next((s for s in sorted(compound, key=len, reverse=True) if apex.endswith("." + s)), apex.rsplit(".", 1)[-1])
    sld = apex[: -(len(tld) + 1)]
    return sld, tld


def wait_for_active_zone(zone_id, token, seconds=90):
    deadline = time.monotonic() + seconds
    while True:
        zone = cf_api("GET", f"/zones/{zone_id}", token)
        if zone.get("status") == "active":
            return zone
        remaining = int(deadline - time.monotonic())
        if remaining <= 0:
            return zone
        print(f"Waiting for Cloudflare zone activation ({remaining}s left)...", flush=True)
        time.sleep(min(15, remaining))


def clear_hostname_conflicts(zone_id, hostname, token):
    records = cf_api("GET", f"/zones/{zone_id}/dns_records?name={hostname}&per_page=100", token)
    conflicts = [r for r in records if r.get("type") in {"A", "AAAA", "CNAME"}]
    if not conflicts:
        return True
    print(f"Conflicting DNS records found for {hostname}:")
    for r in conflicts:
        print(f"  {r.get('type')} -> {r.get('content')}")
    if ask(f"Delete these conflicting records for {hostname}?", "no").lower() not in ("y", "yes"):
        return False
    for r in conflicts:
        cf_api("DELETE", f"/zones/{zone_id}/dns_records/{r['id']}", token)
    return True


def attach_r2_domain(account_id, zone_id, hostname, bucket, token):
    path = f"/accounts/{account_id}/r2/buckets/{bucket}/domains/custom"
    existing = existing_r2_domain(account_id, hostname, bucket, token)
    if existing:
        if not existing.get("enabled"):
            cf_api("PUT", f"{path}/{hostname}", token, {"enabled": True})
        return f"R2 {bucket}: {hostname} already connected."
    cf_api("POST", path, token, {"domain": hostname, "zoneId": zone_id, "enabled": True})
    return f"R2 {bucket}: connected {hostname}."


def update_wrangler_hosts(hosts, cdn_url=""):
    toml_path = cf_settings.WRANGLER_TOML
    if not toml_path.is_file():
        return
    text = toml_path.read_text(encoding="utf-8")
    hosts_line = f"HOSTS = '{json.dumps(hosts, separators=(',', ':'))}'"
    if re.search(r"(?m)^HOSTS\s*=.*$", text):
        text = re.sub(r"(?m)^HOSTS\s*=.*$", hosts_line, text)
    else:
        text = text.rstrip() + "\n" + hosts_line + "\n"
    if cdn_url:
        cdn_line = f'PIXOS_CARTRIDGE_CDN_URL = "{cdn_url}"'
        if re.search(r"(?m)^PIXOS_CARTRIDGE_CDN_URL\s*=.*$", text):
            text = re.sub(r"(?m)^PIXOS_CARTRIDGE_CDN_URL\s*=.*$", cdn_line, text)
    toml_path.write_text(text, encoding="utf-8")


def setup():
    load_env()
    cfg = cf_settings.load(strict=False)
    token = require_setting("CLOUDFLARE_API_TOKEN", "Cloudflare API token (hidden)", secret=True)
    account_id = require_setting("CLOUDFLARE_ACCOUNT_ID", "Cloudflare account ID")
    worker_name = cfg["worker_name"] or "pixospritz"
    cartridge_bucket = cfg["cartridge_bucket"] or "pixospritz-cartridges"

    default_apex = (cfg["hosts"] or {}).get("main") or "pixospritz.com"
    apex = normalize_domain(ask("Registered apex domain", default_apex), "apex domain")
    worker_host = normalize_domain(ask("Main Worker hostname", apex), "Worker hostname")
    cdn_host = normalize_domain(ask("Public R2 cartridges CDN hostname", f"cdn.{apex}"), "R2 CDN hostname")

    print(f"\nPlan:\n  Worker {worker_name:24} -> {worker_host}\n  R2     {cartridge_bucket:24} -> {cdn_host}")
    if ask("Continue?", "no").lower() not in ("y", "yes"):
        print("Cancelled.")
        return

    zones = cf_api("GET", f"/zones?name={apex}&per_page=50", token)
    zone = next((z for z in zones if z.get("name", "").lower() == apex), None)
    if not zone:
        if ask(f"Create Cloudflare zone for {apex}?", "no").lower() not in ("y", "yes"):
            return
        zone = cf_api("POST", "/zones", token, {"account": {"id": account_id}, "name": apex, "type": "full"})
        print(f"Created zone {apex} ({zone.get('status')}).")

    if zone.get("status") != "active":
        sld, tld = split_domain_parts(apex)
        creds = {
            "NAMECHEAP_API_USER": require_setting("NAMECHEAP_API_USER", "Namecheap API user"),
            "NAMECHEAP_API_KEY": require_setting("NAMECHEAP_API_KEY", "Namecheap API key", secret=True),
            "NAMECHEAP_USERNAME": require_setting("NAMECHEAP_USERNAME", "Namecheap username"),
            "NAMECHEAP_CLIENT_IP": require_setting("NAMECHEAP_CLIENT_IP", "Allowlisted IPv4 for Namecheap"),
        }
        added = import_namecheap_records(apex, zone["id"], token, creds, sld, tld)
        print(f"Imported {added} DNS record(s) from Namecheap into Cloudflare.")
        nameservers = zone.get("name_servers") or []
        if nameservers and ask(f"Switch Namecheap nameservers for {apex} to {', '.join(nameservers)}?", "no").lower() in ("y", "yes"):
            namecheap_request("namecheap.domains.dns.setCustom", {"SLD": sld, "TLD": tld, "NameServers": ",".join(nameservers)}, creds)
            zone = wait_for_active_zone(zone["id"], token)
        if zone.get("status") != "active":
            print("Zone is pending DNS propagation; re-run `setup` once active.")
            return

    if clear_hostname_conflicts(zone["id"], worker_host, token):
        cf_api("PUT", f"/accounts/{account_id}/workers/domains", token, {
            "hostname": worker_host, "service": worker_name, "enabled": True,
            "zone_id": zone["id"], "zone_name": apex,
        })
        print(f"Worker attached: {worker_host}")

    if clear_hostname_conflicts(zone["id"], cdn_host, token):
        print(attach_r2_domain(account_id, zone["id"], cdn_host, cartridge_bucket, token))

    update_wrangler_hosts({"main": worker_host}, cdn_url=f"https://{cdn_host}")
    print("Updated wrangler.toml HOSTS and PIXOS_CARTRIDGE_CDN_URL.")


def show_status():
    load_env()
    cfg = cf_settings.load(strict=False)
    print("=== PixoSpritz Connection & Domain Status ===")
    for label, res in (
        ("Cloudflare", test_cloudflare_connection()),
        ("Namecheap", test_namecheap_connection()),
        ("Stripe", test_stripe_connection()),
    ):
        flag = "PASS" if res["ok"] else "WARN"
        print(f"  [{flag}] {label}: {res['message']}")
    print(f"  Worker: {cfg['worker_name']} | D1: {cfg['d1_name']} ({cfg['d1_id']})")
    print(f"  R2 Buckets: {[b['bucket_name'] for b in cfg['r2_buckets']]}")
    print(f"  HOSTS: {cfg['hosts']}")


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("setup", "status", "verify"):
        sys.exit("Usage: python3 scripts/cloudflare/domains.py setup | status | verify")
    if sys.argv[1] == "setup":
        try:
            setup()
        except (SetupError, OSError, ValueError, KeyError) as err:
            sys.exit(f"Domain setup stopped: {err}")
        return
    show_status()


if __name__ == "__main__":
    main()
