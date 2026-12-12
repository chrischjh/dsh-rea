// dsh-rea · browser half.
//
// Adds one section to this bundle's Plugins detail page with two read-only
// buttons. Both POST to the Host's same-origin routes:
//   /rea/status       → readiness (skill + lock drift, mcp__rea__* tools, the
//                       launcher's runtime plan, rea doctor providers, the
//                       REA mcp doctor adapter check, duplicate registrations)
//   /rea/update-check → latest published REA vs this bundle's contract
// Neither mutates the profile.

window.__ModuleLoader__.load({
  // The client module id MUST equal the boot graph row id (the package name);
  // a short name leaves the bundle loaded but unclaimed.
  id: '@chrischjh/dsh-rea',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives')

    const { Button, Toast, IconCheckOutlineRegular, IconRefreshOutlineRegular, IconWarningOutlineRegular } = primitives
    const PACKAGE = 'dsh-rea'
    const NS = 'dsh-rea'

    const DICT = {
      zh: {
        'section.title': 'REA 自检与更新',
        'section.desc': '自检：reverse-engineer-anything skill、mcp__rea__* 工具、启动器运行时、rea doctor provider、REA 自带 mcp doctor 适配器检查与重复注册。更新：查询 npm 最新版并自动判断与本插件当前契约是否兼容。两个按钮都只读，不会修改配置或安装任何东西。',
        'button.status': '运行自检',
        'button.statusAgain': '再查一次',
        'button.update': '检查更新',
        'button.updateAgain': '再查一次',
        'button.running': '检查中…',
        'status.healthy': '就绪',
        'status.degraded': '未就绪',
        'line.skill': 'Skill：{state}',
        'line.skillOn': 'reverse-engineer-anything 已注册',
        'line.skillOff': 'reverse-engineer-anything 未注册',
        'line.skillDrift': '（内置文件与 skills.lock.json 不一致）',
        'line.tools': 'MCP 工具：{n} 个（mcp__rea__*）',
        'line.rea': 'REA：{version}（{source}）',
        'line.reaNone': 'REA：未找到可运行的安装',
        'line.node': 'Node.js：{version} ({path})',
        'line.nodeNone': 'Node.js：没有 REA 支持的版本',
        'line.adapterOk': 'MCP 适配器：健康（{name} {version}，协议 {protocol}，工具 {observed}/{expected}，请求流 {flow}）',
        'line.adapterFail': 'MCP 适配器：未通过（{error}）',
        'flow.ok': '正常',
        'flow.failed': '失败',
        'line.providers': 'Provider：{list}',
        'line.providersNone': '未配置深度分析 provider（静态 JavaScript / .NET / 制品分析仍可用）',
        'line.conflict': '重复注册：{ids}（{path}）',
        'update.latest': 'npm 最新版：{version}（要求 Node {range}）',
        'update.latestNoRange': 'npm 最新版：{version}',
        'update.registryFail': 'npm registry：不可达（{error}）',
        'update.installed': '本地安装：{version}（{source}）',
        'update.installedNone': '本地安装：未找到',
        'update.uptodate': '— 已是最新',
        'update.skill': '内置 skill 对应：REA {version}（{state}）',
        'update.skillCurrent': '一致',
        'update.skillStale': '过期，更新后请重新 sync',
        'update.satisfied': '满足要求的 Node：{list}',
        'update.satisfiedNone': '本机没有满足该要求的 Node',
        'verdict.compatible': '兼容',
        'verdict.incompatible': '不兼容',
        'verdict.unknown': '无法判定（信息不足）',
        'hints.title': '下一步',
        'blockers.title': '阻断项',
        'notes.title': '说明',
        'checkedAt': '检查于 {time}',
        'toast.fail': 'REA 检查失败：{message}',
      },
      en: {
        'section.title': 'REA self-check & updates',
        'section.desc': 'Self-check: the reverse-engineer-anything skill, the mcp__rea__* tools, the launcher runtime, provider readiness from rea doctor, REA\'s own mcp doctor adapter check, and duplicate registrations. Updates: the latest npm release, judged automatically against this bundle\'s current contract. Both buttons are read-only: no configuration change, no install.',
        'button.status': 'Run self-check',
        'button.statusAgain': 'Check again',
        'button.update': 'Check updates',
        'button.updateAgain': 'Check again',
        'button.running': 'Checking…',
        'status.healthy': 'Ready',
        'status.degraded': 'Not ready',
        'line.skill': 'Skill: {state}',
        'line.skillOn': 'reverse-engineer-anything registered',
        'line.skillOff': 'reverse-engineer-anything MISSING',
        'line.skillDrift': ' (vendored files differ from skills.lock.json)',
        'line.tools': 'MCP tools: {n} (mcp__rea__*)',
        'line.rea': 'REA: {version} ({source})',
        'line.reaNone': 'REA: no runnable install found',
        'line.node': 'Node.js: {version} ({path})',
        'line.nodeNone': 'Node.js: no release REA accepts',
        'line.adapterOk': 'MCP adapter: healthy ({name} {version}, protocol {protocol}, tools {observed}/{expected}, request flow {flow})',
        'line.adapterFail': 'MCP adapter: failed ({error})',
        'flow.ok': 'ok',
        'flow.failed': 'failed',
        'line.providers': 'Providers: {list}',
        'line.providersNone': 'No deep-analysis provider configured (static JavaScript / .NET / artifact analysis still work)',
        'line.conflict': 'Duplicate registration: {ids} ({path})',
        'update.latest': 'Latest on npm: {version} (needs Node {range})',
        'update.latestNoRange': 'Latest on npm: {version}',
        'update.registryFail': 'npm registry: unreachable ({error})',
        'update.installed': 'Local install: {version} ({source})',
        'update.installedNone': 'Local install: none found',
        'update.uptodate': ' — up to date',
        'update.skill': 'Bundled skill pinned to: REA {version} ({state})',
        'update.skillCurrent': 'current',
        'update.skillStale': 'STALE, re-vendor after updating',
        'update.satisfied': 'Node satisfying the requirement: {list}',
        'update.satisfiedNone': 'No Node release here satisfies the requirement',
        'verdict.compatible': 'Compatible',
        'verdict.incompatible': 'Incompatible',
        'verdict.unknown': 'Unknown (not enough facts)',
        'hints.title': 'Next',
        'blockers.title': 'Blockers',
        'notes.title': 'Notes',
        'checkedAt': 'Checked at {time}',
        'toast.fail': 'REA check failed: {message}',
      },
    }

    const S = {
      section: {
        border: '1px solid var(--dsw-alias-border-l1)',
        borderRadius: 'var(--dsw-radius-md, 8px)',
        background: 'var(--dsw-alias-bg-layer-1)',
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      },
      header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' },
      title: { margin: 0, fontSize: '14px', fontWeight: 600, lineHeight: '22px', color: 'var(--dsw-alias-label-primary)' },
      desc: { margin: '4px 0 0', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)', maxWidth: '560px' },
      buttons: { display: 'flex', gap: '8px' },
      statusRow: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, lineHeight: '20px' },
      lines: { display: 'flex', flexDirection: 'column', gap: '2px' },
      line: { fontSize: '12px', lineHeight: '19px', color: 'var(--dsw-alias-label-secondary)' },
      warn: { color: 'var(--dsw-alias-state-warn-primary)' },
      bad: { color: 'var(--dsw-alias-state-error-primary)' },
      verdict: { fontSize: '12px', fontWeight: 600 },
      block: { margin: 0, paddingLeft: '18px', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
      errorText: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)', margin: 0 },
      checked: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' },
    }

    function format(template, params) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (params && params[key] !== undefined ? String(params[key]) : match))
    }

    function createSection(ctx) {
      return function ReaSection(props) {
        const subject = props && props.subject
        const visible = subject !== undefined && subject.kind === 'bundle' && subject.pkg !== undefined && subject.pkg.name === PACKAGE
        const [statusRunning, setStatusRunning] = React.useState(false)
        const [status, setStatus] = React.useState(undefined)
        const [updateRunning, setUpdateRunning] = React.useState(false)
        const [update, setUpdate] = React.useState(undefined)
        const [error, setError] = React.useState(undefined)
        const [toast, setToast] = React.useState(undefined)
        const [locale, setLocale] = React.useState(() => ctx.locale.getSnapshot().active)

        React.useEffect(() => ctx.locale.subscribe(() => setLocale(ctx.locale.getSnapshot().active)), [])
        if (!visible) return null

        const t = ctx.locale.bind(NS)
        const tr = (key, params) => {
          const text = t(key, params)
          return text === undefined || text === key ? format(DICT.en[key] ?? key, params) : text
        }

        async function post(endpoint, onResult) {
          setError(undefined)
          try {
            const response = await fetch(endpoint, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: '{}',
            })
            const payload = await response.json().catch(() => undefined)
            if (!response.ok || payload === undefined || payload.ok !== true) {
              const message = payload && payload.message ? payload.message : `HTTP ${response.status}`
              setError(message)
              setToast({ text: tr('toast.fail', { message }), seq: Date.now() })
              return
            }
            onResult(payload.report)
          } catch (failure) {
            const message = failure && failure.message ? failure.message : String(failure)
            setError(message)
            setToast({ text: tr('toast.fail', { message }), seq: Date.now() })
          }
        }

        const runStatus = () => {
          setStatusRunning(true)
          post('/rea/status', setStatus).finally(() => setStatusRunning(false))
        }
        const runUpdate = () => {
          setUpdateRunning(true)
          post('/rea/update-check', setUpdate).finally(() => setUpdateRunning(false))
        }

        const adapter = status && status.adapter
        const node = status && status.node
        const compat = update && update.compatibility

        return h('section', { style: S.section, 'data-dsh-rea-status': '' },
          h('div', { style: S.header },
            h('div', null,
              h('h4', { style: S.title }, tr('section.title')),
              h('p', { style: S.desc }, tr('section.desc')),
            ),
            h('div', { style: S.buttons },
              h(Button, {
                variant: 'outline', size: 'sm', disabled: statusRunning,
                icon: h(IconRefreshOutlineRegular, { size: 13 }),
                onClick: runStatus,
              }, statusRunning ? tr('button.running') : status === undefined ? tr('button.status') : tr('button.statusAgain')),
              h(Button, {
                variant: 'outline', size: 'sm', disabled: updateRunning,
                icon: h(IconRefreshOutlineRegular, { size: 13 }),
                onClick: runUpdate,
              }, updateRunning ? tr('button.running') : update === undefined ? tr('button.update') : tr('button.updateAgain')),
            ),
          ),

          status === undefined ? null : h('div', { style: S.lines },
            h('div', { style: { ...S.statusRow, color: status.healthy ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)' } },
              h(status.healthy ? IconCheckOutlineRegular : IconWarningOutlineRegular, { size: 14 }),
              status.healthy ? tr('status.healthy') : tr('status.degraded')),
            h('div', { style: S.line }, tr('line.skill', {
              state: status.skills['reverse-engineer-anything']
                ? tr('line.skillOn') + (status.skills.drift === undefined ? '' : tr('line.skillDrift'))
                : tr('line.skillOff'),
            })),
            h('div', { style: S.line }, tr('line.tools', { n: status.mcp.registeredTools })),
            h('div', { style: S.line },
              status.rea === undefined ? tr('line.reaNone') : tr('line.rea', { version: status.rea.version, source: status.rea.source })),
            h('div', { style: S.line },
              node.selected === undefined ? tr('line.nodeNone') : tr('line.node', { version: node.selected.version, path: node.selected.path })),
            adapter === undefined ? null : adapter.ok === true
              ? h('div', { style: S.line }, tr('line.adapterOk', {
                name: adapter.server?.name ?? '?', version: adapter.server?.version ?? '?', protocol: adapter.server?.protocolVersion ?? '?',
                observed: adapter.inventory?.tools?.observed ?? '?', expected: adapter.inventory?.tools?.expected ?? '?',
                flow: adapter.requestFlow ? tr('flow.ok') : tr('flow.failed'),
              }))
              : h('div', { style: { ...S.line, ...S.bad } }, tr('line.adapterFail', { error: adapter.error ?? '?' })),
            h('div', { style: S.line },
              status.providers.ready.length === 0 ? tr('line.providersNone') : tr('line.providers', { list: status.providers.ready.join(', ') })),
            (status.conflicts || []).map((conflict) =>
              h('div', { key: conflict.path, style: { ...S.line, ...S.warn } },
                tr('line.conflict', { ids: conflict.ids.join(', '), path: conflict.path }))),
            status.hints.length === 0 ? null : h('div', null,
              h('div', { style: S.line }, tr('hints.title')),
              h('ul', { style: S.block }, status.hints.map((hint) => h('li', { key: hint }, hint))),
            ),
            h('div', { style: S.checked }, tr('checkedAt', { time: new Date(status.checkedAt).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-US') })),
          ),

          update === undefined ? null : h('div', { style: { ...S.lines, marginTop: '4px' } },
            h('div', { style: { ...S.statusRow, ...S.verdict, color: compat.verdict === 'compatible' ? 'var(--dsw-alias-state-success-primary)' : compat.verdict === 'incompatible' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-warn-primary)' } },
              h(compat.verdict === 'compatible' ? IconCheckOutlineRegular : IconWarningOutlineRegular, { size: 14 }),
              tr(`verdict.${compat.verdict}`)),
            update.registry.ok === true
              ? h('div', { style: S.line }, update.registry.enginesNode === undefined
                ? tr('update.latestNoRange', { version: update.registry.latestVersion })
                : tr('update.latest', { version: update.registry.latestVersion, range: update.registry.enginesNode }))
              : h('div', { style: { ...S.line, ...S.warn } }, tr('update.registryFail', { error: update.registry.error ?? '?' })),
            h('div', { style: S.line }, update.installed === undefined
              ? tr('update.installedNone')
              : tr('update.installed', { version: update.installed.version, source: update.installed.source }) + (update.upToDate ? tr('update.uptodate') : '')),
            h('div', { style: S.line }, tr('update.skill', {
              version: update.skill.pinnedVersion ?? '?',
              state: update.skill.current ? tr('update.skillCurrent') : tr('update.skillStale'),
            })),
            update.runtime === undefined ? null : h('div', { style: S.line },
              update.runtime.satisfying.length === 0
                ? tr('update.satisfiedNone')
                : tr('update.satisfied', { list: update.runtime.satisfying.join(', ') })),
            compat.blockers.length === 0 ? null : h('div', null,
              h('div', { style: { ...S.line, ...S.bad } }, tr('blockers.title')),
              h('ul', { style: S.block }, compat.blockers.map((blocker) => h('li', { key: blocker }, blocker)))),
            compat.advisories.length === 0 ? null : h('div', null,
              h('div', { style: S.line }, tr('notes.title')),
              h('ul', { style: S.block }, compat.advisories.map((advisory) => h('li', { key: advisory }, advisory)))),
            update.hints.length === 0 ? null : h('div', null,
              h('div', { style: S.line }, tr('hints.title')),
              h('ul', { style: S.block }, update.hints.map((hint) => h('li', { key: hint }, hint)))),
            h('div', { style: S.checked }, tr('checkedAt', { time: new Date(update.checkedAt).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-US') })),
          ),

          error === undefined ? null : h('p', { style: S.errorText }, error),

          toast === undefined ? null : h(Toast, {
            key: toast.seq,
            text: toast.text,
            icon: h(IconWarningOutlineRegular, { size: 16 }),
            holdMs: 5000,
            onDone: () => setToast(undefined),
          }),
        )
      }
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }))
      ctx.slots.inject('plugins.detail.section', () => ctx.slots.register({
        name: 'plugins.detail.section',
        id: 'dsh-rea-status',
        order: 20,
        label: () => ctx.locale.bind(NS)('section.title'),
      }, createSection(ctx)))
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
