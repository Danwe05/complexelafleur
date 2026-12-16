import Link from "next/link";
import { serviceClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminDict } from "@/lib/admin-i18n";
import { addDaysIso, formatDate, isIsoDate } from "@/lib/format";
import { buildGrid, todayDouala, type GridBlock, type GridBooking } from "@/lib/availability-grid";
import type { Room, RoomBlock } from "@/lib/types";
import { addRoomBlock, deleteRoomBlock } from "../actions";
import { SubmitButton } from "@/components/SubmitButton";

type SP = { from?: string; days?: string; saved?: string; removed?: string; error?: string };

const DAY_CHOICES = [7, 14, 30];

export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const { lang, t } = await getAdminDict();
  const locale = lang === "en" ? "en-GB" : "fr-FR";

  const today = todayDouala();
  const from = isIsoDate(sp.from) ? sp.from : today;
  const days = DAY_CHOICES.includes(Number(sp.days)) ? Number(sp.days) : 14;
  const to = addDaysIso(from, days); // exclu

  const db = serviceClient();
  const [roomsRes, bookingsRes, blocksRes] = await Promise.all([
    db.from("rooms").select("*").order("sort_order").order("price_per_night"),
    db
      .from("bookings")
      .select("room_id, check_in, check_out, status, hold_expires_at")
      .in("status", ["pending", "confirmed", "awaiting_payment"])
      .lt("check_in", to)
      .gt("check_out", from),
    db.from("room_blocks").select("*").gte("end_date", today).order("start_date"),
  ]);

  const rooms = (roomsRes.data ?? []) as Room[];
  const bookings = (bookingsRes.data ?? []) as GridBooking[];
  const blocksMissing = !!blocksRes.error; // migration 0007 pas encore exécutée
  const allBlocks = (blocksRes.data ?? []) as RoomBlock[];
  const gridBlocks: GridBlock[] = allBlocks;
  const grid = buildGrid(rooms, bookings, gridBlocks, from, days);
  const name = (r: Room) => (lang === "en" ? r.name_en : r.name_fr) || r.name_fr;
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  const dayLabel = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    return {
      wd: new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(d),
      dm: new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d),
    };
  };
  const state = (free: number, quantity: number, blocked: number, booked: number) =>
    free < 0 ? "over" : free === 0 ? "full" : blocked + booked > 0 ? "partial" : "free";

  const href = (f: string, d = days) => `/admin/availability?from=${f}&days=${d}`;
  const errMsg = sp.error ? t.blockErrors[sp.error] ?? t.actionError : null;

  // Aujourd'hui (résumé)
  const todayGrid = buildGrid(rooms, bookings, gridBlocks, today, 1);

  return (
    <>
      <h1 style={{ fontSize: "2rem" }}>{t.availTitle}</h1>
      <p className="muted">{t.availLead}</p>
      {sp.saved && <p className="alert alert-ok">{t.blockSaved}</p>}
      {sp.removed && <p className="alert alert-ok">{t.blockRemoved}</p>}
      {errMsg && <p className="alert alert-error">{errMsg}</p>}
      {blocksMissing && <p className="alert alert-error">{t.blockMigration}</p>}

      {/* Résumé du jour */}
      <div className="avail-today">
        {rooms.filter((r) => r.active).map((r) => {
          const c = todayGrid[r.id]?.[0];
          if (!c) return null;
          return (
            <div key={r.id} className="avail-card" data-state={state(c.free, c.quantity, c.blocked, c.booked)}>
              <span className="avail-card-name">{name(r)}</span>
              <strong className="avail-card-num">{Math.max(c.free, 0)} <small>/ {c.quantity}</small></strong>
              <span className="muted">
                {t.availToday} · {c.booked} {t.availBooked} · {c.blocked} {t.availBlocked}
              </span>
            </div>
          );
        })}
      </div>

      {/* Navigation de période */}
      <form method="get" className="avail-nav panel">
        <div className="field">
          <label htmlFor="from">{t.availFrom}</label>
          <input id="from" name="from" type="date" defaultValue={from} />
        </div>
        <div className="field">
          <label htmlFor="days">{t.availDays}</label>
          <select id="days" name="days" defaultValue={String(days)}>
            {DAY_CHOICES.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
        <button className="btn btn-primary btn-sm" type="submit">{t.availShow}</button>
        <Link className="btn btn-ghost btn-ghost-dark btn-sm" href={href(addDaysIso(from, -days))}>{t.availPrev}</Link>
        <Link className="btn btn-ghost btn-ghost-dark btn-sm" href={href(today)}>{t.availToday}</Link>
        <Link className="btn btn-ghost btn-ghost-dark btn-sm" href={href(to)}>{t.availNext}</Link>
      </form>

      {/* Grille */}
      <div className="panel avail-scroll">
        <table className="avail-grid">
          <thead>
            <tr>
              <th className="avail-room-col" scope="col">{t.colRoom}</th>
              {Array.from({ length: days }, (_, i) => {
                const iso = addDaysIso(from, i);
                const l = dayLabel(iso);
                return (
                  <th key={iso} scope="col" data-today={iso === today} data-weekend={[0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay())}>
                    <span>{l.wd}</span>
                    <br />
                    {l.dm}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id}>
                <th className="avail-room-col" scope="row">
                  {name(r)}
                  <br />
                  <span className="muted">
                    {r.quantity} {r.quantity > 1 ? "ch." : "ch."}
                    {!r.active && ` · ${t.availHiddenCat}`}
                  </span>
                </th>
                {grid[r.id].map((c) => (
                  <td
                    key={c.date}
                    data-state={state(c.free, c.quantity, c.blocked, c.booked)}
                    data-today={c.date === today}
                    title={`${formatDate(c.date, lang)} — ${Math.max(c.free, 0)} ${t.availFree} ${t.availOf} ${c.quantity} · ${c.booked} ${t.availBooked} · ${c.blocked} ${t.availBlocked}`}
                  >
                    {Math.max(c.free, 0)}
                    {c.free < 0 && "!"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="avail-legend">
          <li data-state="free">{t.availLegendFree}</li>
          <li data-state="partial">{t.availLegendPartial}</li>
          <li data-state="full">{t.availLegendFull}</li>
          <li data-state="over">{t.availLegendOver}</li>
        </ul>
      </div>

      {/* Blocages */}
      <h2 style={{ fontSize: "1.5rem", marginTop: 32 }}>{t.blocksTitle}</h2>
      <p className="muted">{t.blocksLead}</p>

      {!blocksMissing && (
        <form action={addRoomBlock} className="panel form-grid">
          <div className="field">
            <label htmlFor="room_id">{t.blockCategory}</label>
            <select id="room_id" name="room_id" required>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>{name(r)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="units">{t.blockUnits}</label>
            <input id="units" name="units" type="number" min={1} defaultValue={1} required />
          </div>
          <div className="field">
            <label htmlFor="start_date">{t.blockFrom}</label>
            <input id="start_date" name="start_date" type="date" defaultValue={today} required />
          </div>
          <div className="field">
            <label htmlFor="end_date">{t.blockTo}</label>
            <input id="end_date" name="end_date" type="date" defaultValue={today} required />
          </div>
          <div className="field full">
            <label htmlFor="reason">{t.blockReason}</label>
            <input id="reason" name="reason" maxLength={200} placeholder={t.blockReasonPh} />
          </div>
          <div className="full">
            <SubmitButton className="btn btn-primary">{t.blockAdd}</SubmitButton>
          </div>
        </form>
      )}

      <div className="panel table-wrap" style={{ marginTop: 16 }}>
        {allBlocks.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{t.blockNone}</p>
        ) : (
          <table className="responsive-table">
            <thead>
              <tr>
                <th>{t.colRoom}</th>
                <th>{t.blockUnits}</th>
                <th>{t.colStay}</th>
                <th>{t.blockReason}</th>
                <th>{t.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {allBlocks.map((k) => {
                const r = roomById.get(k.room_id);
                return (
                  <tr key={k.id}>
                    <td data-label={t.colRoom}><strong>{r ? name(r) : "—"}</strong></td>
                    <td data-label={t.blockUnits}>{k.units}</td>
                    <td data-label={t.colStay}>
                      {formatDate(k.start_date, lang)}
                      {k.end_date !== k.start_date && <> → {formatDate(k.end_date, lang)}</>}
                    </td>
                    <td data-label={t.blockReason}>{k.reason ?? <span className="muted">—</span>}</td>
                    <td data-label={t.colActions}>
                      <form action={deleteRoomBlock}>
                        <input type="hidden" name="id" value={k.id} />
                        <SubmitButton className="btn btn-ghost btn-ghost-dark btn-sm">{t.blockRemove}</SubmitButton>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
