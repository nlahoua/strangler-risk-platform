-- Multi-Insurer Desk (ADR-0006): trade credit insurers with underwriting capacity, and customers with their required limit.
create table insurer (
    position integer       not null,
    insurer  varchar(60)   primary key,
    capacity numeric(16,2) not null check (capacity >= 0),
    seed     boolean       not null default false
);

create table customer (
    position       integer       not null,
    customer       varchar(120)  primary key,
    required_limit numeric(16,2) not null check (required_limit > 0),
    seed           boolean       not null default false
);
