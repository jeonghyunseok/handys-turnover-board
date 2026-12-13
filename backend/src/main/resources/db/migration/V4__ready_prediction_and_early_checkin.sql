alter table turnover add column predicted_ready_at_checkout timestamptz;

create table early_checkin_inquiry (
    id                 bigserial primary key,
    reservation_id     bigint       not null references reservation (id),
    property_id        bigint       not null references property (id),
    asked_at           timestamptz  not null,
    requested_at       timestamptz  not null,
    answer             varchar(20)  not null,
    offered_at         timestamptz,
    predicted_ready_at timestamptz,
    handled_by         varchar(20)  not null
);
create index idx_inquiry_property_asked on early_checkin_inquiry (property_id, asked_at);
