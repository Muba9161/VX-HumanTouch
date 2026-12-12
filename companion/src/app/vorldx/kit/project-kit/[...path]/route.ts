import { NextResponse } from 'next/server';
import { kitContentType, readProjectKitFile } from '@/server/kit/files';
import { route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** Files the connect script adds to a project: READMEs, workflows, LFS and AI rules. */
export const GET = route(async (_req, ctx: { params: Promise<{ path: string[] }> }) => {
  const { path } = await ctx.params;
  const file = await readProjectKitFile(path.join('/'));
  return new NextResponse(new Uint8Array(file.body), {
    headers: { 'content-type': kitContentType(file.name), 'cache-control': 'no-store' },
  });
});
