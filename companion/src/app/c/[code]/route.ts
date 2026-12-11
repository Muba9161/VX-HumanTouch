import { redeemConnectCode } from '@/server/connect/codes';
import { errorScript, personalScript } from '@/server/connect/script';
import { clientIp, textResponse } from '@/server/lib/http';
import { RateLimiter } from '@/server/lib/rate-limit';

export const dynamic = 'force-dynamic';

/** Wrong codes from one address: 20 per 10 minutes, then a pause. */
const failures = new RateLimiter(20, 10 * 60_000);
const SCRIPT_TYPE = 'text/x-shellscript; charset=utf-8';

/**
 * `curl -fsSL https://<hub>/c/<CODE> | bash`. Always answers 200 with a script:
 * curl -f would hide an error status, and bash would then run nothing, silently.
 */
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const ip = clientIp(req) ?? 'unknown';
  if (failures.blocked(ip)) {
    return textResponse(
      errorScript('Too many wrong codes from this network. Wait ten minutes and try again.'),
      200,
      SCRIPT_TYPE,
    );
  }
  const { code } = await ctx.params;
  try {
    const result = await redeemConnectCode(code, ip);
    if (!result.ok) {
      failures.hit(ip);
      return textResponse(errorScript(result.reason), 200, SCRIPT_TYPE);
    }
    const script = await personalScript({
      user: result.forUser,
      project: result.project,
      division: result.division,
      host: result.host,
      userToken: result.userToken,
      projectToken: result.projectToken,
    });
    return textResponse(script, 200, SCRIPT_TYPE);
  } catch (err) {
    console.error('[connect] script failed:', err instanceof Error ? err.message : err);
    return textResponse(
      errorScript('The hub could not prepare your script. Try again in a minute.'),
      200,
      SCRIPT_TYPE,
    );
  }
}
