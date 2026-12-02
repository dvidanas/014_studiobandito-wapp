import { NextRequest, NextResponse } from "next/server";
import { getNombreClientePorTelefono } from "@/lib/db";
import { normalizarTelefonoAR } from "@/lib/telefono";
import { consumir, ipDelCliente } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/publico/cliente/nombre   body: { "telefono": "2645551234" }
 *
 * Autocompleta el nombre en el paso 3 de la landing si ese teléfono ya es un
 * cliente. Devuelve SOLO la primera palabra del nombre; ningún otro dato.
 *
 * Contrato:
 *  - Siempre 200 con { "nombre": "<primer nombre>" } o { "nombre": "" }, con el
 *    mismo formato exista o no el cliente, sea o no válido el teléfono, o se
 *    haya pasado un límite global/por teléfono. Nada distingue los casos.
 *  - Única excepción: 429 { "nombre": "" } al pasar 5 consultas / 10 min por IP.
 *  - Búsqueda por teléfono exacto normalizado (10 dígitos AR). Sin LIKE, sin
 *    listados, sin parciales.
 *  - Límites en memoria (src/lib/rate-limit.ts): 5 / 10 min por IP, 3 / hora
 *    por teléfono, 60 / hora global (al pasarlo responde vacío para todos).
 *  - La IP sale del x-forwarded-for contando desde la DERECHA (ver
 *    ipDelCliente): el primer valor lo escribe el cliente.
 *  - Tiempo de respuesta parejo (~250 ms) exista o no el cliente.
 *  - Privacidad: no se loguea el teléfono ni el body (a lo sumo los últimos 3
 *    dígitos en un error).
 *
 * CORS y acceso sin sesión ya los cubre el prefijo /api/publico.
 */

const ESPERA_MINIMA_MS = 250;
const HORA = 3_600_000;

async function responder(inicio: number, nombre: string, status = 200) {
  const falta = ESPERA_MINIMA_MS - (Date.now() - inicio);
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  return NextResponse.json({ nombre }, { status });
}

export async function POST(req: NextRequest) {
  const inicio = Date.now();

  // 1. Por IP. Cuenta todas las consultas, válidas o no.
  if (!consumir(`ip:${ipDelCliente(req.headers)}`, 5, 10 * 60_000)) {
    return responder(inicio, "", 429);
  }

  // 2. Tope global: pasado el límite, vacío para todos.
  if (!consumir("global", 60, HORA)) return responder(inicio, "");

  const body = await req.json().catch(() => null);
  const telefono = normalizarTelefonoAR(typeof body?.telefono === "string" ? body.telefono : "");
  if (!telefono) return responder(inicio, "");

  // 3. Por teléfono normalizado, para que no se pueda sondear un solo número.
  if (!consumir(`tel:${telefono}`, 3, HORA)) return responder(inicio, "");

  try {
    const nombre = getNombreClientePorTelefono(telefono);
    return responder(inicio, nombre?.trim().split(/\s+/)[0] ?? "");
  } catch {
    // Sin detalle del error ni del teléfono: solo el final del número.
    console.error(`[cliente/nombre] error de lectura (tel ...${telefono.slice(-3)})`);
    return responder(inicio, "");
  }
}
