-- Core Surety Bonds (ADR-0006): principals with their surety facility, and surety bonds in their lifecycle.
create table principal (
    position integer       not null,
    principal varchar(120) primary key,
    facility numeric(16,2) not null check (facility > 0),
    fee_rate numeric(5,2)  not null check (fee_rate >= 0),
    seed     boolean       not null default false
);

create table surety (
    position          integer       not null,
    id                varchar(20)   primary key,
    principal         varchar(120)  not null references principal (principal),
    type              varchar(40)   not null,
    amount            numeric(16,2) not null check (amount > 0),
    term_months       integer       not null check (term_months between 1 and 120),
    stage             varchar(20)   not null check (stage in ('Antrag', 'Prüfung', 'Policierung', 'Urkunde')),
    start_month       char(7)       not null,
    lead_time_minutes integer,
    seed              boolean       not null default false
);
