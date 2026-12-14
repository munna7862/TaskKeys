// TK-06: line-based checks that keep public CI read-only and content-free.
// Deliberately simple and strict: anything it cannot read as safe is flagged.

const PINNED = /^[0-9a-f]{40}$/

export function workflowViolations(text: string): string[] {
  const found = new Set<string>()
  const lines = text.split(/\r?\n/)
  let sawPermissions = false
  for (const raw of lines) {
    const line = raw.replace(/\s+#.*$/, '')
    if (/^\s*permissions\s*:/.test(line)) {
      sawPermissions = true
      if (/permissions\s*:\s*(write-all|read-all)\b/.test(line)) found.add('broad_permissions')
    }
    if (/^\s*[a-z-]+\s*:\s*write\b/.test(line)) found.add('write_permission')
    if (/\bsecrets\s*\./.test(line) || /\bsecrets\s*\[/.test(line)) found.add('uses_secrets')
    if (/\bpull_request_target\b/.test(line)) found.add('pull_request_target')
    if (/\bworkflow_run\b/.test(line)) found.add('workflow_run')
    if (/upload-artifact|upload-pages-artifact|deploy-pages/.test(line)) found.add('publishes_files')
    if (/\bnpm\s+publish\b/.test(line)) found.add('publishes_package')
    const uses = line.match(/^\s*(?:-\s*)?uses\s*:\s*['"]?([^'"\s]+)/)
    if (uses) {
      const ref = uses[1]
      if (!ref.startsWith('./')) {
        const at = ref.lastIndexOf('@')
        if (at < 0 || !PINNED.test(ref.slice(at + 1))) found.add('unpinned_action')
      }
    }
  }
  if (!sawPermissions) found.add('missing_permissions')
  if (!/^permissions:\s*\n\s+contents:\s*read\s*$/m.test(text.replace(/\s+#.*$/gm, ''))) found.add('top_level_not_read_only')
  if (/actions\/checkout@/.test(text) && !/persist-credentials:\s*false/.test(text)) found.add('persisted_credentials')
  return [...found].sort()
}

export function playwrightConfigViolations(text: string): string[] {
  const found: string[] = []
  for (const key of ['trace', 'screenshot', 'video']) {
    const m = text.match(new RegExp(`\\b${key}\\s*:\\s*'([^']*)'`))
    if (!m || m[1] !== 'off') found.push(`${key}_not_off`)
  }
  if (/\['html'|reporter:\s*'html'|"html"/.test(text)) found.push('html_report')
  if (/\bretries\s*:\s*[1-9]/.test(text)) found.push('retries_hide_flakes')
  return found
}
