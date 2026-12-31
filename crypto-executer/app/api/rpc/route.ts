import { NextResponse } from "next/server";
import {
  allow,
  clientKey,
  clusterFrom,
  readJson,
  RPC_METHODS,
  rpcUpstream,
} from "@/lib/guard";

export async function POST(request: Request) {
  const cluster = clusterFrom(new URL(request.url).searchParams.get("cluster"));
  if (!cluster) {
    return NextResponse.json({ error: "Choose mainnet or devnet." }, { status: 400 });
  }
  if (!allow(`rpc:${clientKey(request)}`, 80, 60_000)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await readJson(request, 120_000);
  } catch {
    return NextResponse.json({ error: "The RPC request could not be read." }, { status: 400 });
  }

  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > 8) {
    return NextResponse.json({ error: "Unsupported RPC batch." }, { status: 400 });
  }

  for (const call of calls) {
    if (!isRpcCall(call) || !RPC_METHODS.has(call.method)) {
      return NextResponse.json({ error: "That RPC method is not available." }, { status: 400 });
    }
    if (call.method === "sendTransaction" && !allow(`send:${clientKey(request)}`, 12, 60_000)) {
      return NextResponse.json({ error: "Too many broadcasts." }, { status: 429 });
    }
  }

  const upstream = await fetch(rpcUpstream(cluster), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const text = await upstream.text();
  return new NextResponse(text, {
    status: upstream.status,
    headers: { "content-type": "application/json" },
  });
}

function isRpcCall(value: unknown): value is { method: string } {
  return Boolean(value) && typeof value === "object" && typeof (value as { method?: unknown }).method === "string";
}
