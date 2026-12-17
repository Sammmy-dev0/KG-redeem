import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, sameOrigin } from "@/lib/auth";
import { transferEntitlement, type TransferError } from "@/lib/transfer";

const MESSAGES: Record<TransferError, [string, number]> = {
  not_found: ["We couldn't find that product in your inventory.", 404],
  not_transferable: ["This product is not eligible for transfer.", 403],
  inactive_item: ["Only active assigned products can be transferred.", 409],
  recipient_not_found: ["Recipient username or email was not found or is inactive.", 404],
  self_transfer: ["You cannot transfer a product to your own account.", 400],
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Please log in" }, { status: 401 });

  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: MESSAGES.not_found[0] }, { status: 404 });

  const body = z
    .object({
      recipient: z.string().min(3).max(254),
      note: z.string().max(240).optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Enter a valid recipient username or email" }, { status: 400 });
  }

  const r = await transferEntitlement(user.id, id.data, body.data.recipient, body.data.note ?? null);
  if ("error" in r) {
    const [error, status] = MESSAGES[r.error];
    return NextResponse.json({ error }, { status });
  }

  return NextResponse.json({ ok: true, recipient: r.recipient });
}
