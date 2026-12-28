alter table payroll add column if not exists auto boolean not null default true; notify pgrst, 'reload schema';
