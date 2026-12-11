import { z } from 'zod';

const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional(),
  );

/**
 * The companion's settings. On the server they come from
 * /etc/vorldx/companion.env, written by deploy/companion-env.sh from the
 * root-only .env (the super-admin token is never among them).
 */
const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  VX_PUBLIC_URL: z.string().url().default('https://vorldxhumantouch.com'),
  FORGEJO_INTERNAL_URL: z.string().url().default('http://127.0.0.1:3000'),
  OAUTH_CLIENT_ID: z
    .string()
    .min(1, 'OAUTH_CLIENT_ID is required (deploy/bootstrap.sh creates it)'),
  OAUTH_CLIENT_SECRET: z.string().min(1, 'OAUTH_CLIENT_SECRET is required'),
  KNOWLEDGE_HUB_TOKEN: z.string().min(1, "KNOWLEDGE_HUB_TOKEN is required (the sync bot's token)"),
  WEBHOOK_SECRET: z.string().min(16, 'WEBHOOK_SECRET must be at least 16 characters'),
  GITHUB_SYNC_TOKEN: optional(z.string().min(1)),
  VX_ORG: z
    .string()
    .regex(/^[A-Za-z0-9._-]+$/)
    .default('VorldX'),
  VX_HUB_REPO: z
    .string()
    .regex(/^[A-Za-z0-9._-]+$/)
    .default('vorldx-knowledge-hub'),
  VX_BOT_USER: z
    .string()
    .regex(/^[A-Za-z0-9._-]+$/)
    .default('vorldx-sync-bot'),
  VX_REPO_DIR: z.string().min(1).default('/opt/vorldx-human-touch'),
  VX_DATA_DIR: z.string().min(1).default('/var/lib/vorldx'),
  VX_HOST_SOCKET: z.string().min(1).default('/run/vorldx/host.sock'),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

/** Validated lazily, so `next build` never needs the secrets. */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid companion environment: ${issues}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

/** For tests that change the environment between cases. */
export function resetServerEnvCache(): void {
  cachedEnv = null;
}

/** "VorldX/vorldx-knowledge-hub" */
export function hubRepoFullName(env: ServerEnv = getServerEnv()): string {
  return `${env.VX_ORG}/${env.VX_HUB_REPO}`;
}

export function publicHost(env: ServerEnv = getServerEnv()): string {
  return new URL(env.VX_PUBLIC_URL).host;
}
