-- Shared tables of every product database (ADR-0006): event log of the simulation and simulation state.

create table activity (
    id          bigserial    primary key,
    occurred_at timestamptz  not null default now(),
    kind        varchar(40)  not null,
    title       varchar(240) not null,
    severity    varchar(8)   not null default 'INFO' check (severity in ('INFO', 'WARN', 'CRIT'))
);
create index activity_occurred_at on activity (occurred_at desc);

-- A single row: number of ticks; each product derives its simulation time from it (a restart continues)
create table simulation_state (
    id         smallint    primary key check (id = 1),
    tick       bigint      not null,
    updated_at timestamptz not null default now()
);
insert into simulation_state (id, tick) values (1, 0);
