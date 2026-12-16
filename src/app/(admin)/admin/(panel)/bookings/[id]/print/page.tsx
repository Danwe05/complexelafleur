import Link from "next/link";
import { notFound } from "next/navigation";
import { serviceClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminDict } from "@/lib/admin-i18n";
import { getSettings } from "@/lib/data";
import { formatDate, formatFcfa } from "@/lib/format";
import { PrintButton } from "@/components/PrintButton";
import type { Booking, Locale } from "@/lib/types";

// Fiche remise au client : rédigée dans la langue choisie par le client lors de la réservation.
const L = {
  fr: {
    title: "Fiche de réservation",
    ref: "Référence",
    status: "Statut",
    guest: "Client",
    phone: "Téléphone",
    email: "E-mail",
    stay: "Séjour",
    room: "Chambre",
    arrival: "Arrivée",
    departure: "Départ",
    from: "à partir de",
    before: "avant",
    nights: "nuit(s)",
    guests: "personne(s)",
    amounts: "Montants",
    total: "Total du séjour",
    deposit: "Acompte",
    paid: "payé",
    unpaid: "non réglé",
    balance: "Reste à payer à l'arrivée",
    notes: "Demandes particulières",
    policy: "Conditions d'annulation",
    issued: "Édité le",
    signHotel: "Cachet et signature de la réception",
    signGuest: "Signature du client",
    status_: {
      awaiting_payment: "En attente de paiement",
      pending: "À valider",
      confirmed: "Confirmée",
      declined: "Refusée",
      cancelled: "Annulée",
      expired: "Expirée",
    } as Record<string, string>,
  },
  en: {
    title: "Booking confirmation sheet",
    ref: "Reference",
    status: "Status",
    guest: "Guest",
    phone: "Phone",
    email: "Email",
    stay: "Stay",
    room: "Room",
    arrival: "Check-in",
    departure: "Check-out",
    from: "from",
    before: "before",
    nights: "night(s)",
    guests: "guest(s)",
    amounts: "Amounts",
    total: "Stay total",
    deposit: "Deposit",
    paid: "paid",
    unpaid: "not paid",
    balance: "Balance due on arrival",
    notes: "Special requests",
    policy: "Cancellation policy",
    issued: "Issued on",
    signHotel: "Reception stamp and signature",
    signGuest: "Guest signature",
    status_: {
      awaiting_payment: "Awaiting payment",
      pending: "Pending approval",
      confirmed: "Confirmed",
      declined: "Declined",
      cancelled: "Cancelled",
      expired: "Expired",
    } as Record<string, string>,
  },
};

export default async function PrintBookingPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { t } = await getAdminDict();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const db = serviceClient();
  const { data } = await db.from("bookings").select("*, rooms(name_fr, name_en)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const b = data as Booking & { rooms: { name_fr: string; name_en: string } | null };
  const settings = await getSettings();

  const loc: Locale = b.locale === "en" ? "en" : "fr";
  const x = L[loc];
  const roomName = (loc === "en" ? b.rooms?.name_en : b.rooms?.name_fr) || b.rooms?.name_fr || "";
  const depositPaid = b.payment_status === "paid";
  const balance = b.total_amount - (depositPaid ? b.deposit_amount : 0);
  const policy = (loc === "en" ? settings.cancellation_policy_en : settings.cancellation_policy_fr) || "";
  const issued = new Intl.DateTimeFormat(loc === "fr" ? "fr-FR" : "en-GB", { dateStyle: "long", timeZone: "Africa/Douala" }).format(new Date());
  const phones = [settings.phone, settings.phone2, settings.phone3].filter(Boolean).join(" · ");

  return (
    <>
      <div className="no-print print-toolbar">
        <Link href="/admin" className="btn btn-ghost btn-ghost-dark">{t.printBack}</Link>
        <PrintButton label={t.printBtn} />
      </div>

      <article className="print-sheet">
        <header className="print-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/logo.png" alt="" height={64} style={{ height: 64, width: "auto" }} />
          <div>
            <strong>{settings.hotel_name}</strong>
            <div>{settings.address}</div>
            <div>{phones}</div>
            <div>{settings.email}</div>
          </div>
        </header>

        <h1>{x.title}</h1>

        <div className="print-ref">
          <div>
            <span>{x.ref}</span>
            <strong>{b.reference}</strong>
          </div>
          <div>
            <span>{x.status}</span>
            <strong>{x.status_[b.status] ?? b.status}</strong>
          </div>
        </div>

        <h2>{x.guest}</h2>
        <dl className="print-dl">
          <div><dt>{x.guest}</dt><dd>{b.guest_name}</dd></div>
          <div><dt>{x.phone}</dt><dd>{b.guest_phone}</dd></div>
          {b.guest_email && <div><dt>{x.email}</dt><dd>{b.guest_email}</dd></div>}
        </dl>

        <h2>{x.stay}</h2>
        <dl className="print-dl">
          <div><dt>{x.room}</dt><dd>{roomName}</dd></div>
          <div><dt>{x.arrival}</dt><dd>{formatDate(b.check_in, loc)} ({x.from} {settings.checkin_time})</dd></div>
          <div><dt>{x.departure}</dt><dd>{formatDate(b.check_out, loc)} ({x.before} {settings.checkout_time})</dd></div>
          <div><dt>{x.nights}</dt><dd>{b.nights}</dd></div>
          <div><dt>{x.guests}</dt><dd>{b.guests}</dd></div>
        </dl>

        <h2>{x.amounts}</h2>
        <dl className="print-dl">
          <div><dt>{x.total}</dt><dd>{formatFcfa(b.total_amount, loc)}</dd></div>
          {b.deposit_amount > 0 && (
            <div>
              <dt>{x.deposit}</dt>
              <dd>{formatFcfa(b.deposit_amount, loc)} — {depositPaid ? x.paid : x.unpaid}</dd>
            </div>
          )}
          <div><dt>{x.balance}</dt><dd><strong>{formatFcfa(balance, loc)}</strong></dd></div>
        </dl>

        {b.notes && (
          <>
            <h2>{x.notes}</h2>
            <p>{b.notes}</p>
          </>
        )}

        {policy && (
          <>
            <h2>{x.policy}</h2>
            <p className="print-small">{policy}</p>
          </>
        )}

        <div className="print-sign">
          <div>{x.signHotel}</div>
          <div>{x.signGuest}</div>
        </div>
        <p className="print-small print-issued">{x.issued} {issued}</p>
      </article>
    </>
  );
}
