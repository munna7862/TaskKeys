// A reporter for a synthetic journey, not a browser driver or accessibility audit.
// Inputs are ordered checkpoints from a test. No actual values are ever returned.
export function classify(expected, observed, {confirmed = false, reproduced = false, timeout = false} = {}) {
  if (!Array.isArray(expected) || !expected.length || !Array.isArray(observed) ||
      !expected.every(x => typeof x === 'string' && x.length > 0) || timeout !== false)
    return {status:'inconclusive'}
  const mismatch = expected.findIndex((id, index) => id !== observed[index])
  if (mismatch !== -1) {
    if (observed[mismatch] === undefined) return {status:'inconclusive', step:mismatch + 1}
    return {status:reproduced === true ? 'blocker' : 'review', step:mismatch + 1}
  }
  if (observed.length !== expected.length) return {status:'review', step:expected.length + 1}
  if (confirmed !== true) return {status:reproduced === true ? 'blocker' : 'review', step:expected.length + 1}
  return {status:'completed'}
}
