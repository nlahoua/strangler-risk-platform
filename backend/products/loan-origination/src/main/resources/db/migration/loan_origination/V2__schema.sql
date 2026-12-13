-- Core Loan Origination (ADR-0006): applications of the STP pipeline; manual_result = result of the case handling.
create table application (
    position         integer       not null,
    request_id       varchar(20)   primary key,
    product          varchar(20)   not null check (product in ('Kredit', 'Leasing', 'Factoring')),
    amount           numeric(16,2) not null check (amount > 0),
    rating           char(1)       not null check (rating in ('A', 'B', 'C')),
    collateral_ratio numeric(6,4)  not null check (collateral_ratio between 0 and 1),
    manual_result    varchar(8)    check (manual_result in ('APPROVE', 'DECLINE')),
    seed             boolean       not null default false
);
