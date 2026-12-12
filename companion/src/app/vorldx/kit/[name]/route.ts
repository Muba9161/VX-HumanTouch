import { isKitScript, readKitScript } from '@/server/kit/files';
import { NotFoundError, route, textResponse } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** The vorldx command, the hub sync engine and the connect script (public, no secrets). */
export const GET = route(async (_req, ctx: { params: Promise<{ name: string }> }) => {
  const { name } = await ctx.params;
  if (!isKitScript(name)) throw new NotFoundError('No such file.');
  return textResponse(await readKitScript(name), 200, 'text/x-shellscript; charset=utf-8');
});
