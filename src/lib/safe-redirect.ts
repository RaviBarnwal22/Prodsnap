/**
 * Returns `value` only if it is a same-site path, otherwise `/`.
 *
 * Checking `startsWith('/') && !startsWith('//')` is not enough: browsers
 * treat `\` as `/`, so `/\evil.com` navigates to evil.com. Resolving against a
 * fixed origin and comparing origins catches that and every other trick
 * (tabs/newlines, encoded slashes, `javascript:`).
 */
export function safeRedirectPath(value: unknown): string {
    if (typeof value !== 'string' || !value.startsWith('/') || value.length > 2000) return '/'
    if (/[\\\u0000-\u001f]/.test(value)) return '/'
    const base = 'https://prodsnap.invalid'
    try {
        const url = new URL(value, base)
        if (url.origin !== base) return '/'
        return url.pathname + url.search + url.hash
    } catch {
        return '/'
    }
}
