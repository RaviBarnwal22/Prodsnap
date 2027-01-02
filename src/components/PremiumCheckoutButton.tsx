'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Loader2 } from 'lucide-react'
import { useAuth } from './AuthContext'

// The checkout modal carries the Cashfree flow; load it only when someone clicks.
const PremiumUpgradeModal = dynamic(() => import('./PremiumUpgradeModal').then(m => m.PremiumUpgradeModal))

/**
 * "Go Premium" on /pricing. Signed out, it opens the sign-in box first and the
 * checkout after; signed in, the checkout straight away. The page itself stays
 * static: the session is checked on click, not on render.
 *
 * This is convenience only. The order route refuses a caller without a session
 * and sets the price itself, whatever this component does.
 */
export function PremiumCheckoutButton({ className, children }: { className?: string; children: React.ReactNode }) {
    const { openAuthModal } = useAuth()
    const [open, setOpen] = useState(false)
    const [checking, setChecking] = useState(false)

    const start = async () => {
        setChecking(true)
        try {
            const res = await fetch('/api/auth/me', { cache: 'no-store' })
            const me: { authenticated?: boolean } = res.ok ? await res.json() : {}
            if (me.authenticated) setOpen(true)
            else openAuthModal(() => setOpen(true))
        } catch {
            openAuthModal(() => setOpen(true))
        } finally {
            setChecking(false)
        }
    }

    return (
        <>
            <button type="button" onClick={start} disabled={checking} className={className}>
                {checking ? <Loader2 size={18} className="animate-spin mx-auto" /> : children}
            </button>
            {open && <PremiumUpgradeModal isOpen={open} onClose={() => setOpen(false)} attemptsUsed={0} />}
        </>
    )
}
