alter table organization add column if not exists contact_email text default '';
alter table organization add column if not exists phone text default '';
alter table organization add column if not exists verification_status text default 'PENDING';
alter table organization add column if not exists verification_notes text default '';
alter table organization add column if not exists verified_by text;
alter table organization add column if not exists verified_at timestamptz;
alter table organization add column if not exists sales_paused boolean default false;
alter table organization add column if not exists created_at timestamptz default now();
update organization set verification_status='VERIFIED' where verified=true and verification_status='PENDING';

create table if not exists invitation(
  id text primary key,
  org text not null references organization,
  email text not null,
  role text not null check(role in ('manager','finance','door')),
  code text unique not null,
  invited_by text not null,
  expires_at timestamptz not null,
  accepted_by text,
  accepted_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists invitation_org_idx on invitation(org, email);

create table if not exists venue(
  id text primary key,
  org text not null references organization,
  name text not null,
  area text not null,
  address text default '',
  created_at timestamptz default now()
);

create table if not exists venue_layout_version(
  version text primary key,
  venue_id text not null references venue,
  org text not null references organization,
  verified boolean default false,
  stage jsonb not null,
  seats jsonb not null,
  created_by text,
  created_at timestamptz default now()
);

alter table performance add column if not exists venue_id text;
alter table performance add column if not exists layout_version text;
alter table performance add column if not exists sale_starts_at timestamptz;
alter table performance add column if not exists sale_ends_at timestamptz;
alter table performance add column if not exists max_per_order int default 6;
alter table performance add column if not exists fee_bps int default 0;
alter table performance add column if not exists tax_bps int default 0;
alter table performance add column if not exists reschedule_note text default '';
alter table performance add column if not exists updated_at timestamptz default now();

create table if not exists event_revision(
  id bigserial primary key,
  event text not null references performance,
  rev int not null,
  actor text not null,
  snapshot jsonb not null,
  change_summary text default '',
  created_at timestamptz default now()
);
create index if not exists event_revision_idx on event_revision(event, rev);

alter table sale add column if not exists buyer_email text default '';
alter table sale add column if not exists buyer_name text default '';
alter table sale add column if not exists subtotal int default 0;
alter table sale add column if not exists platform_fee int default 0;
alter table sale add column if not exists tax int default 0;
alter table sale add column if not exists payment_status text default 'PENDING';
alter table sale add column if not exists provider_payment_id text;
alter table sale add column if not exists created_at timestamptz default now();

create table if not exists provider_payment(
  id text primary key,
  sale text not null references sale,
  provider_order_id text,
  amount int not null,
  currency text not null default 'INR',
  status text not null,
  raw jsonb not null default '{}',
  created_at timestamptz default now()
);
create index if not exists provider_payment_sale_idx on provider_payment(sale);

alter table refund add column if not exists actor text default '';
alter table refund add column if not exists status text default 'PENDING';
alter table refund add column if not exists created_at timestamptz default now();
alter table refund add column if not exists confirmed_at timestamptz;

create table if not exists platform_control(
  key text primary key,
  paused boolean not null default false,
  reason text default '',
  updated_by text,
  updated_at timestamptz default now()
);
insert into platform_control(key, paused, reason) values
  ('sales', false, ''),
  ('issuance', false, ''),
  ('transfers', false, '')
on conflict do nothing;

create table if not exists reconciliation_run(
  id text primary key,
  actor text not null,
  matched_count int not null default 0,
  missing jsonb not null default '[]',
  unknown jsonb not null default '[]',
  variance_paise int not null default 0,
  created_at timestamptz default now()
);

alter table outbox add column if not exists attempts int not null default 0;
alter table outbox add column if not exists last_error text;
alter table outbox add column if not exists failed_at timestamptz;
create index if not exists outbox_pending_idx on outbox(sent, id);
