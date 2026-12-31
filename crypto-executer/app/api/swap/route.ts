import { NextResponse } from "next/server";
import { allow, clientKey, readJson } from "@/lib/guard";
import { isBase58Address } from "@/lib/validate";

export async function POST(request: Request) {
  if (!allow(`swap:${clientKey(request)}`, 12, 60_000)) {
    return NextResponse.json({ error: "Too many swap requests." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await readJson(request, 80_000);
  } catch {
    return NextResponse.json({ error: "The swap request could not be read." }, { status: 400 });
  }

  if (!isSwapBody(body)) {
    return NextResponse.json({ error: "The swap request is incomplete." }, { status: 400 });
  }

  const response = await fetch("https://lite-api.jup.ag/swap/v1/swap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: body.quoteResponse,
      userPublicKey: body.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
    }),
    cache: "no-store",
  });
  const text = await response.text();
  if (!response.ok) {
    return NextResponse.json({ error: "Jupiter could not build this swap." }, { status: 502 });
  }
  return new NextResponse(text, {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function isSwapBody(value: unknown): value is { quoteResponse: Record<string, unknown>; userPublicKey: string } {
  if (!value || typeof value !== "object") return false;
  const body = value as { quoteResponse?: unknown; userPublicKey?: unknown };
  if (typeof body.userPublicKey !== "string" || !isBase58Address(body.userPublicKey)) return false;
  if (!body.quoteResponse || typeof body.quoteResponse !== "object") return false;
  const quote = body.quoteResponse as { inputMint?: unknown; outputMint?: unknown; inAmount?: unknown };
  return typeof quote.inputMint === "string" && typeof quote.outputMint === "string" && typeof quote.inAmount === "string";
}
