import { getApiKeys } from "./engine"
import { FOLLOW_UP_CHALLENGE_PROMPT } from "./prompts"
import { GEMINI_MODEL_CHAIN, GROQ_MODEL_CHAIN, MAX_FOLLOWUP_QUESTION_CHARS } from "@/lib/constants"

// Writes the interviewer's one follow-up challenge to a practice answer.
//
// Unguarded: getFollowUpChallenge in src/app/actions.ts signs the user in,
// checks their allowance and rate-limits before calling this, and falls back to
// the rubric's fixed challenge when this returns null.

// A challenge only needs the gist of the answer; this keeps the prompt cheap.
const MAX_ANSWER_IN_PROMPT = 12_000

export async function generateFollowUpChallenge(input: {
    title: string
    description: string
    category: string
    answer: string
}): Promise<string | null> {
    const { gemini, groq } = getApiKeys()
    if (!gemini.length && !groq.length) return null
    const prompt = FOLLOW_UP_CHALLENGE_PROMPT({ ...input, answer: input.answer.slice(0, MAX_ANSWER_IN_PROMPT) })

    for (const key of gemini) {
        for (const modelId of GEMINI_MODEL_CHAIN) {
            try {
                const { GoogleGenerativeAI } = await import("@google/generative-ai")
                const model = new GoogleGenerativeAI(key).getGenerativeModel({ model: modelId })
                const result = await model.generateContent(prompt)
                const challenge = cleanChallenge(result.response.text())
                if (challenge) return challenge
            } catch (e) {
                console.warn(`[followUp] ${modelId} failed: ${(e as Error)?.message}`)
            }
        }
    }

    for (const key of groq) {
        for (const model of GROQ_MODEL_CHAIN) {
            try {
                const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
                    body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }], temperature: 0.4 }),
                })
                if (!res.ok) continue
                const data = await res.json()
                const challenge = cleanChallenge(String(data?.choices?.[0]?.message?.content ?? ""))
                if (challenge) return challenge
            } catch (e) {
                console.warn(`[followUp] Groq ${model} failed: ${(e as Error)?.message}`)
            }
        }
    }
    return null
}

/**
 * Strips what models add despite the prompt (reasoning blocks, labels, quotes,
 * markdown) and rejects anything that is not a usable question, so the caller
 * can fall back to a fixed challenge.
 */
export function cleanChallenge(raw: string): string | null {
    let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, " ")
    text = text.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim()
    text = text.replace(/^(interviewer|follow[- ]?up(\s+challenge)?|question)\s*:\s*/i, "")
    text = text.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim()
    if (text.length < 15 || !text.includes("?")) return null
    if (text.length > MAX_FOLLOWUP_QUESTION_CHARS) {
        // Keep whole sentences; a question cut mid-word reads as a bug.
        const cut = text.slice(0, MAX_FOLLOWUP_QUESTION_CHARS)
        const end = cut.lastIndexOf("?")
        if (end < 15) return null
        text = cut.slice(0, end + 1)
    }
    return text
}
