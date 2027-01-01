// Which practice cases a non-paying user can open.
//
// The rule lives in the two practice pages: within each category, cases sort by
// difficulty and then id, and only the first one is open; every other case is
// locked until the user subscribes. (`PracticeQuestion.isFree` is NOT that rule:
// nothing reads it for access.) This mirrors the sort in
// src/app/practice/page.tsx and src/app/practice/[id]/page.tsx so that server
// code which links people to a case, such as the weekly digest, never sends a
// free user to a locked page. If the lock rule changes there, change it here.

const DIFFICULTY_ORDER: Record<string, number> = { easy: 1, Easy: 1, medium: 2, Medium: 2, hard: 3, Hard: 3 }

type CaseRef = { id: string; category: string; difficulty: string }

export function openCaseIds(cases: CaseRef[]): string[] {
    const firstByCategory = new Map<string, CaseRef>()
    for (const c of cases) {
        const current = firstByCategory.get(c.category)
        if (!current || compareCases(c, current) < 0) firstByCategory.set(c.category, c)
    }
    // Sorted so a caller rotating through the list gets a stable order.
    return [...firstByCategory.values()].map((c) => c.id).sort((a, b) => a.localeCompare(b))
}

function compareCases(a: CaseRef, b: CaseRef): number {
    const byDifficulty = (DIFFICULTY_ORDER[a.difficulty] || 999) - (DIFFICULTY_ORDER[b.difficulty] || 999)
    return byDifficulty !== 0 ? byDifficulty : a.id.localeCompare(b.id)
}
