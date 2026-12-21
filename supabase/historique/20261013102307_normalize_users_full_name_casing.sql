-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.
-- Données personnelles retirées de cette copie : chaque adresse électronique est remplacée par <adresse retirée>
-- et chaque nom complet par <nom retiré>. Les cinq mises à jour visaient, dans l'ordre, Florian, Eloïse, Jules,
-- Lucas et Quentin ; le commentaire final parle des deux comptes d'Alvin. Le texte enregistré se terminait par
-- ce commentaire : le point-virgule seul sur la dernière ligne a été ajouté à la copie.

update public.users set full_name = '<nom retiré>' where email = '<adresse retirée>';
update public.users set full_name = '<nom retiré>' where email = '<adresse retirée>';
update public.users set full_name = '<nom retiré>' where email = '<adresse retirée>';
update public.users set full_name = '<nom retiré>' where email = '<adresse retirée>';
update public.users set full_name = '<nom retiré>' where email = '<adresse retirée>';
-- <nom retiré> (les 2 comptes) est déjà au format "Prénom NOM", inchangé.
;
