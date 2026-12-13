insert into room (property_id, number, room_type, floor)
select p.id, '2' || lpad(n::text, 2, '0'), case when n = 4 then 'DOUBLE' else 'STUDIO' end, 2
from property p
cross join generate_series(1, 4) as n
where p.code = 'GANGNAM';

insert into room (property_id, number, room_type, floor)
select p.id, f::text || lpad(n::text, 2, '0'), case when n = 6 then 'DOUBLE' else 'STUDIO' end, f
from property p
cross join generate_series(3, 7) as f
cross join generate_series(5, 6) as n
where p.code = 'GANGNAM';

insert into housekeeper (property_id, name)
select p.id, h.name
from property p
cross join (values ('오수아'), ('정태윤')) as h(name)
where p.code = 'GANGNAM';
