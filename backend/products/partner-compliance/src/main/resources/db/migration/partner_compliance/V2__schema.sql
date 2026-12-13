-- Partner Screening (ADR-0006): fictitious sanctions and PEP list, and monitored business partners.
-- seed = part of the seed data (never deleted by the simulation); position = display order.

create table watchlist_entry (
    position  integer      not null,
    name      varchar(120) primary key,
    list_type varchar(12)  not null check (list_type in ('PEP', 'SANCTIONS', 'WATCHLIST')),
    seed      boolean      not null default false,
    added_at  timestamptz  not null default now()
);

create table partner (
    position     integer      not null,
    name         varchar(120) primary key,
    country      char(2)      not null,
    sector       varchar(60)  not null,
    review       varchar(12)  check (review in ('CLEARED', 'CONFIRMED')),
    seed         boolean      not null default false,
    onboarded_at timestamptz  not null default now()
);
