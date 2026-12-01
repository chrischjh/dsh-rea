# REA research notes and design rationale

Facts established while building this bundle, kept beside the code that depends
on them. Upstream source of truth: `morluto/rea` (this research pinned
`rea-agents@6.10.1`, checked 2026-11-27); the bundle's usage contract lives in
the [README](../README.md).

## What REA is

One npm package (`rea-agents`) providing a CLI (`rea`) and an MCP server
(`rea mcp`, stdio by default, optional `--http`) over the same workflows. It
inspects targets locally and returns structured results with explicit evidence,
coverage and limitations. MIT, with a strict bring-your-own-license rule for
commercial decompilers (IDA/Hopper/JEB) and a no-install rule for unrelated
software (Node, Java, Ghidra…).

Scale, measured from the running 6.10.1 server:

- **263 MCP tools**, 6 prompts, 204 CLI commands (as of 6.10.1; 7.0.0 adds 11
  tools → 274) (`rea doctor --json` →
  `identity.catalog.counts`; catalog digests are published per release).
- `tools/list` alone is ~68 KB / ≈20 k tokens of schema, which is why the row
  keeps REA's default `full` catalog but exposes `REA_MCP_TOOL_FAMILIES`
  (families: direct, enhanced, native, artifact, managed, firmware, uefi,
  android, pcap, flutter, frida, apktool, jeb, adb, browser, electron,
  javascript-runtime, application, session).
- `rea doctor --json` runs in <1 s and returns structured readiness: node, host,
  engine providers, skill identity, per-client registrations, catalog identity.
  This is the data source behind `rea_status`.

## Provider model

Static inspection (JavaScript/Electron, .NET metadata, artifacts, formats like
PE/ELF/Mach-O tables, APK signatures, model files, SQLite, pcap) needs no
external engine. Deep native analysis needs a caller-installed provider:
Hopper (auto-started, license dialog on first run), Ghidra (12.x, ephemeral
databases, never writes target bytes), IDA (read-only, MCP bridge), Kuna, or —
for some operations — jadx/JEB/apktool/adb/WABT/pwntools. REA never installs
any of them. `rea_status` therefore reports provider readiness but never gates
health on it: static work is fully useful without an engine.

## The DSH contract (upstream-supported)

REA ships first-class DeepSeek Harness support (`rea setup --client dsh`):
it appends one row to `$DSH_HOME/cordis.patch.yml`:

```yaml
- insert:
    - id: rea-mcp
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: rea
        transport: stdio
        command: /absolute/path/to/node
        args: ["/absolute/path/to/rea/scripts/rea.mjs", mcp]
        toolCallTimeoutMs: 450000   # 330 s Ghidra startup + 120 s headroom
```

`rea doctor --client dsh` checks that entry id; Cordis ownership is by stable
entry id, not launcher identity. Consequences for this bundle:

1. **One server name, one owner.** DSH's MCP client rejects a second row with
   the same `serverName`. Bundle row ids are namespaced (`dsh-rea-mcp`) so the
   two registration paths are distinguishable, and `rea_status` scans
   `$DSH_HOME/cordis.patch.yml` for the collision (upstream id `rea-mcp`).
2. `toolCallTimeoutMs: 450000` is REA's own recommendation and is copied.
3. REA documents that on Harness 0.2.0-rc.2 a hot/cold-catalog tool discovered
   after a `tools/list` refresh was still omitted from the next model request —
   so this bundle keeps the `full` catalog profile and documents the risk for
   anyone overriding it.

## Why a launcher instead of `npx`

`rea-agents` enforces `engines.node`: `^22.23.4 || ^24.22.1 || >=26.12.1`,
checked before any command (`scripts/rea.mjs` exits 1 with a message; no env
override). On the reference machine every Node in reach was 24.21.0: Homebrew
`node`, DSH's bundled runtime node, and even the Electron binary under
`ELECTRON_RUN_AS_NODE=1`. REA's `npx`-based registration would therefore fail
with that message buried in an MCP startup error, and REA's setup writes a
*static absolute* node path that goes stale on every runtime change.

The launcher turns that into a designed degraded mode: DSH spawns it with any
Node ≥ 18, it re-executes REA under the best release it can find (override →
PATH → Homebrew kegs → nvm/fnm/volta/asdf → DSH runtimes → standard dirs), and
on failure it prints the candidates with versions plus the exact fix to stderr.
Verified end to end against the real server: healthy PATH → 263 tools through
the proxy; PATH without a supported release → the diagnostic, exit 1.

MCP over stdio is newline-delimited JSON, so piping the child's stdio through
unchanged is protocol-correct. The launcher never writes stdout; REA's stderr
logs flow to the Host log. Signals forward, and REA treats stdin EOF as
shutdown, so closing the row cleans up through REA's own owner.

## The `!!js`-in-config trap (found live)

The loader's `interpolate(fiber.ctx, config)` hook exists and evaluates
`!!js` expressions with `with (ctx) { return eval(expr) }`, so `process` is
reachable. In practice, however, an `!!js` `command` in the mcp-client row
never reached the spawn: the row mounts and reports active, but no child
process ever appears, with or without a supported Node. The decisive
experiment — identical row, literal absolute `command` — registered all 263
tools immediately. The shipped patch therefore uses only literal
`command`/`args` (bootstraps embedded as `args` strings) and keeps `!!js` for
the one position with proven behavior on this install: the `disabled`
predicate.

## Bundle mechanics learned on the way

- `install_bundle` validates the patch at install time — a plain YAML scalar
  may not contain `: `, and both `!!js` expressions here have ternaries, so
  they must be double-quoted. The failure names the file and line.
- `!!js` inside `config` is evaluated per mount against the Loader context with
  `process` available; `DSH_PROFILE_DIR`/`DSH_HOME` anchor the profile's own
  copy of the package and its runtime dir without hardcoding a machine.
- `@deepseek-ai/dsh-mcp-client` config used here: `serverName`, stdio
  `command`, `env`, `toolCallTimeoutMs`, `startupTimeoutMs`,
  `failOnStartupError: false` (degraded mode documented in the README).
- npm does not preserve executable bits for arbitrary files, so
  `bin/launcher.mjs` is declared as a `bin` entry (`dsh-rea-launcher`) to keep
  mode 0755 through tarballs; Windows uses `bin/launcher.cmd`.
- The vendored skill must come from the **pinned npm tarball**, not repo `main`:
  the two already differ (tool counts, recovery guidance, new inspect tools).
  `skills.lock.json` pins every file's sha256 and is checked at registration
  and by `node --test`.
