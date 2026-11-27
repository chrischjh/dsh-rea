# Changelog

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
