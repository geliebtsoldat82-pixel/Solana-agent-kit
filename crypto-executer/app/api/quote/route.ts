import { NextResponse } from "next/server";
import { allow, clientKey, validAmountRaw, validMint, validSlippage } from "@/lib/guard";

export async function GET(request: Request) {
  if (!allow(`quote:${clientKey(request)}`, 40, 60_000)) {
    return NextResponse.json({ error: "Too many quote requests." }, { status: 429 });
  }
  const params = new URL(request.url).searchParams;
  const inputMint = params.get("inputMint");
  const outputMint = params.get("outputMint");
  const amount = params.get("amount");
  const slippage = validSlippage(params.get("slippageBps"));
  if (!validMint(inputMint) || !validMint(outputMint) || !validAmountRaw(amount) || slippage === null) {
    return NextResponse.json({ error: "The quote request is incomplete." }, { status: 400 });
  }
  if (inputMint === outputMint) {
    return NextResponse.json({ error: "Choose two different tokens." }, { status: 400 });
  }

  const upstream = new URL("https://lite-api.jup.ag/swap/v1/quote");
  upstream.searchParams.set("inputMint", inputMint);
  upstream.searchParams.set("outputMint", outputMint);
  upstream.searchParams.set("amount", amount);
  upstream.searchParams.set("slippageBps", String(slippage));

  const response = await fetch(upstream, { cache: "no-store" });
  const text = await response.text();
  if (!response.ok) {
    return NextResponse.json({ error: "Jupiter could not quote this swap." }, { status: 502 });
  }
  return new NextResponse(text, {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
