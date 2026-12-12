import { readKitScript } from '@/server/kit/files';
import { handleApiError, textResponse } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** The connect script's source, for anyone to read. Without a code it asks for one. */
export async function GET(req: Request) {
  try {
    return textResponse(
      await readKitScript('connect.sh'),
      200,
      'text/x-shellscript; charset=utf-8',
    );
  } catch (err) {
    return handleApiError(req, err);
  }
}
