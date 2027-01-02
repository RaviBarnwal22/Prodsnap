import { CASE_COUNT_LABEL, FREE_REVISIONS_PER_CASE } from "@/lib/constants"

// "What's new on Prodsnap" in the weekly email. Add an entry when something
// ships; the digest shows only entries from the last UPDATE_WINDOW_DAYS, so old
// news drops out by itself and a quiet week simply has no section. The window
// matches the weekly send, so each entry goes out in exactly one email.
//
// Every line must be true on the live site when the email goes out: the email
// is a promise to people who will click through and check.

export type DigestUpdate = {
    /** The day it went live, YYYY-MM-DD. */
    date: string
    title: string
    body: string
    /** Root-relative link on prodsnap.in. */
    href: string
}

export const UPDATE_WINDOW_DAYS = 7
export const MAX_UPDATES_PER_EMAIL = 5

export const DIGEST_UPDATES: DigestUpdate[] = [
    {
        date: "2027-01-02",
        title: "Every case is now free to read",
        body: `All ${CASE_COUNT_LABEL} cases are open, signed in or not. Your free account still gets answers scored by the AI interviewer.`,
        href: "/practice",
    },
    {
        date: "2027-01-02",
        title: "Answer in six guided steps",
        body: "Each case now breaks your answer into the six steps an interviewer listens for, and your scorecard shows a score for every step.",
        href: "/practice",
    },
    {
        date: "2027-01-02",
        title: "50 new AI product management cases",
        body: "The AI PM track grew by 50 cases on evals, hallucination budgets, model cost and human review. AI PM roles are growing fast; this is where to practise for them.",
        href: "/practice?category=AI_PRODUCT",
    },
    {
        date: "2027-01-02",
        title: "Revise and resubmit",
        body: `Rework your answer after the feedback and watch the score climb. Free accounts get ${FREE_REVISIONS_PER_CASE} revisions on every case they have answered.`,
        href: "/practice",
    },
    {
        date: "2027-01-02",
        title: "An interviewer that stays with you",
        body: "Ask clarifying questions while you write. The interviewer now follows you down the page, so you never scroll back up to ask.",
        href: "/practice",
    },
]

/** Updates that went live in the window before `now`, newest first. */
export function recentUpdates(now: Date, updates: DigestUpdate[] = DIGEST_UPDATES): DigestUpdate[] {
    const from = now.getTime() - UPDATE_WINDOW_DAYS * 86_400_000
    return updates
        .filter((u) => {
            const t = Date.parse(`${u.date}T00:00:00Z`)
            return Number.isFinite(t) && t >= from && t <= now.getTime()
        })
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, MAX_UPDATES_PER_EMAIL)
}
