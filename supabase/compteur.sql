-- Compteur anonyme (migration compteur_anonyme_parties, appliquée le 01/01/2027) :
-- seulement des totaux par jour et par jeu, jamais une ligne par partie ni par personne.
create table public.compteur_parties (
  appli text not null check (appli in ('flechettes')),
  jour date not null default current_date,
  jeu text not null check (length(jeu) between 1 and 20),
  parties integer not null default 0 check (parties >= 0),
  flechettes bigint not null default 0 check (flechettes >= 0),
  primary key (appli, jour, jeu)
);
comment on table public.compteur_parties is 'Totaux anonymes affichés sur le site. Accès uniquement par compter_partie et totaux_parties.';
alter table public.compteur_parties enable row level security;
revoke all on public.compteur_parties from anon, authenticated;

-- Au-delà de 5000 parties par jour, on ignore : un robot ne peut pas gonfler le total sans limite.
create function public.compter_partie(p_jeu text, p_flechettes integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_jeu is null or p_jeu not in ('301','501','701','x01','cricket','killer','shanghai','baseball','moitie','gotcha','golf','atc','countup','finish','secteur','bobs','cent21')
     or p_flechettes is null or p_flechettes < 1 or p_flechettes > 3000 then
    return;
  end if;
  if (select coalesce(sum(c.parties), 0) from public.compteur_parties c where c.appli = 'flechettes' and c.jour = current_date) >= 5000 then
    return;
  end if;
  insert into public.compteur_parties as c (appli, jour, jeu, parties, flechettes)
  values ('flechettes', current_date, p_jeu, 1, p_flechettes)
  on conflict (appli, jour, jeu) do update set parties = c.parties + 1, flechettes = c.flechettes + excluded.flechettes;
end $$;

-- Rien n'est donné avant 500 parties : le site n'affiche alors aucun chiffre.
create function public.totaux_parties() returns json
language sql stable security definer set search_path = '' as $$
  select case when coalesce(sum(t.parties), 0) >= 500 then json_build_object(
    'parties', sum(t.parties), 'flechettes', sum(t.flechettes),
    'jeu', (array_agg(t.jeu order by t.parties desc, t.jeu))[1]) end
  from (select c.jeu, sum(c.parties) parties, sum(c.flechettes) flechettes
        from public.compteur_parties c where c.appli = 'flechettes' group by c.jeu) t
$$;
revoke all on function public.compter_partie(text, integer), public.totaux_parties() from public;
grant execute on function public.compter_partie(text, integer), public.totaux_parties() to anon, authenticated;
