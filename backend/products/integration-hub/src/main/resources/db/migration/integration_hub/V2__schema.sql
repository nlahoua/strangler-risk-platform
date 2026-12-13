-- Core Integration Hub (ADR-0006): connectors with current operational values and credit bureau requests from the customer ERP.
create table connector (
    position         integer      not null,
    id               varchar(10)  primary key,
    name             varchar(120) not null,
    type             varchar(20)  not null check (type in ('ERP', 'AUSKUNFTEI', 'VERSICHERER', 'BROKER')),
    protocol         varchar(20)  not null,
    messages_per_day bigint       not null check (messages_per_day >= 0),
    error_rate       numeric(6,4) not null check (error_rate between 0 and 1),
    p95_ms           integer      not null check (p95_ms >= 0),
    seed             boolean      not null default false
);

create table agency_request (
    id        bigserial     primary key,
    debtor_no varchar(20)   not null,
    name      varchar(120)  not null,
    amount    numeric(16,2) not null check (amount >= 0),
    provider  varchar(40)   not null,
    seed      boolean       not null default false
);
