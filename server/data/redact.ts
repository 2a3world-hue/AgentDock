/** Scrub common credentials at persistence boundaries. Never interpolate request bodies into logs. */
export function redact(input: string): string {
  return input
    .replace(
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/gi,
      '[REDACTED PRIVATE KEY]',
    )
    .replace(/(\b(?:Bearer|Basic)\s+)[^\s"',;]+/gi, '$1[REDACTED]')
    .replace(
      /(["']?(?:api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|token|password|secret|authorization)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,&;}\]]+)/gi,
      '$1[REDACTED]',
    )
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,}|AKIA[A-Z0-9]{16})\b/g,
      '[REDACTED]',
    )
}
