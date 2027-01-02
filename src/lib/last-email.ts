// The last address that signed in on this device, so the sign-in form is
// pre-filled next time. Saved only after a successful sign-in or a verified
// sign-up, in the user's own browser; nothing is sent anywhere. Client-only.
const LAST_EMAIL_KEY = 'prodsnap_last_email'

export function readLastEmail(): string {
    try {
        return typeof window === 'undefined' ? '' : localStorage.getItem(LAST_EMAIL_KEY) || ''
    } catch {
        return ''
    }
}

export function rememberEmail(email: string) {
    const value = email.trim()
    if (!value) return
    try { localStorage.setItem(LAST_EMAIL_KEY, value) } catch { /* storage blocked */ }
}
