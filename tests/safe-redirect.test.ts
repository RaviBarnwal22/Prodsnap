import { describe, it, expect } from "vitest"
import { safeRedirectPath } from "@/lib/safe-redirect"

describe("safeRedirectPath", () => {
    it("keeps same-site paths", () => {
        expect(safeRedirectPath("/account")).toBe("/account")
        expect(safeRedirectPath("/practice/abc?x=1#top")).toBe("/practice/abc?x=1#top")
        expect(safeRedirectPath("/admin")).toBe("/admin")
    })

    it("rejects anything that leaves the site", () => {
        for (const bad of [
            "//evil.com",
            "/\\evil.com",
            "/\\/evil.com",
            "\\\\evil.com",
            "/\tevil.com",
            "/%0a/evil.com".replace("%0a", "\n"),
            "https://evil.com",
            "javascript:alert(1)",
            "evil.com",
            "",
        ]) {
            expect(safeRedirectPath(bad), bad).toBe("/")
        }
    })

    it("rejects non-strings", () => {
        expect(safeRedirectPath(null)).toBe("/")
        expect(safeRedirectPath(undefined)).toBe("/")
        expect(safeRedirectPath({ toString: () => "/x" })).toBe("/")
    })
})
