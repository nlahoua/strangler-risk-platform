-- Core POS Credit (ADR-0006): sites with limit and open items at the start of the day, POS requests of the business day.
create table site (
    position     integer       not null,
    site         varchar(120)  primary key,
    customer     varchar(120)  not null,
    credit_limit numeric(14,2) not null check (credit_limit > 0),
    opening_used numeric(14,2) not null check (opening_used >= 0),
    seed         boolean       not null default false
);

create table pos_request (
    id          bigserial     primary key,
    hour        integer       not null check (hour between 0 and 23),
    site        varchar(120)  not null references site (site),
    amount      numeric(14,2) not null check (amount > 0),
    approved    boolean       not null,
    response_ms integer       not null check (response_ms >= 0)
);
