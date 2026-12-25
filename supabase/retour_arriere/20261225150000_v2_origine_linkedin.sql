-- Annulation de la migration v2_origine_linkedin. À appliquer par apply_migration sous le nom annulation_origine_linkedin.
-- Ce fichier porte la version de la migration qu'il annule ; il la suit quand elle prend sa version de production (git mv,
-- voir le README de ce dossier, section 19).
--
-- Indépendante des autres annulations ; avant annulation_squelette, qui supprime la table.
-- Ce qui est perdu : rien. Garde-fou : elle refuse, sans rien changer, tant qu'un client a l'origine « linkedin ».
-- Application d'abord : l'écran doit ne plus proposer LinkedIn, sinon le choisir est refusé par la base.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

do $$
declare
  v_nb int;
begin
  if not exists (select 1 from pg_catalog.pg_constraint c
                  where c.conrelid = pg_catalog.to_regclass('public.clients') and c.conname = 'clients_origine_check'
                    and pg_catalog.pg_get_constraintdef(c.oid) like '%linkedin%') then
    raise exception 'annulation_origine_linkedin refusée : « linkedin » n''est pas parmi les origines (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  select pg_catalog.count(*) into v_nb from public.clients where origine = 'linkedin';
  if v_nb > 0 then
    raise exception 'annulation_origine_linkedin refusée : % client(s) ont l''origine LinkedIn. Leur en donner une autre d''abord. Rien n''a été changé.', v_nb;
  end if;
end $$;

alter table public.clients drop constraint clients_origine_check;
alter table public.clients add constraint clients_origine_check check (origine in ('site', 'publicite', 'recommandation_client',
    'partenaire', 'reseaux_sociaux', 'reseau_equipe', 'autre', 'inconnue'));
