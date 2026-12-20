import { NextResponse } from "next/server";
import { credentialsValid, mintToken } from "@/lib/notificationLogsAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { key, passcode } = body ?? {};

  if (!credentialsValid(key, passcode)) {
    return NextResponse.json(
      { error: "Invalid key or passcode." },
      { status: 401 }
    );
  }

  return NextResponse.json({ token: mintToken() });
}
