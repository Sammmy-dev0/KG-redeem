import { NextResponse } from "next/server";
import { getPublicProducts } from "@/lib/products";

export async function GET() {
  const products = await getPublicProducts();
  return NextResponse.json(
    { products },
    { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=45" } }
  );
}
