import { NextResponse } from "next/server";
import { removeHorarioEspecial } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Se borra por id, igual que los días cerrados. La fecha vuelve a su horario semanal. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) {
    return NextResponse.json({ error: "Id inválido." }, { status: 400 });
  }
  removeHorarioEspecial(n);
  return NextResponse.json({ ok: true });
}
