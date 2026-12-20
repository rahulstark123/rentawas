import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { tokenValid } from "@/lib/notificationLogsAuth";

export const dynamic = "force-dynamic";

const TABLE = "notification_logs";
const MAX_PAGE_SIZE = 200;

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
}

export async function GET(req: Request) {
  // Auth: token sent via header (preferred) or query param.
  const { searchParams } = new URL(req.url);
  const token =
    req.headers.get("x-logs-token") || searchParams.get("token") || "";

  if (!tokenValid(token)) return unauthorized();

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured on the server." },
      { status: 500 }
    );
  }

  // Facets mode: return distinct app names / devices for filter dropdowns.
  if (searchParams.get("facets") === "1") {
    const { data, error } = await supabase
      .from(TABLE)
      .select("app_name, device_id")
      .order("received_at", { ascending: false })
      .limit(3000);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const apps = new Set<string>();
    const devices = new Set<string>();
    for (const r of data ?? []) {
      if (r.app_name) apps.add(r.app_name);
      if (r.device_id) devices.add(r.device_id);
    }
    return NextResponse.json({
      appNames: [...apps].sort((a, b) => a.localeCompare(b)),
      deviceIds: [...devices].sort(),
    });
  }

  // Pagination
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, parseInt(searchParams.get("pageSize") || "50", 10) || 50)
  );
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // Filters
  const search = (searchParams.get("search") || "").trim();
  const appName = (searchParams.get("appName") || "").trim();
  const deviceId = (searchParams.get("deviceId") || "").trim();
  const dateFrom = (searchParams.get("dateFrom") || "").trim();
  const dateTo = (searchParams.get("dateTo") || "").trim();

  let query = supabase
    .from(TABLE)
    .select("*", { count: "exact" })
    .order("received_at", { ascending: false });

  if (appName) query = query.eq("app_name", appName);
  if (deviceId) query = query.eq("device_id", deviceId);
  if (dateFrom) query = query.gte("received_at", dateFrom);
  if (dateTo) query = query.lte("received_at", dateTo);
  if (search) {
    // Escape PostgREST reserved chars for the or() filter.
    const safe = search.replace(/[%,()]/g, " ");
    query = query.or(
      `title.ilike.%${safe}%,text.ilike.%${safe}%,big_text.ilike.%${safe}%,app_name.ilike.%${safe}%`
    );
  }

  const { data, error, count } = await query.range(from, to);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    rows: data ?? [],
    count: count ?? 0,
    page,
    pageSize,
    totalPages: count ? Math.ceil(count / pageSize) : 1,
  });
}
