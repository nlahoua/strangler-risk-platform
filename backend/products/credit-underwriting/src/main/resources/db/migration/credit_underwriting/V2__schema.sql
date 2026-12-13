-- Core Credit Underwriting (ADR-0006): limit applications to the trade credit insurer.
create table limit_application (
    position         integer       not null,
    id               varchar(20)   primary key,
    buyer            varchar(120)  not null,
    requested_limit  numeric(16,2) not null check (requested_limit > 0),
    buyer_score      integer       not null check (buyer_score between 0 and 100),
    underwriter_note varchar(200),
    seed             boolean       not null default false
);
