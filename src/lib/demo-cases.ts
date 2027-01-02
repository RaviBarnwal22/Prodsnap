// The homepage demo's three cases, shared by the live demo (InteractiveMicroCase)
// and the hero preview card (HeroDemoPreview). Plain data: safe in client code.

export interface MicroCaseItem {
    id: string
    brand: string
    category: string
    difficulty: string
    title: string
    framework: string
    /** Rubric the step boxes follow and the answer is graded on (a key of RUBRICS). */
    rubric: string
    caseUrl: string
    /**
     * Step scores (0 to 5, in rubric order) for the hero card's "Example result".
     * Illustrative, and labelled so on the page: they show what the scorecard
     * looks like, not anyone's real answer.
     */
    exampleScores: [number, number, number, number, number, number]
}

export const MICRO_CASES: MicroCaseItem[] = [
    {
        id: 'netflix-discovery',
        brand: 'Netflix',
        category: 'Product Design',
        difficulty: 'Easy',
        title: 'Improve the discovery experience for first-time Netflix users.',
        framework: 'CIRCLES Framework',
        rubric: 'PRODUCT_DESIGN',
        caseUrl: '/practice/cmkee65df0001qtxrh6684fp8',
        exampleScores: [4, 3, 3, 4, 3, 2],
    },
    {
        id: 'quick-commerce',
        brand: 'Quick Commerce',
        category: 'Root Cause Analysis',
        difficulty: 'Medium',
        title: 'Cancellations on Amazon\'s ten minute delivery spiked 8% during the evening peak. How do you diagnose it?',
        framework: '5-Whys & Metric Tree',
        rubric: 'RCA',
        caseUrl: '/practice',
        exampleScores: [3, 2, 2, 3, 2, 1],
    },
    {
        id: 'fintech',
        brand: 'Fintech',
        category: 'Growth & Strategy',
        difficulty: 'Medium',
        title: 'Design an automated savings and budgeting app for households sharing one budget.',
        framework: 'Jobs To Be Done (JTBD)',
        // A product design question despite its tag: the growth rubric asks for
        // a funnel baseline this case cannot have.
        rubric: 'PRODUCT_DESIGN',
        caseUrl: '/practice/cmkee65df0000qtxrdmu046lr',
        exampleScores: [4, 4, 3, 4, 4, 3],
    },
]

/** The overall the engine would give these step scores: their rounded average, 0 to 5. */
export function overallFromSteps(scores: readonly number[]): number {
    const avg = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length)
    return Math.max(0, Math.min(5, Math.round(avg)))
}

// The hero card asks the live demo to switch case with this event, so the two
// components need no shared state or provider.
export const SELECT_DEMO_CASE_EVENT = 'prodsnap:select-demo-case'

export function selectDemoCase(id: string) {
    window.dispatchEvent(new CustomEvent<string>(SELECT_DEMO_CASE_EVENT, { detail: id }))
}
