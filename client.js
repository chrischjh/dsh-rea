// dsh-rea · browser half.
//
// Adds one section to this bundle's Plugins detail page. The button posts to the
// Host's same-origin `/rea/status` route, which collects the readiness report
// (launcher runtime, REA install, doctor providers, registered tools, duplicate
// registrations). Read-only: nothing here mutates the profile.

window.__ModuleLoader__.load({
  id: 'dsh-rea',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives')

    const { Button, Toast, IconCheckOutlineRegular, IconRefreshOutlineRegular, IconWarningOutlineRegular } = primitives
    const PACKAGE = 'dsh-rea'
    const ENDPOINT = '/rea/status'
    const NS = 'dsh-rea'

    const DICT = {
      zh: {
        'section.title': 'REA 就绪检查',
        'section.desc': '检查 reverse-engineer-anything skill、mcp__rea__* 工具、启动器选用的 Node.js 与 REA 安装，以及 rea doctor 的 provider 就绪情况；只读，不会修改配置。',
        'button.run': '运行检查',
        'button.again': '再查一次',
        'button.running': '检查中…',
        'status.healthy': '就绪',
        'status.degraded': '未就绪',
        'line.skill': 'Skill：{state}',
        'line.skillOn': 'reverse-engineer-anything 已注册',
        'line.skillOff': 'reverse-engineer-anything 未注册',
        'line.tools': 'MCP 工具：{n} 个（mcp__rea__*）',
        'line.rea': 'REA：{version}（{source}）',
        'line.reaNone': 'REA：未找到可运行的安装',
        'line.node': 'Node.js：{version} ({path})',
        'line.nodeNone': 'Node.js：没有 REA 支持的版本',
        'line.catalog': 'REA 目录：{tools} 个 MCP 工具、{commands} 条 CLI 命令',
        'line.providers': 'Provider：{list}',
        'line.providersNone': '未配置深度分析 provider（静态 JavaScript / .NET / 制品分析仍可用）',
        'line.conflict': '重复注册：{ids}（{path}）',
        'hints.title': '下一步',
        'checkedAt': '检查于 {time}',
        'toast.fail': 'REA 检查失败：{message}',
      },
      en: {
        'section.title': 'REA readiness',
        'section.desc': 'Checks the reverse-engineer-anything skill, the mcp__rea__* tools, the Node.js release and REA install the launcher picked, and provider readiness from rea doctor. Read-only: it changes no configuration.',
        'button.run': 'Run check',
        'button.again': 'Check again',
        'button.running': 'Checking…',
        'status.healthy': 'Ready',
        'status.degraded': 'Not ready',
        'line.skill': 'Skill: {state}',
        'line.skillOn': 'reverse-engineer-anything registered',
        'line.skillOff': 'reverse-engineer-anything MISSING',
        'line.tools': 'MCP tools: {n} (mcp__rea__*)',
        'line.rea': 'REA: {version} ({source})',
        'line.reaNone': 'REA: no runnable install found',
        'line.node': 'Node.js: {version} ({path})',
        'line.nodeNone': 'Node.js: no release REA accepts',
        'line.catalog': 'REA catalog: {tools} MCP tools, {commands} CLI commands',
        'line.providers': 'Providers: {list}',
        'line.providersNone': 'No deep-analysis provider configured (static JavaScript / .NET / artifact analysis still work)',
        'line.conflict': 'Duplicate registration: {ids} ({path})',
        'hints.title': 'Next',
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
      statusRow: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, lineHeight: '20px' },
      lines: { display: 'flex', flexDirection: 'column', gap: '2px' },
      line: { fontSize: '12px', lineHeight: '19px', color: 'var(--dsw-alias-label-secondary)' },
      hints: { margin: 0, paddingLeft: '18px', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
      errorText: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)', margin: 0 },
      checked: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' },
    }

    function format(template, params) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (params && params[key] !== undefined ? String(params[key]) : match))
    }

    function createSection(ctx) {
      return function ReaStatusSection(props) {
        const subject = props && props.subject
        const visible = subject !== undefined && subject.kind === 'bundle' && subject.pkg !== undefined && subject.pkg.name === PACKAGE
        const [running, setRunning] = React.useState(false)
        const [report, setReport] = React.useState(undefined)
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

        async function run() {
          setRunning(true)
          setError(undefined)
          try {
            const response = await fetch(ENDPOINT, {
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
            setReport(payload.report)
          } catch (failure) {
            const message = failure && failure.message ? failure.message : String(failure)
            setError(message)
            setToast({ text: tr('toast.fail', { message }), seq: Date.now() })
          } finally {
            setRunning(false)
          }
        }

        const doctor = report && report.doctor
        const providers = report && report.providers
        const node = report && report.node

        return h('section', { style: S.section, 'data-dsh-rea-status': '' },
          h('div', { style: S.header },
            h('div', null,
              h('h4', { style: S.title }, tr('section.title')),
              h('p', { style: S.desc }, tr('section.desc')),
            ),
            h(Button, {
              variant: 'outline',
              size: 'sm',
              disabled: running,
              icon: h(IconRefreshOutlineRegular, { size: 13 }),
              onClick: () => run(),
            }, running ? tr('button.running') : report === undefined ? tr('button.run') : tr('button.again')),
          ),

          report === undefined ? null : h('div', { style: S.lines },
            h('div', { style: { ...S.statusRow, color: report.healthy ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)' } },
              h(report.healthy ? IconCheckOutlineRegular : IconWarningOutlineRegular, { size: 14 }),
              report.healthy ? tr('status.healthy') : tr('status.degraded')),
            h('div', { style: S.line }, tr('line.skill', { state: report.skills['reverse-engineer-anything'] ? tr('line.skillOn') : tr('line.skillOff') })),
            h('div', { style: S.line }, tr('line.tools', { n: report.mcp.registeredTools })),
            h('div', { style: S.line },
              report.rea === undefined
                ? tr('line.reaNone')
                : tr('line.rea', { version: report.rea.version, source: report.rea.source })),
            h('div', { style: S.line },
              node.selected === undefined
                ? tr('line.nodeNone')
                : tr('line.node', { version: node.selected.version, path: node.selected.path })),
            doctor !== undefined && doctor.ok === true
              ? h('div', { style: S.line }, tr('line.catalog', { tools: doctor.catalog.mcpTools ?? '?', commands: doctor.catalog.cliCommands ?? '?' }))
              : null,
            h('div', { style: S.line },
              providers.ready.length === 0
                ? tr('line.providersNone')
                : tr('line.providers', { list: providers.ready.join(', ') })),
            (report.conflicts || []).map((conflict) =>
              h('div', { key: conflict.path, style: { ...S.line, color: 'var(--dsw-alias-state-warn-primary)' } },
                tr('line.conflict', { ids: conflict.ids.join(', '), path: conflict.path }))),
            report.hints.length === 0 ? null : h('div', null,
              h('div', { style: S.line }, tr('hints.title')),
              h('ul', { style: S.hints }, report.hints.map((hint) => h('li', { key: hint }, hint))),
            ),
            h('div', { style: S.checked }, tr('checkedAt', { time: new Date(report.checkedAt).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-US') })),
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
