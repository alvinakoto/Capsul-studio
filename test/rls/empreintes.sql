-- Empreintes du schéma : la même requête tourne en production (MCP execute_sql) et en local (psql).
-- Deux bases ont le même schéma si et seulement si elles produisent les mêmes lignes (kind, name, h).
-- Couvre : colonnes (ordre, type, défaut, null), contraintes, index, fonctions (texte exact, droits,
-- propriétaire), triggers, RLS, policies (public, private, storage), droits de table et de colonne,
-- commentaires, buckets, schéma private, extensions installées.
set search_path to '';
select kind, name, md5(def) as h, length(def) as len from (
  select 'colonnes' as kind, format('%I.%I', n.nspname, c.relname) as name,
    string_agg(format('%s %s %s %s %s %s', a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
      coalesce(pg_catalog.pg_get_expr(d.adbin, d.adrelid), ''), a.attidentity, a.attgenerated), ' | ' order by a.attnum) as def
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  left join pg_catalog.pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
  where n.nspname in ('public','private') and c.relkind in ('r','v','m','p')
  group by n.nspname, c.relname
  union all
  select 'table', format('%I.%I', n.nspname, c.relname),
    format('kind=%s owner=%s rls=%s force=%s comment=%s', c.relkind, pg_catalog.pg_get_userbyid(c.relowner),
      c.relrowsecurity, c.relforcerowsecurity, coalesce(pg_catalog.obj_description(c.oid, 'pg_class'), ''))
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','private') and c.relkind in ('r','v','m','p','S')
  union all
  select 'commentaire_colonne', format('%I.%I.%I', n.nspname, c.relname, a.attname), pg_catalog.col_description(c.oid, a.attnum)
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where n.nspname in ('public','private') and pg_catalog.col_description(c.oid, a.attnum) is not null
  union all
  select 'contrainte', format('%I.%I.%I', n.nspname, c.relname, k.conname),
    pg_catalog.pg_get_constraintdef(k.oid) || format(' deferrable=%s deferred=%s valid=%s', k.condeferrable, k.condeferred, k.convalidated)
  from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.conrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','private')
  union all
  select 'index', format('%I.%I', n.nspname, ic.relname), pg_catalog.pg_get_indexdef(i.indexrelid)
  from pg_catalog.pg_index i join pg_catalog.pg_class ic on ic.oid = i.indexrelid join pg_catalog.pg_namespace n on n.oid = ic.relnamespace
  where n.nspname in ('public','private')
  union all
  select 'fonction', format('%I.%I(%s)', n.nspname, p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid)),
    pg_catalog.pg_get_functiondef(p.oid) || ' owner=' || pg_catalog.pg_get_userbyid(p.proowner) || ' acl=' ||
    coalesce((select string_agg(case when x.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.grantee) end || ':' || x.privilege_type, ','
                order by case when x.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.grantee) end, x.privilege_type)
              from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) x where x.grantee <> p.proowner), '')
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public','private')
  union all
  select 'trigger', format('%I.%I.%I', n.nspname, c.relname, t.tgname), pg_catalog.pg_get_triggerdef(t.oid) || ' enabled=' || t.tgenabled::text
  from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid = t.tgrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where not t.tgisinternal and (n.nspname in ('public','private') or t.tgname = 'on_auth_user_created')
  union all
  select 'policy', format('%I.%I.%I', schemaname, tablename, policyname),
    format('roles=%s cmd=%s permissive=%s using=%s check=%s', array_to_string(roles, ','), cmd, permissive,
      coalesce(qual, '-'), coalesce(with_check, '-'))
  from pg_catalog.pg_policies where schemaname in ('public','private','storage')
  union all
  select 'droits_table', format('%I.%I', n.nspname, c.relname),
    coalesce((select string_agg(case when x.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.grantee) end || ':' || x.privilege_type, ','
                order by case when x.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.grantee) end, x.privilege_type)
              from pg_catalog.aclexplode(coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))) x where x.grantee <> c.relowner), '')
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public','private') and c.relkind in ('r','v','m','p','S')
  union all
  select 'droits_colonne', format('%I.%I.%I', n.nspname, c.relname, a.attname),
    (select string_agg(pg_catalog.pg_get_userbyid(x.grantee) || ':' || x.privilege_type, ',' order by pg_catalog.pg_get_userbyid(x.grantee), x.privilege_type)
       from pg_catalog.aclexplode(a.attacl) x)
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null
  where n.nspname in ('public','private')
  union all
  select 'schema', n.nspname, 'owner=' || pg_catalog.pg_get_userbyid(n.nspowner) || ' acl=' ||
    coalesce((select string_agg(case when x.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.grantee) end || ':' || x.privilege_type, ','
                order by case when x.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(x.grantee) end, x.privilege_type)
              from pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) x where x.grantee <> n.nspowner), '')
  from pg_catalog.pg_namespace n where n.nspname in ('public','private')
  union all
  select 'bucket', b.id, format('name=%s public=%s size=%s mime=%s', b.name, b.public, b.file_size_limit, b.allowed_mime_types)
  from storage.buckets b
  union all
  select 'extension', e.extname, e.extnamespace::regnamespace::text
  from pg_catalog.pg_extension e
) s
order by kind, name;
