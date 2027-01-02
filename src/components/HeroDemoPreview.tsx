'use client'

import { useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { getRubric } from '@/lib/ai/rubrics'
import { biggestGap, scoreLabel } from '@/lib/practice-answer'
import { MICRO_CASES, overallFromSteps, selectDemoCase } from '@/lib/demo-cases'

/**
 * Hero card: the demo's cases and the six-step scorecard an answer gets, so the
 * product's output is visible before any scrolling. The scores are an
 * illustration and say so; "Try this case live" opens the real demo below with
 * the same case selected.
 */
export function HeroDemoPreview() {
    const [caseId, setCaseId] = useState(MICRO_CASES[0].id)
    const demoCase = MICRO_CASES.find((c) => c.id === caseId) ?? MICRO_CASES[0]
    const steps = getRubric(demoCase.rubric).dimensions
    const scores = demoCase.exampleScores
    const overall = overallFromSteps(scores)
    const gap = biggestGap(
        Object.fromEntries(steps.map((st, i) => [st.key, scores[i]])),
        steps.map((st) => st.key),
    )
    const gapStep = steps.find((st) => st.key === gap?.key)

    const tryLive = () => {
        selectDemoCase(demoCase.id)
        document.getElementById('playground')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    return (
        <div className="relative w-full max-w-md mx-auto">
            <div className="absolute inset-0 bg-gradient-to-r from-violet-500 to-blue-500 rounded-3xl blur-2xl opacity-20 scale-105" aria-hidden="true" />
            <div className="relative bg-white dark:bg-gray-900 rounded-3xl shadow-2xl border border-violet-100 dark:border-gray-800 p-6">
                <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-300">
                        <Sparkles size={13} aria-hidden="true" /> Live case engine
                    </span>
                    <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">Pick a case</span>
                </div>

                <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Demo cases">
                    {MICRO_CASES.map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            onClick={() => setCaseId(c.id)}
                            aria-pressed={c.id === demoCase.id}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${c.id === demoCase.id
                                ? 'bg-violet-600 text-white'
                                : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-violet-50 dark:hover:bg-gray-700'}`}
                        >
                            {c.brand}
                        </button>
                    ))}
                </div>

                <p className="text-base font-black text-gray-900 dark:text-white leading-snug mb-5">
                    &ldquo;{demoCase.title}&rdquo;
                </p>

                <div className="rounded-2xl bg-gray-50 dark:bg-gray-950/60 border border-gray-100 dark:border-gray-800 p-4">
                    <div className="flex items-center justify-between gap-3 mb-3">
                        <div>
                            <p className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">Example result</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">What a typical first answer gets</p>
                        </div>
                        <div className="text-right">
                            <span className="text-2xl font-black text-gray-900 dark:text-white">{(overall * 2).toFixed(1)}</span>
                            <span className="text-xs font-bold text-gray-500"> / 10</span>
                        </div>
                    </div>
                    <ul className="space-y-2">
                        {steps.map((step, i) => {
                            const score = scores[i]
                            return (
                                <li key={step.key}>
                                    <div className="flex items-baseline justify-between gap-2 text-xs">
                                        <span className="font-bold text-gray-800 dark:text-gray-200">{i + 1}. {step.label}</span>
                                        <span className="font-bold text-gray-500 dark:text-gray-400 whitespace-nowrap">{score}/5 · {scoreLabel(score)}</span>
                                    </div>
                                    <div className="mt-1 h-1.5 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden">
                                        <div
                                            className={`h-full rounded-full ${score >= 4 ? 'bg-emerald-500' : score >= 3 ? 'bg-violet-500' : 'bg-amber-500'}`}
                                            style={{ width: `${(score / 5) * 100}%` }}
                                        />
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                    {gapStep && (
                        <p className="mt-3 text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                            <span className="font-bold text-amber-700 dark:text-amber-300">Biggest gap: {gapStep.label}.</span> {gapStep.fix}
                        </p>
                    )}
                </div>

                <button
                    type="button"
                    onClick={tryLive}
                    className="mt-5 w-full py-3 rounded-full bg-gradient-to-r from-violet-600 to-blue-600 text-white font-black text-sm hover:shadow-lg hover:shadow-violet-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                    Try this case live <ArrowRight size={16} aria-hidden="true" />
                </button>
            </div>
        </div>
    )
}
