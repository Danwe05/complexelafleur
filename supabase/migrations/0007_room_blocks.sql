-- 0007 — Chambres indisponibles (maintenance, usage interne, réservation par téléphone…).
-- A exécuter dans Supabase : SQL Editor > New query > coller > Run. Peut être relancé sans risque.
--
-- Un « blocage » retire N chambres d'une catégorie pour une période (dates incluses).
-- Les blocages sont pris en compte par room_availability(), donc par le site public
-- (recherche, création de réservation, paiement tardif) comme par l'espace de gestion.

create table if not exists public.room_blocks (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  start_date date not null,
  end_date date not null,            -- dernière nuit indisponible (incluse)
  units int not null default 1 check (units > 0),
  reason text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists room_blocks_room_dates on public.room_blocks (room_id, start_date, end_date);

alter table public.room_blocks enable row level security;
-- Aucune policy : seul le serveur (service_role) y accède.

create or replace function public.room_availability(p_in date, p_out date)
returns table (room_id uuid, remaining int)
language sql stable security definer set search_path = public as $$
  select r.id,
         greatest(r.quantity - coalesce(max(n.taken), 0), 0)::int
  from rooms r
  left join lateral (
    select
      (select count(b.id)
         from bookings b
        where b.room_id = r.id
          and b.check_in <= d::date and b.check_out > d::date
          and (b.status in ('pending', 'confirmed')
               or (b.status = 'awaiting_payment' and b.hold_expires_at > now())))
      +
      (select coalesce(sum(k.units), 0)
         from room_blocks k
        where k.room_id = r.id
          and k.start_date <= d::date and k.end_date >= d::date) as taken
    from generate_series(p_in, p_out - 1, interval '1 day') d
  ) n on true
  where r.active
  group by r.id, r.quantity;
$$;

revoke all on function public.room_availability from public, anon, authenticated;
grant execute on function public.room_availability to service_role;
