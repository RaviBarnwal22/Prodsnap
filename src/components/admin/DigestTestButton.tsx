'use client'

import { useState } from "react"
import { Mail, Loader2 } from "lucide-react"
import { sendWeeklyDigestTest } from "@/app/admin/digest-actions"

// Sends this week's digest to the owner only, to preview it before Monday.
export function DigestTestButton() {
    const [state, setState] = useState<"idle" | "sending">("idle")
    const [note, setNote] = useState<string | null>(null)

    const send = async () => {
        setState("sending")
        setNote(null)
        try {
            const res = await sendWeeklyDigestTest()
            setNote(res.message)
        } catch {
            setNote("Send failed. If the site was just redeployed, refresh and try again.")
        } finally {
            setState("idle")
        }
    }

    return (
        <div className="relative">
            <button
                onClick={send}
                disabled={state === "sending"}
                className="flex items-center gap-2 text-emerald-400 hover:text-emerald-300 text-sm font-bold transition bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/20 disabled:opacity-60"
                title="Email this week's digest to yourself only"
            >
                {state === "sending" ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />}
                Test weekly email
            </button>
            {note && (
                <p role="status" className="absolute right-0 top-full mt-2 w-64 text-xs bg-gray-800 border border-gray-700 text-gray-200 rounded-lg p-2 z-10">
                    {note}
                </p>
            )}
        </div>
    )
}
