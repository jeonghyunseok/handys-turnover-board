alter table housekeeper add column code varchar(20);
update housekeeper set code = 'HK' || lpad(id::text, 4, '0');
alter table housekeeper alter column code set not null;
alter table housekeeper add constraint uk_housekeeper_code unique (code);
alter table housekeeper drop constraint housekeeper_property_id_name_key;

alter table turnover add column assignee_code varchar(20);
update turnover t
set assignee_code = h.code
from housekeeper h
where h.property_id = t.property_id and h.name = t.assignee;
alter table turnover drop column assignee;
