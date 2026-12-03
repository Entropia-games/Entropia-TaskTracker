-- Add checklist (jsonb) to issues
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'issues' and column_name = 'checklist') then
    alter table public.issues add column checklist jsonb not null default '{}'::jsonb;
  end if;
end;
$$;
