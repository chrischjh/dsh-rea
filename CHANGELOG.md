# Changelog

## 0.4.4

- Support DSH 0.4.x: `engines.dsh` widened from `<0.4.0` to `<0.5.0`.
- Verified on **DSH 0.4.0-rc.1**: the bundle row is active, `rea_status` and all 288 `mcp__rea__*` tools register, and the skill is present in the catalog. The 0.4 upgrade guides reach no surface this bundle uses; `presentCall` is still accepted. `ctx.connection.requestRejection` is gone in 0.4, so the detail routes rely on DSH's own webserver authentication — an anonymous POST to `/rea/status` returns 401.
- Upstream `rea-agents` stays at 7.2.0; no skill or catalog change.

## 0.4.3

- Support REA 7.2.0: the vendored `reverse-engineer-anything` skill is re-synced
  byte-for-byte from `rea-agents@7.2.0` (skill metadata 63 -> 64; 9 of 10 files
  changed, plus a new `references/vb6-native-ocx.md`), and `skills.lock.json`
  pins 7.2.0.
- Catalog grows to 288 MCP tools (+3, none removed): `cluster_artifacts`,
  `inspect_file_strings`, `inspect_python_wheel`.
- External-tool notes: YARA-X (`yr`) is now accepted beside YARA, Wireshark 5.x
  `tshark` is accepted, and JavaScript source recovery names Wakaru on Linux.
  Node support range is unchanged and the launcher needs no change.

## 0.4.1

- Fix the Client half never loading on DSH 0.3: `client.js` registered itself
  as `dsh-rea`, but the module system claims a client bundle by the boot graph
  row id, which is the package name. The registration id is now
  `@chrischjh/dsh-rea`, so the Plugins detail section appears again (the
  previous symptom was "loaded without registering" and a silently missing
  section).

## 0.4.0

- Support DSH 0.3.x: the declared requirement was `>=0.2.0-rc.2 <0.3.0`,
  which rejects the running 0.3.0-rc.1 even though every surface this bundle
  uses still works (tools, skill, prompt section, MCP row, detail section).
  The range is now `>=0.2.0-rc.2 <0.4.0`; 0.2.x stays supported.
- Support REA 7.1.0: skill re-synced byte-for-byte from `rea-agents@7.1.0`,
  `skills.lock.json` pins 7.1.0, and the catalog grows to 285 MCP tools
  (+11, none removed): `identify_native_toolchain`, `inspect_baml`,
  `inspect_evtx_archive`, `inspect_firmware_architecture_candidates`,
  `inspect_firmware_mmio`, `inspect_procedure_hardware_instructions`,
  `inspect_uniffi_library`, `inventory_managed_features`,
  `recover_protobuf_descriptors`, `sample_windows_process`,
  `search_instructions`. No new external tools are required.

## 0.3.1

- Fix discovery missing a global `rea-agents` install behind a symlinked Node
  (Homebrew, fnm, volta): the launcher now resolves the real executable path
  and derives the global module root from it, so an `npm install -g
  rea-agents@7.0.0` next to a 6.10.1 npx cache is actually used.

## 0.3.0

- Support REA 7.0.0: the vendored `reverse-engineer-anything` skill is re-synced
  byte-for-byte from `rea-agents@7.0.0` (5 of 9 files changed) and
  `skills.lock.json` pins 7.0.0.
- Catalog grows to 274 MCP tools (+11, none removed): `define_native_data_types`,
  `inspect_deb_package`, `inspect_esp_nvs`, `inspect_firmware_vector_table`,
  `inspect_labview_artifact`, `inspect_macho_function_starts`,
  `inspect_oci_image_layout`, `inspect_pe_overlay`, `inspect_pe_unwind_ranges`,
  `inspect_vsix_package`, `inspect_yara_matches`.
- New optional external tools are documented: WABT via `REA_WABT_BIN_DIRECTORY`,
  headless JADX MCP JAR 0.8.0 (was 0.7.1), YARA via `REA_YARA_COMMAND` or PATH,
  Ghidra seed file via `REA_GHIDRA_SEED_FILE`; SQLite inspection needs Node
  >=24.15 (`DatabaseSync.limits` is absent on Node 22).
- Node support range is unchanged (`^22.23.4 || ^24.22.1 || >=26.12.1`) and the
  launcher, the two platform rows and the stdio bridge need no change.

## 0.2.2

- Fix cold-start composition dropping every row of the bundle (detail page then
  showed all components disabled and no tool or skill was registered): the
  `disabled: !!js process.platform …` predicates could throw in the cold-start
  evaluation context. Both predicates are now guarded IIFEs that fall back to
  safe defaults (same pattern as this profile's own codegraph guard).

## 0.2.1

- Publish as `@chrischjh/dsh-rea` (`dsh-rea` is taken on npm): the bundle row and both platform bootstraps resolve the scoped install path (`node_modules/@chrischjh/dsh-rea` and legacy `node_modules/dsh-rea`).

## 0.2.0

- **Cross-machine MCP rows.** The loader does not interpolate `!!js` expressions
  in this row's `config`, so a computed `command` never reached the spawn. The
  patch now carries two literal-command rows — `dsh-rea-mcp` (macOS/Linux,
  `/bin/sh -c` bootstrap) and `dsh-rea-mcp-windows` (`node -e` bootstrap) — each
  disabled on the other platform. Both bootstraps locate the bundle launcher
  under `~/.dsh/profiles` with no machine-specific paths, safe for the plugin
  market.
- `rea_status` is now a full self-check: it runs REA's own `rea mcp doctor`
  (adapter startup, protocol, tool/prompt inventory, one real request) next to
  `rea doctor`, reports skill-lock drift, and only reads healthy when every
  fact is good.
- New read-only `rea_update_check` tool: fetches the `latest` manifest from the
  npm registry and judges it against the bundle's contract — `engines.node`
  satisfiability across every Node release found on the machine, the vendored
  skill's pin, and installed-vs-latest — with `compatible`, `incompatible`
  (real blockers only) or `unknown` (registry unreachable, unevaluatable range)
  verdicts and exact update/refresh commands.
- Detail-page panel now has both buttons (self-check and update check) with
  zh/en strings; routes `/rea/status` and `/rea/update-check` share one
  guard/deadline implementation.
- New `lib/range.js` npm-range evaluator (OR clauses, caret, tilde, partial
  versions) with unknown-syntax fallthrough instead of invented verdicts.

## 0.1.0

Initial release.

- Bridge REA's stdio MCP server as `mcp__rea__*` through
  `@deepseek-ai/dsh-mcp-client`, started by `bin/launcher.mjs`, which
  re-executes REA under a Node.js release REA accepts even when the Node on
  `PATH` is older (22.23.4+, 24.22.1+, 26.12.1+), and prints the exact stop
  reason to stderr otherwise.
- Vendor REA's `reverse-engineer-anything` skill byte-for-byte from
  `rea-agents@6.10.1`, pinned by `skills.lock.json`, with DeepSeek Harness
  guidance appended at registration.
- Add one workflow prompt section for shipped-artifact work.
- Add the read-only `rea_status` tool and a same-origin `/rea/status` route
  behind the Plugins detail-page panel (zh/en): skill and tool registration,
  selected runtime, `rea doctor` catalog and provider readiness, duplicate
  `rea` registrations from `rea setup --client dsh`.
- Tests: 24 `node --test` cases for version policy, discovery, skill
  vendoring, registration scan, status and output-schema coverage.
