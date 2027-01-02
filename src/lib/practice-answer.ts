// Helpers for the guided practice answer, shared by the answer form and the
// server actions that score it. Pure functions: safe in client and server code.
//
// A guided answer is stored and graded as ONE string, a bold numbered heading
// per step followed by what the candidate wrote:
//
//   **1. Goal & scope**
//   The goal is to…
//
//   **2. Users**
//   …
//
// so the grader, the history panel and older submissions all keep working on
// plain text, and the form can split a previous answer back into its boxes.

const HEADING = /^\s*\*\*(\d+)\.\s[^\n]*?\*\*\s*$/

/** Plain labels for a 0–5 score. */
export const SCORE_LABELS = ["Missing", "Barely there", "Started", "Developing", "Interview-ready", "Exceptional"] as const

export function scoreLabel(score: number): string {
    const s = Number.isFinite(score) ? Math.max(0, Math.min(5, Math.round(score))) : 0
    return SCORE_LABELS[s]
}

/**
 * Words the candidate actually wrote: step headings are not counted, and
 * neither is stray punctuation such as a lone "-". The server uses this for the
 * minimum length, so six empty headings cannot pass for an answer.
 */
export function countAnswerWords(text: string): number {
    const body = String(text ?? "")
        .split("\n")
        .filter((line) => !HEADING.test(line))
        .join("\n")
    return body.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0
}

/** Joins the guided boxes into one answer, leaving out steps with nothing written. */
export function joinSteps(labels: string[], values: string[]): string {
    return labels
        .map((label, i) => ({ n: i + 1, label, text: (values[i] ?? "").trim() }))
        .filter((s) => s.text)
        .map((s) => `**${s.n}. ${s.label}**\n${s.text}`)
        .join("\n\n")
}

/**
 * Splits an answer written with joinSteps back into `stepCount` boxes. Returns
 * null when the text was not written that way, or when some of it could not be
 * placed in a box, so the caller can show it whole instead of losing any.
 */
export function splitSteps(text: string, stepCount: number): string[] | null {
    const values: string[][] = Array.from({ length: stepCount }, () => [])
    let current = -1
    let sawHeading = false
    for (const line of String(text ?? "").split("\n")) {
        const heading = line.match(HEADING)
        if (heading) {
            const n = Number(heading[1])
            if (n < 1 || n > stepCount) return null
            current = n - 1
            sawHeading = true
            continue
        }
        if (current < 0) {
            if (line.trim()) return null
            continue
        }
        values[current].push(line)
    }
    return sawHeading ? values.map((lines) => lines.join("\n").trim()) : null
}

/**
 * The weakest dimension, for "your biggest gap". A dimension the grader left
 * out counts as 0; ties go to the earlier step, since the steps build on each
 * other and fixing the first gap often lifts the ones after it.
 */
export function biggestGap(scores: Record<string, number>, keys: readonly string[]): { key: string; score: number } | null {
    let gap: { key: string; score: number } | null = null
    for (const key of keys) {
        const raw = Number(scores?.[key])
        const score = Number.isFinite(raw) ? raw : 0
        if (!gap || score < gap.score) gap = { key, score }
    }
    return gap
}

export type FormState = { mode: 'guided' | 'free'; stepValues: string[]; freeText: string; reference: string }

/**
 * Form state for an answer.
 * - Written in the six steps: back into the six boxes.
 * - Written in the single box by choice (a draft saved with mode 'free'): back there.
 * - Anything else, in practice an answer from before the guided steps existed:
 *   the six empty boxes, with the old answer kept beside them as a reference,
 *   so a reattempt uses the current format and nothing is lost.
 */
export function formFromText(text: string, stepCount: number, savedMode?: 'guided' | 'free'): FormState {
    const empty = Array.from({ length: stepCount }, () => '')
    const split = splitSteps(text, stepCount)
    if (split) return { mode: 'guided', stepValues: split, freeText: '', reference: '' }
    if (!text.trim()) return { mode: 'guided', stepValues: empty, freeText: '', reference: '' }
    if (savedMode === 'free') return { mode: 'free', stepValues: empty, freeText: text, reference: '' }
    return { mode: 'guided', stepValues: empty, freeText: '', reference: text.trim() }
}
