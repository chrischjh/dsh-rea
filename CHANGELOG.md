# Changelog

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
