-- Statement Analytics (ADR-0006): latest analyzed annual financial statement per company (HGB, amounts in €).
create table financial_statement (
    position           integer       not null,
    company            varchar(120)  primary key,
    industry           varchar(60)   not null,
    fiscal_year        integer       not null,
    equity             numeric(18,2) not null,
    total_assets       numeric(18,2) not null check (total_assets > 0),
    ebit               numeric(18,2) not null,
    interest           numeric(18,2) not null check (interest >= 0),
    current_assets     numeric(18,2) not null check (current_assets >= 0),
    current_liab       numeric(18,2) not null check (current_liab >= 0),
    processing_minutes integer       not null check (processing_minutes >= 0),
    seed               boolean       not null default false,
    check (equity <= total_assets and current_assets <= total_assets)
);
