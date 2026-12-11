import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// Resolve server/.env in both source (src/config) and compiled (dist/src/config) layouts.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'server/.env'),
  path.resolve(moduleDir, '../../.env'),
  path.resolve(moduleDir, '../../../.env'),
];
const serverEnvPath = envCandidates.find((candidate) => fs.existsSync(candidate)) ?? envCandidates[2];
dotenv.config({ path: serverEnvPath });

const isTest = process.env.NODE_ENV === 'test';

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  MONGODB_URI: z.string().min(1, {
    message:
      'MONGODB_URI is required. How to get it: Set up a free cloud cluster at https://www.mongodb.com/cloud/atlas or run local MongoDB (e.g. mongodb://127.0.0.1:27017/agromind).',
  }),
  JWT_SECRET: z.string().min(16, {
    message:
      'JWT_SECRET must be at least 16 characters. How to get it: Generate one using `node -e "console.log(require(\x27crypto\x27).randomBytes(32).toString(\x27hex\x27))"` or `openssl rand -base64 32`.',
  }),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  LLM_PROVIDER: z.enum(['gemini', 'openai', 'anthropic', 'mock']).default('gemini'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().default('gemini-1.5-flash'),
  NASA_POWER_BASE_URL: z.string().url().default('https://power.larc.nasa.gov/api'),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  // The one account that is always super admin: registering or logging in
  // with this email grants the admin role. Set on the server (e.g. Render
  // environment), never in code.
  SUPER_ADMIN_EMAIL: z.string().email().optional(),
  // Web Push (VAPID) keys — optional. Until both keys are set on the server
  // (e.g. Render environment), push notifications stay honestly disabled:
  // subscriptions are stored but nothing is sent. Generate a key pair with:
  //   npx web-push generate-vapid-keys
  // VAPID_SUBJECT is a contact URI for the push service (mailto: or https:).
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

function loadEnv(): EnvConfig {
  // If in test mode and variables are not supplied, populate safe defaults
  if (isTest) {
    process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/agromind_test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_minimum_length_32_chars';
  }

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errorIssues = result.error.issues;
    const formattedErrors = errorIssues
      .map((issue) => {
        const path = issue.path.join('.');
        return `  ❌ [${path}]: ${issue.message}`;
      })
      .join('\n');

    const errorMessage = `
================================================================================
🚨 AGROMIND CLIMATE COACH - CONFIGURATION ERROR
================================================================================
The server failed to start because the following required environment variable(s)
are missing or invalid:

${formattedErrors}

To resolve this:
1. Copy server/.env.example to server/.env:
   cp server/.env.example server/.env
2. Fill in the missing values as described above.
================================================================================
`;
    // Fail-fast with clear human-readable guidance
    console.error(errorMessage);
    if (!isTest) {
      process.exit(1);
    }
    throw new Error(errorMessage);
  }

  return result.data;
}

export const env = loadEnv();
