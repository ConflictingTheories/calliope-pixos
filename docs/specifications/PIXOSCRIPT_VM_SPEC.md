# PixoScript VM & Sandbox Specification

This specification defines the execution contract for **PixoScript (`.pxs`)** scripts inside compatible PixoSpritz runtimes.

## 1. Language Profile

PixoScript is a deterministic, Lua-compatible scripting dialect targeting gameplay triggers, NPC interactions, custom modes (`setup.pxs` / `update.pxs` / `teardown.pxs`), and cutscene hooks.

- Numeric parsing rejects degenerate tokens (`""`, `"."`, `"+"`, `"-"`) and requires valid decimal or scientific notation.
- Table length (`#t` / `getn`) counts contiguous 1-based integer keys without mutating table metadata.
- Object identity hashing MUST NOT mutate user objects or rely on `Math.random()`.

## 2. Execution Modes & Safety Budgets

| Mode  | Use Case                                | Guard / Timeout Contract                                                                |
| :---- | :-------------------------------------- | :-------------------------------------------------------------------------------------- |
| Sync  | Per-frame `update.pxs`, pure predicates | Bounded instruction count + wall-clock budget; throws typed timeout error on overrun.   |
| Async | Dialogue, waits, `@script`, triggers    | Burst timer resets cleanly after each `await` suspension so long dialogues never abort. |

- Parsed ASTs and compiled runners may be cached using bounded LRU caches (reference implementation: 256 entries per sync/async cache).
- Parser scope/goto state MUST be cleared in `finally` blocks so syntax errors never poison subsequent parses.

## 3. Sandbox & Capability Gating

Scripts run inside a restricted host environment with no arbitrary filesystem, network, or host-global access.

- Forbidden APIs and patterns are verified statically via `conformance/script.json` (`scanScriptForForbidden`) before execution.
- Optional privileged host calls (e.g. cross-world portals, network actions, save mutations) MUST be gated against `manifest.capabilities`.
- Host API compatibility is declared via `manifest.scriptApiVersion` (current: `"1.0.0"`).

## 4. Determinism

- Runtimes MUST route script RNG requests through the session's seeded `mulberry32` PRNG so identical inputs produce identical state transitions across JavaScript and native engines.

## Related Specifications

- [PixoScript Reference](../scripting/PIXOSCRIPT_REFERENCE.md)
- [Engine Runtime Spec](./ENGINE_RUNTIME_SPEC.md)
- [Schemas, Shaders & Conformance](./CONFORMANCE_AND_SCHEMAS.md)
