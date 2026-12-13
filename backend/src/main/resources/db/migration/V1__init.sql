-- 지점
create table property (
    id          bigserial primary key,
    code        varchar(40)  not null unique,
    name        varchar(100) not null,
    timezone    varchar(40)  not null default 'Asia/Seoul'
);

-- 객실
create table room (
    id          bigserial primary key,
    property_id bigint      not null references property (id),
    number      varchar(20) not null,
    room_type   varchar(20) not null,
    floor       int         not null,
    unique (property_id, number)
);

-- 하우스키퍼
create table housekeeper (
    id          bigserial primary key,
    property_id bigint      not null references property (id),
    name        varchar(50) not null,
    unique (property_id, name)
);

-- PMS 에서 적재된 예약 (external_id 기준 upsert)
create table reservation (
    id           bigserial primary key,
    external_id  varchar(64)  not null unique,
    property_id  bigint       not null references property (id),
    room_id      bigint       not null references room (id),
    channel      varchar(20)  not null,
    guest_name   varchar(100) not null,
    check_in_at  timestamptz  not null,
    check_out_at timestamptz  not null,
    status       varchar(20)  not null,
    version      bigint       not null default 0,
    constraint chk_reservation_period check (check_in_at < check_out_at)
);
create index idx_reservation_room_period on reservation (room_id, check_in_at, check_out_at) where status = 'CONFIRMED';
create index idx_reservation_property_checkout on reservation (property_id, check_out_at) where status = 'CONFIRMED';

-- 객실 턴오버: outbound 예약 1건당 1개
create table turnover (
    id                      bigserial primary key,
    property_id             bigint      not null references property (id),
    room_id                 bigint      not null references room (id),
    outbound_reservation_id bigint      not null unique references reservation (id),
    business_date           date        not null,
    status                  varchar(20) not null,
    assignee                varchar(50),
    checked_out_at          timestamptz,
    cleaning_started_at     timestamptz,
    cleaning_finished_at    timestamptz,
    ready_at                timestamptz,
    blocked_reason          varchar(500),
    inspection_reject_count int         not null default 0,
    first_at_risk_at        timestamptz,
    first_critical_at       timestamptz,
    deadline_at_ready       timestamptz,
    version                 bigint      not null default 0
);
create index idx_turnover_property_date on turnover (property_id, business_date);
create index idx_turnover_active on turnover (business_date) where status <> 'READY';

-- 턴오버 이력 (append-only)
create table turnover_event (
    id          bigserial primary key,
    turnover_id bigint      not null references turnover (id),
    type        varchar(20) not null,
    action      varchar(30),
    from_status varchar(20),
    to_status   varchar(20),
    actor       varchar(50) not null,
    message     varchar(1000),
    occurred_at timestamptz not null
);
create index idx_turnover_event_turnover on turnover_event (turnover_id, occurred_at);
