/**
 * Límites en memoria (se reinician con cada redeploy; alcanza con un solo
 * contenedor). Ventana deslizante: se guardan las marcas de tiempo de cada
 * intento y se descartan las que ya salieron de la ventana.
 *
 * El Map vive en globalThis para que sobreviva al hot reload de `next dev`.
 */
const g = globalThis as unknown as { __rateLimit?: Map<string, number[]> };
const intentos: Map<string, number[]> = (g.__rateLimit ??= new Map());

let ultimaLimpieza = 0;

function limpiar(ahora: number) {
  // Cada tanto se borran las claves vencidas para que el Map no crezca sin fin.
  if (ahora - ultimaLimpieza < 60_000) return;
  ultimaLimpieza = ahora;
  for (const [clave, marcas] of intentos) {
    if (!marcas.length || ahora - marcas[marcas.length - 1] > 3_600_000) intentos.delete(clave);
  }
}

/**
 * Registra un intento para `clave` y devuelve true si todavía entra en el
 * límite (`max` intentos por `ventanaMs`). Un intento rechazado no cuenta.
 */
export function consumir(clave: string, max: number, ventanaMs: number): boolean {
  const ahora = Date.now();
  limpiar(ahora);
  const vigentes = (intentos.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);
  if (vigentes.length >= max) {
    intentos.set(clave, vigentes);
    return false;
  }
  vigentes.push(ahora);
  intentos.set(clave, vigentes);
  return true;
}

/**
 * IP del cliente detrás del proxy de EasyPanel (Traefik).
 *
 * El primer valor de x-forwarded-for lo puede escribir el cliente; el proxy de
 * confianza AGREGA la IP que vio al FINAL de la lista. Por eso se cuenta desde
 * la derecha: con N proxies de confianza adelante (TRUSTED_PROXY_HOPS, por
 * defecto 1) la IP del cliente es la N-ésima desde el final.
 *
 * Supuesto: un solo proxy (Traefik) entre internet y la app. Si el dominio
 * pasara por otro (ej. Cloudflare), hay que poner TRUSTED_PROXY_HOPS=2.
 * Sin cabecera (acceso directo) devuelve "sin-ip": todos esos comparten cupo.
 */
export function ipDelCliente(headers: Headers): string {
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS) || 1);
  const lista = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!lista.length) return "sin-ip";
  return lista[Math.max(0, lista.length - hops)];
}
