-- Default Risk AI (ADR-0006): companies and payment experiences per week (running week: 35 = CW 35/2026, 53 = CW 1/2027).
create table company (
    position integer      not null,
    name     varchar(120) primary key
);

create table payment_experience (
    company       varchar(120) not null references company (name),
    week          integer      not null,
    days_past_due numeric(6,1) not null check (days_past_due between 0 and 365),
    cancellations integer      not null check (cancellations between 0 and 50),
    late_ratio    numeric(4,2) not null check (late_ratio between 0 and 1),
    seed          boolean      not null default false,
    primary key (company, week)
);
