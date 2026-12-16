import { addDaysIso } from "./format";

/** Calculs de disponibilité jour par jour (même règle que la fonction SQL room_availability). */

export type GridRoom = { id: string; quantity: number };
export type GridBooking = {
  room_id: string;
  check_in: string;
  check_out: string;
  status: string;
  hold_expires_at: string | null;
};
export type GridBlock = { room_id: string; start_date: string; end_date: string; units: number };

export type DayCell = {
  date: string;
  quantity: number;
  booked: number;
  blocked: number;
  /** Peut être négatif : blocage ajouté sur des dates déjà réservées. */
  free: number;
};

/** Une réservation occupe-t-elle une chambre ? (en attente, confirmée, ou paiement en cours non expiré) */
export function holdsRoom(b: Pick<GridBooking, "status" | "hold_expires_at">, nowMs: number) {
  if (b.status === "pending" || b.status === "confirmed") return true;
  if (b.status === "awaiting_payment") return !!b.hold_expires_at && Date.parse(b.hold_expires_at) > nowMs;
  return false;
}

export function buildGrid(
  rooms: GridRoom[],
  bookings: GridBooking[],
  blocks: GridBlock[],
  from: string,
  days: number,
  nowMs = Date.now(),
): Record<string, DayCell[]> {
  const out: Record<string, DayCell[]> = {};
  const held = bookings.filter((b) => holdsRoom(b, nowMs));
  for (const r of rooms) {
    const cells: DayCell[] = [];
    for (let i = 0; i < days; i++) {
      const date = addDaysIso(from, i);
      const booked = held.filter((b) => b.room_id === r.id && b.check_in <= date && b.check_out > date).length;
      const blocked = blocks
        .filter((k) => k.room_id === r.id && k.start_date <= date && k.end_date >= date)
        .reduce((s, k) => s + k.units, 0);
      cells.push({ date, quantity: r.quantity, booked, blocked, free: r.quantity - booked - blocked });
    }
    out[r.id] = cells;
  }
  return out;
}

/** Date du jour à Douala (UTC+1), au format AAAA-MM-JJ. */
export function todayDouala() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala" }).format(new Date());
}
