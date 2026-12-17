import { checkIsAdminForUser } from "@/lib/auth/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getRequestClientIp } from "@/lib/imageSearch/netSafety";

const sources = {
  Bratz: "https://www.bratz.com/collections/all.atom",
  "Mattel Creations": "https://creations.mattel.com/collections/monster-high.atom",
  YouLoveIt: "https://www.youloveit.com/dolls/rss.xml",
};

export async function POST(request: Request) {
  const client = await getSupabaseServerClient();
  if (client) {
    const { data: { user } } = await client.auth.getUser();
    if (!user || !(await checkIsAdminForUser(user.id, user.email))) {
      return new Response(null, { status: 403 });
    }
  }
  if (!checkRateLimit("updates:" + getRequestClientIp(request), 4, 60000).allowed)
    return new Response(null, { status: 429 });

  const results = await Promise.all(Object.entries(sources).map(async ([name, url]) => {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(12000), redirect: "error", cache: "no-store",
      });
      if (!response.ok) throw Error();
      const xml = await response.text();
      if (xml.length > 1000000 || /<!DOCTYPE/i.test(xml)) throw Error();
      return { name, xml };
    } catch {
      return { name, xml: "" };
    }
  }));
  return Response.json(results, { headers: { "Cache-Control": "no-store" } });
}
