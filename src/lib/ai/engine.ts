import { GoogleGenerativeAI } from "@google/generative-ai";
import { PRODUCT_SENSE_PROMPT } from "./prompts";
import { prisma } from "@/lib/prisma";
import { GEMINI_MODEL_CHAIN, GROQ_MODEL_CHAIN } from "@/lib/constants";
import { getRubricKeys } from "./rubrics";


/**
 * Dimension keys are rubric-dependent (see lib/ai/rubrics.ts), so these are
 * index signatures rather than the six fixed CIRCLES keys. `overall` is always
 * present; the UI renders whatever other keys come back.
 */
export interface AIEvaluationResponse {
    scores: {
        overall: number;
        [dimension: string]: number;
    };
    detailed_analysis: {
        [dimension: string]: string;
    };
    strengths: string[];
    weaknesses: string[];
    feedback: string;
    improved_example: string;
    isMock?: boolean;
}

// Helper to get all API keys from environment
export function getApiKeys(): { gemini: string[], groq: string[] } {
    const gemini: string[] = [];
    const groq: string[] = [];

    // Prioritize Gemini first
    let i = 1;
    while (process.env[`GEMINI_API_KEY_${i}`]) {
        gemini.push(process.env[`GEMINI_API_KEY_${i}`] as string);
        i++;
    }
    if (gemini.length === 0 && process.env.GEMINI_API_KEY) {
        gemini.push(process.env.GEMINI_API_KEY);
    }

    if (process.env.GROQ_API_KEY) {
        groq.push(process.env.GROQ_API_KEY);
    }

    return { gemini: gemini.filter(k => k.trim() !== ""), groq: groq.filter(k => k.trim() !== "") };
}

// Helper to log API usage
async function logApiUsage(
    provider: string,
    model: string,
    status: string,
    responseTime?: number,
    errorMessage?: string,
    tokenCount?: number
) {
    try {
        await prisma.apiUsageLog.create({
            data: {
                provider,
                model,
                status,
                responseTime,
                errorMessage: errorMessage?.substring(0, 500), // Limit error message length
                tokenCount
            }
        });
    } catch (error) {
        console.error('[API Usage Log] Failed to log:', error);
    }
}


export async function evaluateAnswer(
    questionTitle: string,
    userAnswer: string,
    elapsedTimeSeconds?: number,
    chatContext?: string,
    includeGoldStandard: boolean = true,
    preferredProvider: 'groq' | 'gemini' = 'gemini',
    category?: string,
    /**
     * The full case brief and any author-written reference answer. Optional so
     * the homepage demo, which has neither, still works — but the practice flow
     * should always pass them: without the brief the grader only sees the title.
     * `followUp` is the interviewer's challenge after the answer and the reply.
     */
    caseContext?: {
        questionDescription?: string
        solutionText?: string
        sampleAnswer?: string
        followUp?: { question: string; reply: string }
    }
): Promise<AIEvaluationResponse> {
    const { gemini: geminiKeys, groq: groqKeys } = getApiKeys();
    const rubricKeys = getRubricKeys(category);
    console.log(`[AI Engine] Gemini keys: ${geminiKeys.length}, Groq keys: ${groqKeys.length}, Preferred: ${preferredProvider}, Rubric: ${category || 'default'}`);

    if (geminiKeys.length === 0 && groqKeys.length === 0) {
        console.warn("No API keys found. Using mock response.");
        return getMockResponse();
    }

    const prompt = PRODUCT_SENSE_PROMPT({
        questionTitle,
        userAnswer,
        elapsedTimeSeconds,
        chatContext,
        includeGoldStandard,
        category,
        questionDescription: caseContext?.questionDescription,
        solutionText: caseContext?.solutionText,
        sampleAnswer: caseContext?.sampleAnswer,
        followUp: caseContext?.followUp,
    });
    let lastErrorMessage = "Unknown error";

    // Reorder providers based on preference: try preferred first, then fallback
    const providers = preferredProvider === 'groq'
        ? ['groq', 'gemini'] as const
        : ['gemini', 'groq'] as const;

    for (const providerName of providers) {
        if (providerName === 'groq') {
            // Attempt Groq (1-3s latency, used for demo)
            for (const key of groqKeys) {
                // Walk the model chain like Gemini does. A single hardcoded model
                // meant one deprecation silently disabled the whole provider.
                for (const groqModel of GROQ_MODEL_CHAIN) {
                    const startTime = Date.now();
                    console.log(`[AI Engine] Attempting Groq model: ${groqModel}`);

                    try {
                        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "Authorization": `Bearer ${key}`
                            },
                            body: JSON.stringify({
                                model: groqModel,
                                messages: [
                                    { role: "system", content: "You are an expert PM interviewer. Respond strictly in valid JSON." },
                                    { role: "user", content: prompt }
                                ],
                                temperature: 0.2
                            })
                        });

                        if (!res.ok) {
                            const errorText = await res.text();
                            throw new Error(`Groq API Error: ${res.status} - ${errorText.substring(0, 100)}`);
                        }

                        const data = await res.json();
                        const text = data.choices[0]?.message?.content;

                        if (text) {
                            const responseTime = Date.now() - startTime;
                            await logApiUsage('groq', groqModel, 'success', responseTime);
                            return enforceScoringRules(processAIResult(text), questionTitle, userAnswer, rubricKeys);
                        }
                    } catch (error: any) {
                        lastErrorMessage = error.message;
                        console.error(`[AI Engine] Groq model ${groqModel} FAILED:`, lastErrorMessage);
                    }
                }
            }
        } else {
            // Attempt Gemini (18-37s latency, used for practice)
            for (const key of geminiKeys) {
                const startTime = Date.now();
                console.log(`[AI Engine] Attempting Gemini`);

                try {
                    const modelsToTry = GEMINI_MODEL_CHAIN;
                    let text = "";
                    let geminiSuccess = false;
                    let geminiLastException: any = null;

                    for (const modelId of modelsToTry) {
                        try {
                            console.log(`[AI Engine] Trying Gemini model: ${modelId}`);
                            const genAI = new GoogleGenerativeAI(key);
                            const model = genAI.getGenerativeModel({ model: modelId });

                            const result = await model.generateContent(prompt);
                            text = result.response.text();

                            const responseTime = Date.now() - startTime;
                            const estimatedTokens = Math.ceil((prompt.length + text.length) / 4);
                            await logApiUsage('gemini', modelId, 'success', responseTime, undefined, estimatedTokens);

                            geminiSuccess = true;
                            break;
                        } catch (geminiError: any) {
                            geminiLastException = geminiError;
                            console.warn(`[AI Engine] Gemini model ${modelId} failed: ${geminiError.message}`);

                            // 503 / 429 / 500 are load, not a broken request: the same
                            // call usually succeeds moments later. Measured ~20% 503 on
                            // the primary model, which surfaced to users as "the AI
                            // evaluator is busy". One short retry before moving down the
                            // chain costs a second only on the unhappy path.
                            const msg = String(geminiError?.message || '');
                            if (/\b(429|500|503)\b|overload|unavailable|rate limit/i.test(msg)) {
                                await new Promise(r => setTimeout(r, 900));
                                try {
                                    console.log(`[AI Engine] Retrying Gemini model: ${modelId}`);
                                    const retryModel = new GoogleGenerativeAI(key).getGenerativeModel({ model: modelId });
                                    const retryResult = await retryModel.generateContent(prompt);
                                    text = retryResult.response.text();

                                    const responseTime = Date.now() - startTime;
                                    const estimatedTokens = Math.ceil((prompt.length + text.length) / 4);
                                    await logApiUsage('gemini', modelId, 'success_after_retry', responseTime, undefined, estimatedTokens);

                                    geminiSuccess = true;
                                    break;
                                } catch (retryError: any) {
                                    geminiLastException = retryError;
                                    console.warn(`[AI Engine] Retry of ${modelId} also failed: ${retryError.message}`);
                                }
                            }
                            continue;
                        }
                    }

                    if (geminiSuccess && text) {
                        return enforceScoringRules(processAIResult(text), questionTitle, userAnswer, rubricKeys);
                    }
                } catch (error: any) {
                    lastErrorMessage = error.message;
                    console.error(`[AI Engine] Gemini attempt FAILED:`, lastErrorMessage);
                }
            }
        }
    }

    console.error(`[AI Engine] ALL attempts failed. Returning mock data.`);
    return {
        ...getMockResponse(),
        feedback: `Note: Live evaluation failed. Error: ${lastErrorMessage}`,
        isMock: true
    };
}

const SCORE_KEYS = [
    'comprehend_goal', 'identify_users', 'report_needs',
    'cut_prioritization', 'list_solutions', 'evaluate_tradeoffs',
] as const

function words(s: string): string[] {
    return (s || '').toLowerCase().match(/[a-z0-9']+/g) || []
}

/**
 * Deterministic backstop for the scoring rules in PRODUCT_SENSE_PROMPT.
 *
 * The prompt asks the model to triage non-answers and vague answers, but a model
 * will not obey reliably: pasting the question back as the answer was scoring 4/5
 * with invented praise. These rules are enforced in code so the score cannot be
 * flattering when the submission does not deserve it.
 */
function enforceScoringRules(
    result: AIEvaluationResponse,
    questionTitle: string,
    userAnswer: string,
    /**
     * The dimension keys this case is actually graded on. Varies by rubric, so
     * it cannot be a module constant: clamping against the wrong key list would
     * zero every real score and average over dimensions that were never asked for.
     */
    expectedKeys: readonly string[] = SCORE_KEYS
): AIEvaluationResponse {
    const raw = { ...result.scores } as Record<string, number>
    const scores: { overall: number;[dimension: string]: number } = { overall: 0 }

    // 1. Keep only the dimensions this rubric defines, and force each into the
    //    documented 0-5 integer range. Models intermittently answer on a 0-10
    //    scale, which the UI then rendered as "8 out of 10". A missing key
    //    scores 0 rather than disappearing, so the UI always renders six.
    for (const k of expectedKeys) {
        const v = Number(raw[k])
        scores[k] = Number.isFinite(v) ? Math.max(0, Math.min(5, Math.round(v))) : 0
    }

    // 2. "overall" is the average of the dimensions, never an independent
    //    impression. This also corrects a 0-10 overall attached to 0-5 parts.
    const avg = expectedKeys.reduce((sum, k) => sum + scores[k], 0) / expectedKeys.length
    scores.overall = Math.max(0, Math.min(5, Math.round(avg)))

    const answerWords = words(userAnswer)
    const titleWords = new Set(words(questionTitle))

    // 3. Non-answer detection that does not depend on the model's judgement:
    //    too short to contain reasoning, or mostly the question echoed back.
    const shared = answerWords.filter(w => titleWords.has(w)).length
    const echoRatio = answerWords.length ? shared / answerWords.length : 0
    const isNonAnswer =
        answerWords.length < 25 ||
        (echoRatio > 0.6 && answerWords.length < 120)

    let strengths = Array.isArray(result.strengths) ? result.strengths : []

    if (isNonAnswer) {
        for (const k of expectedKeys) scores[k] = Math.min(scores[k], 1)
        scores.overall = Math.min(scores.overall, 1)
    }

    // 4. Praise has to be earned. A weak submission returns no strengths at all
    //    rather than generic compliments.
    if (scores.overall <= 2) strengths = []

    return {
        ...result,
        scores,
        strengths: strengths.slice(0, 4),
        weaknesses: Array.isArray(result.weaknesses) ? result.weaknesses : [],
    }
}

function processAIResult(text: string): AIEvaluationResponse {
    // Extract JSON and Clean it
    console.log(`[AI Engine] Raw response: ${text.substring(0, 100)}...`);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    let rawJson = jsonMatch ? jsonMatch[0] : text;

    // PRE-CLEAN
    rawJson = rawJson.replace(/":\s*"([^"]*)"/g, (match, p1) => {
        const cleanedValue = p1.replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
        return `": "${cleanedValue}"`;
    });

    const jsonData = JSON.parse(rawJson);

    // Recursive cleanup to strip bullets/dashes
    const cleanupResponse = (obj: any): any => {
        if (typeof obj === 'string') {
            return obj.replace(/^\s*[-•*]\s+/gm, '').trim();
        }
        if (Array.isArray(obj)) return obj.map(cleanupResponse);
        if (obj !== null && typeof obj === 'object') {
            const newObj: any = {};
            for (const key in obj) newObj[key] = cleanupResponse(obj[key]);
            return newObj;
        }
        return obj;
    };

    return { ...cleanupResponse(jsonData), isMock: false };
}

/**
 * Returned only when no evaluation could be produced: no API keys, or every
 * provider failed.
 *
 * This used to return a flattering canned result - overall 4/5 with strengths
 * "Excellent user identification" and "Structured solution exploration" - which
 * the UI rendered as a genuine 8/10. A submission that was never evaluated was
 * being praised. Scores are now zero and no strengths are claimed, so a failure
 * cannot be mistaken for a pass. Callers should check `isMock` and show an error
 * rather than presenting this as feedback.
 */
function getMockResponse(): AIEvaluationResponse {
    return {
        scores: {
            comprehend_goal: 0,
            identify_users: 0,
            report_needs: 0,
            cut_prioritization: 0,
            list_solutions: 0,
            evaluate_tradeoffs: 0,
            overall: 0
        },
        detailed_analysis: {
            comprehend_goal: "Not evaluated.",
            identify_users: "Not evaluated.",
            report_needs: "Not evaluated.",
            cut_prioritization: "Not evaluated.",
            list_solutions: "Not evaluated.",
            evaluate_tradeoffs: "Not evaluated."
        },
        strengths: [],
        weaknesses: [],
        feedback: "Your answer could not be evaluated because the AI service did not respond. Nothing here reflects the quality of your answer. Please try again in a moment.",
        improved_example: "",
        isMock: true
    };
}
