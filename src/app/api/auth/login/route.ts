import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { safeRedirectPath } from '@/lib/safe-redirect'
import { rateLimit, RATE_LIMIT_MESSAGE } from '@/lib/rate-limit'
import { MAX_EMAIL_CHARS } from '@/lib/constants'

export async function POST(request: Request) {
    const body = await request.json().catch(() => null)
    const email = body?.email
    const password = body?.password
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password ||
        email.length > MAX_EMAIL_CHARS || password.length > 256) {
        return NextResponse.json({ error: 'Please enter a valid email and password.' }, { status: 400 })
    }

    // Per-network cap on password attempts (Supabase's own limits are per project).
    if (!(await rateLimit('login'))) {
        return NextResponse.json({ error: RATE_LIMIT_MESSAGE }, { status: 429 })
    }

    // Open-redirect guard: only same-site paths survive (see safeRedirectPath).
    const safePath = safeRedirectPath(body?.redirectedFrom)

    const cookieStore = await cookies()

    // Track all cookies that will be set
    const cookiesToSet: Array<{ name: string; value: string; options: any }> = []

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return cookieStore.getAll()
                },
                setAll(newCookies) {
                    // Store cookies to apply to response later
                    newCookies.forEach(({ name, value, options }) => {
                        cookiesToSet.push({ name, value, options })
                        // Also set on cookieStore
                        try {
                            cookieStore.set(name, value, {
                                ...options,
                                path: '/',
                                sameSite: 'lax',
                                secure: process.env.NODE_ENV === 'production',
                            })
                        } catch {
                            // Silently ignore — expected when called from Server Components
                        }
                    })
                },
            },
        }
    )

    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    })

    if (error) {
        // Supabase returns the same "Invalid login credentials" whether the account
        // does not exist or the password is wrong. Tell the user which it is.
        if (error.message.toLowerCase().includes('invalid login credentials')) {
            const existing = await prisma.user.findUnique({ where: { email } })
            if (!existing) {
                return NextResponse.json(
                    {
                        error: "No account found with this email. Please sign up to get started.",
                        code: 'ACCOUNT_NOT_FOUND'
                    },
                    { status: 401 }
                )
            }
            return NextResponse.json(
                { error: "Incorrect password. Please try again or reset your password.", code: 'WRONG_PASSWORD' },
                { status: 401 }
            )
        }

        return NextResponse.json({ error: error.message }, { status: 401 })
    }

    // Use the validated safe path (open-redirect guard applied above)
    const response = NextResponse.json({
        success: true,
        redirectTo: safePath
    })

    // Apply all cookies to the response with explicit attributes
    cookiesToSet.forEach(({ name, value, options }) => {
        const cookieOptions = {
            ...options,
            path: '/',
            sameSite: 'lax' as const,
            secure: true,
        }

        // Only apply long maxAge if the cookie isn't being deleted (value is not empty)
        if (value && !cookieOptions.maxAge) {
            cookieOptions.maxAge = 60 * 60 * 24 * 30 // 30 days
        }

        response.cookies.set(name, value, cookieOptions)
    })

    return response
}
