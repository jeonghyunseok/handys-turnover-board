alter table housekeeper add column phone varchar(11);
alter table housekeeper add column company varchar(40);
update housekeeper set phone = '010' || lpad((10000000 + id)::text, 8, '0') where phone is null;
create index idx_turnover_property_room_date on turnover (property_id, room_id, business_date);
