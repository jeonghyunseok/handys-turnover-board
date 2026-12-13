delete from turnover_event where type <> 'TRANSITION'
    or action in ('PASS_INSPECTION', 'REJECT_INSPECTION', 'REPORT_ISSUE', 'RESOLVE_ISSUE');
update turnover_event set to_status = 'READY' where action = 'FINISH_CLEANING';
alter table turnover_event drop column type;
alter table turnover_event drop column message;
alter table turnover_event alter column action set not null;
alter table turnover_event alter column from_status set not null;
alter table turnover_event alter column to_status set not null;

update turnover set status = 'READY', ready_at = coalesce(ready_at, cleaning_finished_at) where status = 'INSPECTING';
update turnover set status = 'DIRTY', cleaning_started_at = null where status = 'BLOCKED';
alter table turnover drop column cleaning_finished_at;
alter table turnover drop column blocked_reason;
alter table turnover drop column inspection_reject_count;
alter table turnover drop column first_at_risk_at;
alter table turnover drop column first_critical_at;
