-- 13. Surfaces multiples d'une fiche (migration surfaces_multiples) : les deux colonnes, leurs contraintes (mêmes
-- règles que lib/data/surfaces.ts) et leurs droits (ceux de la fiche).
-- Jeu de test : fiche_quentin (Quentin), fiche_eloise (Eloïse) ; Quentin ne touche pas à la fiche d'Eloïse.
begin;
set local client_min_messages = warning;
select plan(37);

-- 1. Les colonnes ------------------------------------------------------------------------------------------------
select has_column('public', 'projects', 'surface_type', 'projects.surface_type existe');
select col_type_is('public', 'projects', 'surface_type', 'text', 'surface_type est un texte');
select col_is_null('public', 'projects', 'surface_type', 'surface_type est facultatif');
select col_hasnt_default('public', 'projects', 'surface_type', 'surface_type sans valeur par défaut : le type des fiches existantes reste vide');
select has_column('public', 'projects', 'surfaces', 'projects.surfaces existe');
select col_type_is('public', 'projects', 'surfaces', 'jsonb', 'surfaces est un jsonb');
select col_not_null('public', 'projects', 'surfaces', 'surfaces est toujours renseigné');
select col_default_is('public', 'projects', 'surfaces', '[]', 'surfaces vaut une liste vide par défaut');
select is(tests.valeur($$select count(*) from public.projects where surface_type is null and surfaces = '[]'::jsonb$$), '4',
  'Les 4 fiches existantes : aucun type, aucune surface en plus');

-- 2. Droits : ceux de la fiche -----------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.projects set surface_type = 'carrez',
    surfaces = '[{"type": "au_sol", "m2": 61.5}, {"type": "balcon", "m2": 6}, {"type": "autre", "m2": 12, "libelle": "Cour intérieure"}]'
  where id = tests.id('fiche_quentin')$$), '1',
  'Quentin enregistre le type et les surfaces de sa fiche');
select is(tests.executer($$update public.projects set surfaces = '[{"type": "cave", "m2": 8}]' where id = tests.id('fiche_eloise')$$), '0',
  'Quentin ne touche pas aux surfaces de la fiche d''Eloïse');
select tests.revenir();
select is(tests.valeur($$select surfaces->2->>'libelle' from public.projects where id = tests.id('fiche_quentin')$$), 'Cour intérieure',
  'Les surfaces se relisent telles qu''enregistrées');
select is(tests.valeur($$select surfaces::text from public.projects where id = tests.id('fiche_eloise')$$), '[]',
  'La fiche d''Eloïse est restée sans surface en plus');

-- 3. Ce que la base accepte --------------------------------------------------------------------------------------
select is(tests.executer($$update public.projects set surface_type = 'habitable' where id = tests.id('fiche_alvin')$$), '1',
  'Type habitable accepté');
select is(tests.executer($$update public.projects set surface_type = null, surfaces = '[]' where id = tests.id('fiche_alvin')$$), '1',
  'Type vide et liste vide acceptés');
select is(tests.executer($$update public.projects set surfaces = '[{"type": "carrez", "m2": 45}, {"type": "terrain", "m2": 99999.9},
    {"type": "parking", "m2": 12.5}, {"type": "combles", "m2": 20}, {"type": "autre", "m2": 3, "libelle": "Débarras sous l’escalier"}]'
  where id = tests.id('fiche_alvin')$$), '1',
  '5 surfaces, 99 999,9 m² et un nom de 24 caractères acceptés');

-- 4. Ce que la base refuse (contraintes projects_surface_type_check et projects_surfaces_check) -------------------
select matches(tests.executer($$update public.projects set surface_type = 'au_sol' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Type principal « au_sol » refusé (habitable ou carrez seulement)');
select matches(tests.executer($$update public.projects set surface_type = '' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Type principal vide (texte) refusé : vide = null');
select matches(tests.executer($$update public.projects set surfaces = null where id = tests.id('fiche_alvin')$$), '^erreur 23502',
  'Liste absente refusée');
select matches(tests.executer($$update public.projects set surfaces = '{}' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Objet au lieu d''une liste refusé');
select matches(tests.executer($$update public.projects set surfaces = '"balcon"' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Texte au lieu d''une liste refusé');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "carrez", "m2": 45}, {"type": "au_sol", "m2": 50},
    {"type": "balcon", "m2": 4}, {"type": "cave", "m2": 6}, {"type": "parking", "m2": 12}, {"type": "jardin", "m2": 80}]'
  where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Plus de 5 surfaces refusé');
select matches(tests.executer($$update public.projects set surfaces = '[12]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Entrée qui n''est pas un objet refusée');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "piscine", "m2": 32}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Type inconnu refusé');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "Balcon", "m2": 4}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Type en majuscule refusé (codes exacts)');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": 5, "m2": 4}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Type qui n''est pas un texte refusé');
select matches(tests.executer($$update public.projects set surfaces = '[{"m2": 4}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Entrée sans type refusée');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "cave"}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Entrée sans surface refusée');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "cave", "m2": "8"}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Surface en texte refusée');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "cave", "m2": 0}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Surface nulle refusée');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "cave", "m2": -8}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Surface négative refusée');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "terrain", "m2": 100000}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Surface de 100 000 m² refusée (comme surface_m2)');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "autre", "m2": 3, "libelle": "Débarras sous l’escalier."}]'
  where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Nom de 25 caractères refusé');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "autre", "m2": 3, "libelle": ""}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Nom vide refusé (pas de nom = pas de clé)');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "autre", "m2": 3, "libelle": "Cour\nPuits"}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Nom sur deux lignes refusé');
select matches(tests.executer($$update public.projects set surfaces = '[{"type": "autre", "m2": 3, "libelle": 12}]' where id = tests.id('fiche_alvin')$$), '^erreur 23514',
  'Nom qui n''est pas un texte refusé');
select is(tests.valeur($$select jsonb_array_length(surfaces)::text from public.projects where id = tests.id('fiche_alvin')$$), '5',
  'Après les refus, la fiche garde ses 5 surfaces');

select * from finish();
rollback;
