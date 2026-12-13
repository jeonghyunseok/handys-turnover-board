alter table turnover_event add column source varchar(20) not null default 'MANUAL';
alter table turnover_event add column note varchar(200);
create index idx_turnover_event_time on turnover_event (occurred_at);
