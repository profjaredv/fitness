import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { emailOTP } from 'better-auth/plugins'
import { getDb } from '../db/index.ts'
import { authAccount, authRateLimit, authSession, authUser, authVerification } from '../db/schema.ts'
import { sendEmail } from './email.ts'

const DAY = 60 * 60 * 24

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET
  const baseURL = process.env.BETTER_AUTH_URL
  if (!secret || !baseURL) throw new Error('BETTER_AUTH_SECRET and BETTER_AUTH_URL must be set')

  return betterAuth({
    appName: 'Family Training Board',
    secret,
    baseURL,
    database: drizzleAdapter(getDb(), {
      provider: 'pg',
      schema: {
        user: authUser,
        session: authSession,
        account: authAccount,
        verification: authVerification,
        rateLimit: authRateLimit,
      },
    }),
    session: { expiresIn: 90 * DAY, updateAge: DAY },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      // Six people can share one home address, so these leave room for a family signing in together.
      customRules: {
        '/email-otp/send-verification-otp': { window: 600, max: 12 },
        '/sign-in/email-otp': { window: 600, max: 20 },
      },
    },
    advanced: {
      useSecureCookies: process.env.NODE_ENV === 'production',
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      // Railway sets X-Real-IP itself, so a visitor cannot fake it.
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    },
    telemetry: { enabled: false },
    logger: { level: 'error' },
    // Only the endpoints that the app uses stay reachable.
    disabledPaths: [
      '/email-otp/check-verification-otp',
      '/email-otp/verify-email',
      '/email-otp/request-password-reset',
      '/email-otp/reset-password',
      '/forget-password/email-otp',
      '/email-otp/request-email-change',
      '/email-otp/change-email',
      '/update-user',
      '/change-email',
      '/delete-user',
    ],
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 3,
        storeOTP: 'hashed',
        disableSignUp: true,
        async sendVerificationOTP({ email, otp, type }) {
          if (type !== 'sign-in') return
          // Not awaited, so that a known address does not answer more slowly than an unknown one.
          void sendEmail({
            to: email,
            subject: `${otp} is your sign-in code`,
            text: `Your Family Training Board sign-in code is ${otp}.\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.`,
          }).catch(error => {
            console.error(`A sign-in email could not be sent: ${error instanceof Error ? error.message : 'unknown'}`)
          })
        },
      }),
      nextCookies(),
    ],
  })
}

let auth: ReturnType<typeof createAuth> | undefined

/** Created on first use, so that builds do not need secrets. */
export const getAuth = () => (auth ??= createAuth())
