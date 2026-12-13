insert into property (code, name) values
    ('GANGNAM', '어반스테이 강남'),
    ('JEJU', '르컬렉티브 제주');

insert into room (property_id, number, room_type, floor)
select p.id, f::text || lpad(n::text, 2, '0'),
       case when f = 8 then 'PENTHOUSE' when n = 4 then 'DOUBLE' else 'STUDIO' end,
       f
from property p
cross join generate_series(3, 8) as f
cross join generate_series(1, 4) as n
where p.code = 'GANGNAM' and not (f = 8 and n > 2);

insert into room (property_id, number, room_type, floor)
select p.id, f::text || lpad(n::text, 2, '0'), 'FAMILY', f
from property p
cross join generate_series(1, 2) as f
cross join generate_series(1, 4) as n
where p.code = 'JEJU';

insert into housekeeper (property_id, name)
select p.id, h.name
from property p
cross join (values ('김하늘'), ('이도윤'), ('박서연'), ('최민준')) as h(name)
where p.code = 'GANGNAM';

insert into housekeeper (property_id, name)
select p.id, h.name
from property p
cross join (values ('정유나'), ('한지호')) as h(name)
where p.code = 'JEJU';
