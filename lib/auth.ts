import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";

import { prisma } from "@/lib/prisma";
import { credentialPassword } from "@/lib/auth/credentials";
import { isStrongPassword, passwordLength, passwordRequirements } from "@/lib/auth/password-policy";

export const auth = betterAuth({
  appName: "Loyalty Platform",

  baseURL: {
  allowedHosts: [
    "localhost:*",
    "getbeloyal.app",
    "www.getbeloyal.app",
    "wallet-test.getbeloyal.app",
    "*.vercel.app",
  ],
  protocol: "auto",
  fallback: "https://getbeloyal.app",
},

trustedOrigins: [
  "http://localhost:3000",
  "https://getbeloyal.app",
  "https://www.getbeloyal.app",
  "https://wallet-test.getbeloyal.app",
  "https://*.vercel.app",
],

  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  user: {
    additionalFields: {
      cafeId: {
        type: "string",
        required: false,
        input: false,
      },

      role: {
        type: "string",
        required: false,
        input: false,
        defaultValue: "CAFE_ADMIN",
      },
    },
  },

  emailAndPassword: {
    enabled: true,

    disableSignUp:
      process.env.ALLOW_CASHIER_CREATION !== "true",

    ...passwordLength,
    password: credentialPassword,
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const password = ctx.path === "/sign-up/email" ? ctx.body?.password : ctx.body?.newPassword;
      if (typeof password === "string" && !isStrongPassword(password)) {
        throw new APIError("BAD_REQUEST", { message: passwordRequirements });
      }
    }),
  },

  session: {
    // Better Auth only issues a persistent session cookie when rememberMe is true.
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60,
  },

  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    storage: "database",

    customRules: {
      "/sign-in/email": {
        window: 60 * 10,
        max: 5,
      },
    },
  },

  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  },
});