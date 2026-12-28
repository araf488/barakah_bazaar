import { isPortalReady } from '../../../lib/admin/session';

export const dynamic = 'force-dynamic';

const STATUS_NO_CONTENT = 204;
const STATUS_UNAVAILABLE = 503;

/**
 * Whether the portal can draw a page right now. An open dashboard asks before it refreshes: a
 * refresh that fails, as during a deploy, makes Next leave the page for the browser's error page.
 */
export async function GET(): Promise<Response> {
  const ready = await isPortalReady();
  return new Response(null, { status: ready ? STATUS_NO_CONTENT : STATUS_UNAVAILABLE });
}
