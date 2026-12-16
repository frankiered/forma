-- Everything the app keeps. Rules about who may see it are in the next file, the job queue in the one after.
--
-- The schema is called `app` and must stay out of the project's "Exposed schemas". Nobody reads these tables through the
-- Data API: the server does, as the role `authenticated`, with the caller's id in `request.jwt.claims`.
--
-- Every row belongs to one owner, and the owner is part of every key. A row can therefore never point at someone else's
-- row, and an id that another owner uses is neither refused nor revealed.

do $$
begin
  -- The functions below run as the role that applies this file, and must see rows despite forced row security.
  if not (select rolbypassrls or rolsuper from pg_roles where rolname = current_user) then
    raise exception 'Apply this as a role that bypasses row security, such as postgres.';
  end if;
end $$;

create schema app;
revoke all on schema app from public;

-- Words with a fixed meaning. They match src/domain/schemas.ts.
create domain app.category as text check (value in ('tshirt', 'polo', 'shirt', 'knitwear', 'jacket', 'trousers', 'jeans', 'shorts'));
create domain app.unit as text check (value in ('cm', 'in'));
create domain app.stretch as text check (value in ('none', 'low', 'medium', 'high', 'unknown'));
create domain app.cut as text check (value in ('standard', 'unusual'));
create domain app.hem as text check (value in ('straight', 'curved', 'split', 'unknown'));
create domain app.method as text check (value in ('flat_rested', 'flat_retailer', 'circumference_halved', 'unstated', 'stretched'));
create domain app.landmark as text check (value in ('same', 'similar', 'unknown', 'different'));
create domain app.reliability as text check (value in ('owner_measured', 'retailer_product', 'manual', 'retailer_generic'));
create domain app.availability as text check (value in ('in_stock', 'out_of_stock', 'unknown'));
create domain app.length_cm as double precision check (value > 0 and value <= 1000);
create domain app.mark as double precision check (value between 0 and 10);
create domain app.ride_up as integer check (value between 0 and 3);
create domain app.web_url as text check (value ~* '^https?://' and length(value) <= 2000);

-- Body and wardrobe ---------------------------------------------------------------------------------------------------
create table app.body_snapshots (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(),
  label text not null, measured_on date, data jsonb not null, notes text not null default '',
  primary key (owner_id, id)
);

create table app.garments (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(),
  name text not null, brand text not null default '', reference text not null default '', label_size text not null default '', category app.category not null,
  colour text not null default '', composition text not null default '', stretch app.stretch not null default 'unknown', cut app.cut not null default 'standard',
  hem_type app.hem not null default 'unknown', wash_state text not null default '', is_reference boolean not null default true, is_seed boolean not null default false,
  overall app.mark, feedback jsonb not null default '{}', notes text not null default '', source_outcome_id uuid,
  primary key (owner_id, id)
);
create table app.garment_measurements (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, garment_id uuid not null, field text not null,
  cm app.length_cm not null, original_value app.length_cm not null, original_unit app.unit not null, method app.method not null, landmark app.landmark not null,
  reliability app.reliability not null, wash_state text not null default '', source text not null default '',
  primary key (owner_id, garment_id, field),
  foreign key (owner_id, garment_id) references app.garments (owner_id, id) on delete cascade
);
create table app.wears (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), garment_id uuid not null,
  worn_on date not null, ratings jsonb not null default '{}', overall app.mark, movement text not null default '', ride_up app.ride_up, notes text not null default '',
  primary key (owner_id, id),
  foreign key (owner_id, garment_id) references app.garments (owner_id, id) on delete cascade
);
create table app.washes (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), garment_id uuid not null,
  washed_on date not null, method text not null default '', notes text not null default '',
  primary key (owner_id, id),
  foreign key (owner_id, garment_id) references app.garments (owner_id, id) on delete cascade
);
-- The picture itself is in the private bucket `photos`, always at <owner_id>/<id>.jpg, so no path is kept or trusted.
create table app.photos (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), garment_id uuid not null,
  bytes integer not null check (bytes > 0), caption text not null default '',
  primary key (owner_id, id),
  foreign key (owner_id, garment_id) references app.garments (owner_id, id) on delete cascade
);

-- Products ------------------------------------------------------------------------------------------------------------
create table app.products (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(),
  canonical_url app.web_url, retailer text not null default 'manual', brand text not null default '', title text not null, reference text not null default '', style_code text not null default '',
  season text not null default '', category app.category not null default 'tshirt', country text not null default '', currency text not null default '', composition text not null default '',
  stretch app.stretch not null default 'unknown', cut app.cut not null default 'standard', hem_type app.hem not null default 'unknown', fit_text text not null default '',
  condition text not null default 'unknown' check (condition in ('new', 'used', 'unknown')), seller text, sold boolean not null default false,
  image_url app.web_url, images jsonb not null default '[]', notes text not null default '',
  -- Names of the facts the owner corrected. A later read of the page leaves those alone.
  edited jsonb not null default '[]', import_notes jsonb not null default '{}', chosen jsonb, fetched_at timestamptz,
  primary key (owner_id, id), unique (owner_id, canonical_url)
);
create table app.product_evidence (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), product_id uuid not null,
  field text not null, value text not null, excerpt text not null default '', source_url text not null default '', reliability app.reliability not null,
  origin text not null default 'import' check (origin in ('import', 'ai')), country text not null default '', fetched_at timestamptz not null default now(),
  primary key (owner_id, id),
  foreign key (owner_id, product_id) references app.products (owner_id, id) on delete cascade
);
create table app.product_variants (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), product_id uuid not null,
  colour text not null default '', size text not null default '', length text not null default '', price double precision check (price >= 0), currency text not null default '',
  availability app.availability not null default 'unknown', note text not null default '', source_url text not null default '', gtin text not null default '', colour_code text not null default '',
  fetched_at timestamptz not null default now(),
  primary key (owner_id, id), unique (owner_id, product_id, colour, size, length),
  foreign key (owner_id, product_id) references app.products (owner_id, id) on delete cascade
);
create table app.product_measurements (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), product_id uuid not null,
  size text not null, field text not null, cm app.length_cm not null, original_value app.length_cm not null, original_unit app.unit not null, method app.method not null,
  landmark app.landmark not null, reliability app.reliability not null, origin text not null check (origin in ('import', 'paste', 'manual', 'ai')), chosen boolean not null default false,
  excerpt text not null default '', source_url text not null default '', country text not null default '', fetched_at timestamptz not null default now(),
  primary key (owner_id, id),
  foreign key (owner_id, product_id) references app.products (owner_id, id) on delete cascade
);
create table app.product_body_ranges (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), product_id uuid not null,
  size text not null, measure text not null check (measure in ('chest', 'waist', 'hip', 'neck', 'height', 'other')), min_cm app.length_cm not null, max_cm app.length_cm not null,
  original text not null default '', origin text not null check (origin in ('import', 'paste')), source_url text not null default '', fetched_at timestamptz not null default now(),
  primary key (owner_id, id), check (max_cm >= min_cm),
  foreign key (owner_id, product_id) references app.products (owner_id, id) on delete cascade
);

-- Predictions, saved sizes and outcomes -------------------------------------------------------------------------------
-- `product_id` has no foreign key on purpose. A prediction outlives the product it was made for.
create table app.predictions (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), product_id uuid not null,
  product_title text not null, size text not null, colour text not null default '', engine_version text not null, settings_version integer not null, input jsonb not null, result jsonb not null,
  primary key (owner_id, id)
);
create table app.saved_items (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), product_id uuid not null,
  size text not null, colour text not null default '', prediction_id uuid not null, note text not null default '',
  primary key (owner_id, id), unique (owner_id, product_id, size, colour),
  foreign key (owner_id, product_id) references app.products (owner_id, id) on delete cascade,
  foreign key (owner_id, prediction_id) references app.predictions (owner_id, id) on delete cascade
);
create table app.outcomes (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), prediction_id uuid not null,
  product_id uuid not null, product_title text not null, size text not null, colour text not null default '', garment_id uuid,
  decision text not null check (decision in ('ordered', 'kept', 'returned', 'tried_in_store')), happened_on date not null, ratings jsonb not null default '{}', overall app.mark,
  movement text not null default '', ride_up app.ride_up, notes text not null default '', predicted_first boolean not null,
  primary key (owner_id, id),
  foreign key (owner_id, prediction_id) references app.predictions (owner_id, id) on delete cascade,
  -- Removing the garment lets the owner add it from the log again.
  foreign key (owner_id, garment_id) references app.garments (owner_id, id) on delete set null (garment_id)
);

-- Settings and learning -----------------------------------------------------------------------------------------------
create table app.settings_versions (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, number integer not null check (number > 0), parent integer, reason text not null, settings jsonb not null,
  primary key (owner_id, number),
  foreign key (owner_id, parent) references app.settings_versions (owner_id, number)
);
create table app.suggestion_decisions (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, suggestion_id text not null, decision text not null check (decision in ('accepted', 'dismissed')),
  suggestion jsonb not null, settings_version integer,
  primary key (owner_id, suggestion_id)
);
create table app.preferences (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, data jsonb not null,
  primary key (owner_id)
);
-- What a seed already delivered, so loading it again never undoes an edit or a deletion.
create table app.seed_items (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, seed_key text not null, kind text not null, entity_id text not null,
  primary key (owner_id, seed_key)
);

-- Work, search and assistants -----------------------------------------------------------------------------------------
create table app.jobs (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('import', 'refresh', 'search')),
  status text not null default 'queued' check (status in ('queued', 'running', 'waiting', 'done', 'failed', 'cancelled')),
  code text not null default 'ok' check (code in ('ok', 'needs_page', 'blocked', 'robots', 'not_a_product', 'not_found', 'rate_limited', 'network', 'paused', 'cancelled', 'failed')),
  message text not null default '', url app.web_url, store text not null default '', via text not null default '',
  -- What the reader needs to know. Never holds anything about the owner.
  payload jsonb not null default '{}',
  -- The same key while a job is open means the same job.
  dedupe_key text,
  -- True when a computer with a real browser may take it after it ended as needs_page. Set only for a store whose own record allows a browser.
  browser_ok boolean not null default false,
  -- The product this was meant to refresh. No foreign key: when that product is gone, a late result must not bring it back.
  target_id uuid,
  product_id uuid, attempts integer not null default 0 check (attempts between 0 and 3), retry_at timestamptz,
  worker text not null default '', lease uuid, lease_until timestamptz, asked_at timestamptz, asked integer not null default 0,
  result jsonb, applied_at timestamptz,
  primary key (owner_id, id), unique (id),
  foreign key (owner_id, product_id) references app.products (owner_id, id) on delete set null (product_id)
);
-- `id` is the id of the job that ran the search.
create table app.searches (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null, text text not null, filters jsonb not null default '{}', query jsonb not null,
  primary key (owner_id, id)
);
create table app.ai_handoffs (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), provider text not null check (provider in ('anthropic', 'openai')),
  question text not null default '', prompt text not null, open_url text not null, left_out jsonb not null default '[]',
  -- The products as they were asked about, in that order. The answer names some of them by their place.
  products jsonb not null,
  -- The last answer that was pasted. It is read again when items are accepted, so a client cannot slip in items of its own.
  answer text,
  primary key (owner_id, id)
);

-- Keeping order -------------------------------------------------------------------------------------------------------
create table app.idempotency_keys (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, key uuid not null, endpoint text not null, body_hash text not null, reply jsonb,
  primary key (owner_id, key)
);
-- A row here means the record was deleted on purpose, so a late write cannot bring it back.
create table app.deletions (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, table_name text not null, record_id uuid not null,
  primary key (owner_id, table_name, record_id)
);
create table app.import_audits (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade, id uuid not null default gen_random_uuid(), format text not null, mode text not null,
  counts jsonb not null, problems jsonb not null default '[]',
  primary key (owner_id, id)
);

-- What every table has in common. `seq` keeps the order rows were added in, since two rows can share a moment. It is never sent to a client.
do $$
declare t text;
begin
  for t in select table_name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE' loop
    execute format('alter table app.%I
      add column version integer not null default 1 check (version > 0),
      add column created_at timestamptz not null default clock_timestamp(),
      add column updated_at timestamptz not null default clock_timestamp(),
      add column seq bigint generated always as identity', t);
  end loop;
end $$;

create index on app.wears (owner_id, garment_id);
create index on app.washes (owner_id, garment_id);
create index on app.photos (owner_id, garment_id);
create index on app.product_evidence (owner_id, product_id);
create index on app.product_measurements (owner_id, product_id, size, field);
create index on app.product_body_ranges (owner_id, product_id);
create index on app.predictions (owner_id, product_id, size, seq desc);
create index on app.saved_items (owner_id, prediction_id);
create index on app.outcomes (owner_id, prediction_id);
create index on app.outcomes (owner_id, garment_id);
create index on app.settings_versions (owner_id, parent);
create index on app.jobs (owner_id, seq desc);
create index on app.jobs (owner_id, product_id);
create index on app.jobs (owner_id) where status = 'done' and applied_at is null;
create unique index jobs_one_open on app.jobs (owner_id, dedupe_key) where status in ('queued', 'running', 'waiting');
