import { NextResponse } from "next/server";
import { listHorariosEspeciales, setHorarioEspecial, citasFueraDeHorarioEspecial } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Un horario especial es una fecha puntual con horario propio (ej. 24/12 de
 * 10:00 a 20:00 corrido) que reemplaza al horario semanal de ese día. Una sola
 * fila por fecha: cargar de nuevo la misma fecha la actualiza.
 *
 * Es una excepción por fecha, no una segunda fuente del horario semanal (ver
 * CLAUDE.md). La sesión la exige el middleware, igual que dias-cerrados; esta
 * ruta NO es pública y no lleva CORS.
 */
export async function GET() {
  return NextResponse.json(listHorariosEspeciales());
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b.fecha !== "string" || typeof b.hora_desde !== "string" || typeof b.hora_hasta !== "string") {
    return NextResponse.json({ error: "Faltan fecha, hora_desde y hora_hasta." }, { status: 400 });
  }

  const res = setHorarioEspecial(
    b.fecha,
    b.hora_desde,
    b.hora_hasta,
    typeof b.motivo === "string" ? b.motivo : null
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

  // Turnos ya reservados que quedan fuera del nuevo rango. NO se cancelan: se
  // avisan y lo decide una persona.
  const afectados = citasFueraDeHorarioEspecial(b.fecha, b.hora_desde, b.hora_hasta);
  return NextResponse.json({ ok: true, id: res.id, actualizado: res.actualizado, cerrado: res.cerrado, afectados });
}
