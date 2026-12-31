import { NextResponse } from "next/server";
import { allow, clientKey } from "@/lib/guard";
import { SAMPLE_PRICES, TOKENS } from "@/lib/tokens";
import type { PriceMap, TokenSymbol } from "@/lib/types";

export async function GET(request: Request) {
  if (!allow(`prices:${clientKey(request)}`, 30, 60_000)) {
    return NextResponse.json({ error: "Too many price requests." }, { status: 429 });
  }

  const ids = TOKENS.map((token) => token.mainnetMint).join(",");
  try {
    const response = await fetch(`https://lite-api.jup.ag/price/v3?ids=${ids}`, { cache: "no-store" });
    if (!response.ok) throw new Error("price upstream failed");
    const payload = (await response.json()) as Record<string, { usdPrice?: number }>;
    const usd = { ...SAMPLE_PRICES };
    let matched = 0;
    for (const token of TOKENS) {
      const price = payload[token.mainnetMint]?.usdPrice;
      if (typeof price === "number" && Number.isFinite(price) && price > 0) {
        usd[token.symbol] = price;
        matched += 1;
      }
    }
    const body: PriceMap = { source: matched > 0 ? "jupiter" : "sample", usd };
    return NextResponse.json(body);
  } catch {
    const body: PriceMap = { source: "sample", usd: SAMPLE_PRICES };
    return NextResponse.json(body);
  }
}

export type { PriceMap, TokenSymbol };
