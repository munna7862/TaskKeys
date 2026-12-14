// TK-06: drift checks that keep public CI read-only and content-free.
// This is a strict check on known literal forms, not a YAML or TypeScript
// parser and not a security boundary: anything it can't read as safe fails.

const PINNED = /^[0-9a-f]{40}$/
const indentOf = (line: string) => line.length - line.trimStart().length
const stripComment = (line: string) => line.replace(/(^|\s)#.*$/, '')

export function workflowViolations(text: string): string[] {
  const found = new Set<string>()
  const lines = text.split(/\r?\n/).map(stripComment)
  let topLevelReadOnly = false

  // Expressions expand even inside quoted shell text that looks like a comment,
  // so scan raw lines for these before any comment stripping.
  for (const raw of text.split(/\r?\n/)) {
    if (/\bsecrets\b|\bgithub\.token\b|GITHUB_TOKEN/.test(raw)) found.add('uses_secrets')
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/\bpull_request_target\b/.test(line)) found.add('pull_request_target')
    if (/\bworkflow_run\b/.test(line)) found.add('workflow_run')
    if (/upload-artifact|upload-pages-artifact|deploy-pages|actions\/cache\b|^\s*cache\s*:/.test(line)) found.add('publishes_files')
    if (/\bnpm\s+publish\b/.test(line)) found.add('publishes_package')
    if (/:\s*write\b|write-all|read-all/.test(line)) found.add('write_or_broad_permission')

    const perm = line.match(/^(\s*)permissions\s*:\s*(.*)$/)
    if (perm) {
      const inline = perm[2].trim()
      const indent = perm[1].length
      if (inline !== '') {
        // Only an explicit empty map is accepted inline.
        if (!/^\{\s*\}$/.test(inline)) found.add('unrecognized_permissions')
        continue
      }
      const scopes: string[] = []
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim() === '') continue
        if (indentOf(lines[j]) <= indent) break
        const m = lines[j].match(/^\s+([a-z-]+)\s*:\s*(read|none)\s*$/)
        if (!m) found.add('unrecognized_permissions')
        else scopes.push(`${m[1]}:${m[2]}`)
      }
      if (scopes.length === 0) found.add('unrecognized_permissions')
      if (indent === 0 && scopes.length === 1 && scopes[0] === 'contents:read') topLevelReadOnly = true
    }

    const uses = line.match(/^(\s*)(-\s*)?uses\s*:\s*['"]?([^'"\s]+)/)
    if (uses) {
      const ref = uses[3]
      if (!ref.startsWith('./')) {
        const at = ref.lastIndexOf('@')
        if (at < 0 || !PINNED.test(ref.slice(at + 1))) found.add('unpinned_action')
      }
      if (/^actions\/checkout@/.test(ref)) {
        // Every checkout step needs its own persist-credentials: false.
        const stepIndent = uses[2] ? uses[1].length : indentOf(line) - 2
        let ok = false
        for (let j = i + 1; j < lines.length; j++) {
          if (lines[j].trim() === '') continue
          if (indentOf(lines[j]) <= stepIndent) break
          if (/^\s+persist-credentials\s*:\s*false\s*$/.test(lines[j])) ok = true
        }
        if (!ok) found.add('persisted_credentials')
      }
    }
  }
  if (!topLevelReadOnly) found.add('top_level_not_read_only')
  return [...found].sort()
}

export function playwrightConfigViolations(text: string): string[] {
  const found = new Set<string>()
  // Every occurrence of these keys, at any level (projects included), must be the literal 'off'.
  for (const key of ['trace', 'screenshot', 'video']) {
    const all = [...text.matchAll(new RegExp(`\\b${key}\\s*:\\s*([^,}\\n]*)`, 'g'))]
    if (all.length === 0) found.add(`${key}_not_off`)
    for (const m of all) if (m[1].trim() !== "'off'") found.add(`${key}_not_off`)
  }
  for (const m of text.matchAll(/\bretries\s*:\s*([^,}\n]*)/g)) if (m[1].trim() !== '0') found.add('retries_hide_flakes')
  if (/\bhtml\b/.test(text)) found.add('html_report')
  if (/\boutputFile\s*:/.test(text) && !/outputFile\s*:\s*'ci-out\/[a-z.-]+'/.test(text)) found.add('report_outside_ci_out')
  // CI must not print test names, diagnostics or annotations into public logs.
  const ci = text.match(/process\.env\.CI\s*\?\s*(\[[^\n]*\])/)
  if (!ci || /'(list|line|dot|github|junit|blob|html)'/.test(ci[1])) found.add('ci_reporter_prints_details')
  return [...found].sort()
}
