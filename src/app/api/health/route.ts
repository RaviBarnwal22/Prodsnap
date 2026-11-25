import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// A public ping for load-balancers — reveals nothing sensitive.
const PUBLIC_RESPONSE = NextResponse.json({ status: 'ok' }, { status: 200 })

export async function GET(request: NextRequest) {
    // Detailed health info (DB state, environment) is gated behind a secret
    // token so it is never exposed to the public internet.
    // Set HEALTH_CHECK_TOKEN to any random string in Vercel env vars.
    const token = request.headers.get('x-health-token')
    const secret = process.env.HEALTH_CHECK_TOKEN

    // If no secret is configured, or the token does not match,
    // return a minimal response that reveals nothing.
    if (!secret || token !== secret) {
        return PUBLIC_RESPONSE
    }

    try {
        await prisma.$queryRaw`SELECT 1`

        return NextResponse.json(
            {
                status: 'healthy',
                timestamp: new Date().toISOString(),
                database: 'connected',
            },
            { status: 200 }
        )
    } catch (error) {
        console.error('Health check failed:', error)
        return NextResponse.json(
            {
                status: 'unhealthy',
                timestamp: new Date().toISOString(),
                database: 'disconnected',
                // Never return error.message: it can contain table names,
                // connection string fragments, or query details.
                error: 'Database unreachable',
            },
            { status: 503 }
        )
    }
}
