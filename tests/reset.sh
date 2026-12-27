#!/bin/sh
# Zet de lokale testdatabase opnieuw op
psql -q postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -c "drop schema if exists quiz cascade; do \$\$ declare f record; begin for f in select oid::regprocedure s from pg_proc where pronamespace='public'::regnamespace and (proname like 'quiz\_%' or proname like 'regie\_%') loop execute 'drop function '||f.s; end loop; end \$\$; drop policy if exists \"quiz seintjes ontvangen\" on realtime.messages;" -f supabase/migrations/20261227150000_quiz.sql -c "notify pgrst, 'reload schema'" && sleep 2
