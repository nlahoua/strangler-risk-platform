-- Core Trade Credit (ADR-0006): debtors with the sum of their open items, and the postings of the simulation.
create table debtor (
    position     integer       not null,
    customer     varchar(120)  primary key,
    industry     varchar(60)   not null,
    revenue      numeric(16,2) not null check (revenue >= 0),
    score        integer       not null check (score between 0 and 100),
    days_overdue integer       not null check (days_overdue between 0 and 365),
    exposure     numeric(16,2) not null check (exposure >= 0),
    seed         boolean       not null default false
);

create table posting (
    id       bigserial     primary key,
    day      bigint        not null,
    customer varchar(120)  not null references debtor (customer),
    kind     varchar(10)   not null check (kind in ('INVOICE', 'PAYMENT')),
    amount   numeric(16,2) not null check (amount >= 0)
);
