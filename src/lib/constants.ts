// Subscription constants - can be used on both client and server
export const FREE_ATTEMPT_LIMIT = 5
export const SUBSCRIPTION_PRICE = 199

// The case count shown in copy (homepage, About, metadata, blog CTA). One value,
// rounded DOWN from the live count (279 on 2027-01-02), so every page agrees
// and none overstates. Raise it when the library passes the next multiple of 10.
export const CASE_COUNT_LABEL = "270+"

// What a signed-in free user gets in the Interviewer Hub per case. Premium has
// no limit. Shown on /pricing, so it must match what the answer form allows.
export const FREE_INTERVIEWER_QUESTIONS_PER_CASE = 10
export const FREE_HINTS_PER_CASE = 3

// Homepage live demo: how many AI evaluations a signed-out visitor gets per day,
// counted per network address rather than per account. Enough to prove the
// product works, small enough that scripting it is pointless.
export const GUEST_DEMO_DAILY_LIMIT = 3

// Input bounds. Prisma String maps to Postgres `text`, so the database imposes no
// ceiling: unbounded free text is a DoS vector and, for anything reaching an AI
// prompt, a direct cost-abuse vector. Enforce these server-side, never in the UI only.
// Gemini models to try in order, first success wins. gemini-1.5-flash and
// gemini-1.5-flash-latest were RETIRED by Google and now 404 — they sat here as
// "fallbacks" that could never fire. Verify any addition against
// GET https://generativelanguage.googleapis.com/v1beta/models before adding it.
// If every entry fails, the AI engine falls through to Groq.
export const GEMINI_MODEL_CHAIN = [
    "gemini-2.5-flash",        // primary
    "gemini-flash-lite-latest", // verified live on this key
    "gemini-3-flash-preview",   // verified live on this key
]

// Groq models to try in order. NOTE: llama-3.3-70b-versatile was hardcoded here
// previously and is NOT available on our account, so the "Groq fallback" could
// never have worked even once a key was set. Verify with
// GET https://api.groq.com/openai/v1/models before changing this.
// Ordered fast-but-good first: Groq exists to keep the homepage demo snappy,
// and the larger model is the quality backstop behind it.
export const GROQ_MODEL_CHAIN = [
    "openai/gpt-oss-20b",   // ~2.6s, valid JSON
    "openai/gpt-oss-120b",  // ~4.6s, strongest
    "qwen/qwen3.8-27b",     // ~1.8s, last resort
]

// Interviewer Hub: open to signed-out visitors, so the bounds do the work auth
// used to. A clarifying question is one short sentence; the transcript cap matters
// just as much, since history is client-supplied and drives the real prompt cost.
export const MAX_CLARIFYING_QUESTION_CHARS = 100
export const MAX_CLARIFYING_HISTORY_TURNS = 12
export const GUEST_INTERVIEWER_DAILY_LIMIT = 5

export const MAX_ANSWER_CHARS = 20000
// Practice answers. Of real users' graded answers, 8 of the 9 under 40 words
// scored 0 or 1, and no answer under 80 words scored 3 or more. So the form
// warns below SHORT_ANSWER_WORDS, and the server refuses anything below
// MIN_ANSWER_WORDS before it costs an AI call or a free case.
export const MIN_ANSWER_WORDS = 40
export const SHORT_ANSWER_WORDS = 80
// Resubmitting a case you have already answered does not use one of the
// FREE_ATTEMPT_LIMIT free cases, up to this many times per case. It still costs
// an AI evaluation, which is why it is capped for free users.
export const FREE_REVISIONS_PER_CASE = 2
// The interviewer's follow-up challenge and the candidate's reply. The question
// comes back from the browser when the answer is scored, so it is capped too.
export const MAX_FOLLOWUP_QUESTION_CHARS = 500
export const MAX_FOLLOWUP_REPLY_CHARS = 2000
export const MAX_MESSAGE_CHARS = 2000
export const MAX_NAME_CHARS = 120
export const MAX_EMAIL_CHARS = 254
export const MAX_URL_CHARS = 500
export const MAX_PHONE_CHARS = 20
// Case text is sent by the browser to the AI actions, so it is capped there.
// The longest real case is ~100 chars of title and ~270 of description.
export const MAX_QUESTION_TITLE_CHARS = 300
export const MAX_QUESTION_DESCRIPTION_CHARS = 2000

// Authoritative price list. The server resolves every charge and every bundled
// perk from this map; amounts sent by the client are never trusted.
// aiBonusMonths = months of Prodsnap AI access granted on successful payment.
export const MENTORSHIP_SERVICES = {
    "PM Career Accelerator": { priceINR: 1299, duration: "3 × 45 min", sessions: 3, aiBonusMonths: 1 },
    "Profile & Resume Booster": { priceINR: 899, duration: "2 × 45 min", sessions: 2, aiBonusMonths: 1 },
    "1:1 PM Career Session": { priceINR: 499, duration: "45 min", sessions: 1, aiBonusMonths: 1 },
} as const

export type MentorshipServiceTitle = keyof typeof MENTORSHIP_SERVICES

// Old package names that must keep working. The name is the package's ID: it
// is stored on every booking and sent at checkout, so a renamed package keeps
// its old name here. Otherwise a booking saved under the old name, or a
// checkout started on a page loaded before the deploy, would lose its price
// and its free AI month.
const LEGACY_SERVICE_TITLES: Record<string, MentorshipServiceTitle> = {
    "Resume Review": "1:1 PM Career Session", // renamed 2026-10-11
}

// The single session lets the buyer choose what it covers. Same price either
// way. The choice is saved on the booking as "<package> · <focus>", built by
// the server from these keys, so it shows in admin, emails and Cashfree.
export const SESSION_FOCUS_PACKAGE: MentorshipServiceTitle = "1:1 PM Career Session"

export const SESSION_FOCUS_OPTIONS = {
    "Resume Review": "Line-by-line fixes for PM shortlists",
    "PM Career Guidance": "Get answers to your PM career questions",
    "Career Roadmap": "Next steps mapped to your profile",
} as const

export type SessionFocus = keyof typeof SESSION_FOCUS_OPTIONS

export function isSessionFocus(value: unknown): value is SessionFocus {
    return typeof value === "string" && Object.hasOwn(SESSION_FOCUS_OPTIONS, value)
}

const FOCUS_SEPARATOR = " · "

/** What a booking stores as its serviceType: the package, plus the focus if one was chosen. */
export function bookingServiceLabel(title: MentorshipServiceTitle, focus: SessionFocus | null): string {
    return focus ? `${title}${FOCUS_SEPARATOR}${focus}` : title
}

// serviceType arrives from the request body. A plain index would also match
// names inherited from Object.prototype ("toString", "constructor"), returning
// a function whose priceINR is undefined, which slipped past the null check in
// the order route. Only the catalog's own keys count.
/** The current package name for a current or legacy name, or null if unknown. */
export function resolveMentorshipTitle(serviceType: string): MentorshipServiceTitle | null {
    if (Object.hasOwn(MENTORSHIP_SERVICES, serviceType)) return serviceType as MentorshipServiceTitle
    if (Object.hasOwn(LEGACY_SERVICE_TITLES, serviceType)) return LEGACY_SERVICE_TITLES[serviceType]
    // A stored booking label: "<package> · <focus>". Only the focus package
    // takes a focus, and only one of the listed options.
    const at = serviceType.lastIndexOf(FOCUS_SEPARATOR)
    if (at > 0) {
        const base = serviceType.slice(0, at)
        const focus = serviceType.slice(at + FOCUS_SEPARATOR.length)
        if (base === SESSION_FOCUS_PACKAGE && isSessionFocus(focus)) return SESSION_FOCUS_PACKAGE
    }
    return null
}

function lookupService(serviceType: string) {
    const title = resolveMentorshipTitle(serviceType)
    return title ? MENTORSHIP_SERVICES[title] : null
}

export function getMentorshipPrice(serviceType: string): number | null {
    return lookupService(serviceType)?.priceINR ?? null
}

export function getMentorshipAiBonusMonths(serviceType: string): number {
    return lookupService(serviceType)?.aiBonusMonths ?? 0
}

export function formatPriceINR(amount: number): string {
    return `₹${amount.toLocaleString('en-IN')}`
}
