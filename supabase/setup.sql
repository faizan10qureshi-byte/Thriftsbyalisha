-- One-time setup for a NEW, empty Supabase project.
-- Open Supabase > SQL Editor, paste this whole file and press Run once.
-- It is drizzle/migrations 0000 to 0005 without the sample data, plus photo storage.

-- Private bucket for item photos (the app reads them through signed links).
insert into storage.buckets (id, name, public) values ('item-photos', 'item-photos', false)
on conflict (id) do nothing;

-- ===== drizzle/migrations/0000_migration.sql =====

create type public.app_role as enum ('admin','team','finance');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
create or replace function public.is_staff(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('admin','team'))
$$;
create or replace function public.can_see_finance(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('admin','finance'))
$$;

create policy "read own roles" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

create or replace function public.handle_new_user_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
create trigger on_auth_user_created_role after insert on auth.users for each row execute function public.handle_new_user_role();

create table public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'clothing' check (category in ('clothing','shoes')),
  subcategory text,
  size text not null default 'M',
  measurements jsonb not null default '{}'::jsonb,
  condition_notes text,
  description text,
  photos text[] not null default '{}',
  sell_price integer not null default 0,
  source_bazaar text,
  date_sourced date default current_date,
  status text not null default 'Available' check (status in ('Available','Reserved','Sold')),
  created_at timestamptz not null default now()
);
grant select on public.items to anon, authenticated;
grant insert, update, delete on public.items to authenticated;
grant all on public.items to service_role;
alter table public.items enable row level security;
create policy "public read items" on public.items for select to anon, authenticated using (true);
create policy "staff write items" on public.items for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));

create table public.item_costs (
  item_id uuid primary key references public.items(id) on delete cascade,
  cost_price integer not null default 0
);
grant select, insert, update, delete on public.item_costs to authenticated;
grant all on public.item_costs to service_role;
alter table public.item_costs enable row level security;
create policy "finance read costs" on public.item_costs for select to authenticated using (public.can_see_finance(auth.uid()) or public.is_staff(auth.uid()));
create policy "staff write costs" on public.item_costs for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  name text not null,
  phone text not null unique,
  address text,
  city text,
  instagram_handle text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.customers to authenticated;
grant all on public.customers to service_role;
alter table public.customers enable row level security;
create policy "staff customers" on public.customers for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "own customer" on public.customers for select to authenticated using (user_id = auth.uid());

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(md5(random()::text),1,6)),
  customer_id uuid not null references public.customers(id) on delete cascade,
  item_id uuid references public.items(id) on delete set null,
  price integer not null default 0,
  advance_paid integer not null default 0,
  balance_due integer generated always as (price - advance_paid) stored,
  advance_status text not null default 'Pending' check (advance_status in ('Pending','Received')),
  courier text default 'TCS',
  tracking_number text,
  status text not null default 'Confirmed' check (status in ('Pending','Confirmed','Packed','Shipped','Delivered','Cancelled')),
  order_date timestamptz not null default now()
);
grant select, insert, update, delete on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "staff orders" on public.orders for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));
create policy "own orders" on public.orders for select to authenticated using (exists (select 1 from public.customers c where c.id = customer_id and c.user_id = auth.uid()));

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  item_id uuid references public.items(id) on delete set null,
  source text not null default 'Instagram' check (source in ('Storefront','Instagram','WhatsApp')),
  status text not null default 'New' check (status in ('New','Contacted','Interested','Ordered','Lost')),
  note text,
  first_contact_at timestamptz not null default now(),
  last_reply_at timestamptz
);
grant select, insert, update, delete on public.leads to authenticated;
grant all on public.leads to service_role;
alter table public.leads enable row level security;
create policy "staff leads" on public.leads for all to authenticated using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('sourcing','ads','packaging','delivery')),
  amount integer not null,
  date date not null default current_date,
  note text,
  linked_item_id uuid references public.items(id) on delete set null
);
grant select, insert, update, delete on public.expenses to authenticated;
grant all on public.expenses to service_role;
alter table public.expenses enable row level security;
create policy "finance expenses" on public.expenses for all to authenticated using (public.can_see_finance(auth.uid())) with check (public.can_see_finance(auth.uid()));

create policy "staff upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'item-photos' and public.is_staff(auth.uid()));
create policy "staff delete photos" on storage.objects for delete to authenticated using (bucket_id = 'item-photos' and public.is_staff(auth.uid()));

-- ===== drizzle/migrations/0001_migration.sql =====
create policy "staff read photos" on storage.objects for select to authenticated using (bucket_id = 'item-photos' and public.is_staff(auth.uid()));

-- ===== drizzle/migrations/0002_shop_operations_and_private_chat.sql =====
CREATE TABLE public.collections (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.collections TO anon,authenticated; GRANT INSERT,UPDATE,DELETE ON public.collections TO authenticated; GRANT ALL ON public.collections TO service_role;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "browse collections" ON public.collections FOR SELECT TO anon,authenticated USING(true);
CREATE POLICY "manage collections" ON public.collections FOR ALL TO authenticated USING(public.is_staff(auth.uid())) WITH CHECK(public.is_staff(auth.uid()));
ALTER TABLE public.items ADD COLUMN collection_id uuid REFERENCES public.collections(id) ON DELETE SET NULL;
ALTER TABLE public.customers ADD COLUMN tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.orders ADD COLUMN checkout_id uuid, ADD COLUMN sales_channel text NOT NULL DEFAULT 'Storefront', ADD COLUMN discount_amount integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX one_active_sale_per_item ON public.orders(item_id) WHERE status <> 'Cancelled' AND item_id IS NOT NULL;
CREATE TABLE public.discount_codes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE NOT NULL CHECK(code ~ '^[A-Z0-9_-]{2,30}$'), kind text NOT NULL CHECK(kind IN ('percent','fixed')), amount integer NOT NULL CHECK(amount > 0), active boolean NOT NULL DEFAULT true, expires_at timestamptz, usage_limit integer NOT NULL DEFAULT 100 CHECK(usage_limit > 0), uses integer NOT NULL DEFAULT 0, CHECK(kind <> 'percent' OR amount <= 100));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.discount_codes TO authenticated; GRANT ALL ON public.discount_codes TO service_role;
ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner discounts" ON public.discount_codes FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE TABLE public.saved_bags (id uuid PRIMARY KEY, token_hash text NOT NULL, name text NOT NULL, phone text NOT NULL, item_ids uuid[] NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','purchased')), checkout_id uuid);
GRANT SELECT ON public.saved_bags TO authenticated; GRANT ALL ON public.saved_bags TO service_role;
ALTER TABLE public.saved_bags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff saved bags" ON public.saved_bags FOR SELECT TO authenticated USING(public.is_staff(auth.uid()));
ALTER TABLE public.leads DROP CONSTRAINT leads_source_check;
ALTER TABLE public.leads ADD CONSTRAINT leads_source_check CHECK(source IN ('Storefront','Instagram','WhatsApp','Website Chat'));
CREATE TABLE public.chat_conversations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_hash text NOT NULL, name text NOT NULL CHECK(length(name) BETWEEN 2 AND 80), phone text NOT NULL, lead_id uuid UNIQUE NOT NULL REFERENCES public.leads(id), updated_at timestamptz NOT NULL DEFAULT now(), unread integer NOT NULL DEFAULT 1, closed boolean NOT NULL DEFAULT false);
GRANT SELECT,UPDATE ON public.chat_conversations TO authenticated; GRANT ALL ON public.chat_conversations TO service_role;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff chat read" ON public.chat_conversations FOR SELECT TO authenticated USING(public.is_staff(auth.uid()));
CREATE POLICY "staff chat update" ON public.chat_conversations FOR UPDATE TO authenticated USING(public.is_staff(auth.uid())) WITH CHECK(public.is_staff(auth.uid()));
CREATE TABLE public.chat_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE, sender text NOT NULL CHECK(sender IN ('visitor','team')), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.chat_messages TO authenticated; GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff messages read" ON public.chat_messages FOR SELECT TO authenticated USING(public.is_staff(auth.uid()));
CREATE INDEX chat_messages_thread ON public.chat_messages(conversation_id,created_at);
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages,public.chat_conversations,public.items;
CREATE POLICY "finance orders read" ON public.orders FOR SELECT TO authenticated USING(public.can_see_finance(auth.uid()));
CREATE POLICY "finance customers read" ON public.customers FOR SELECT TO authenticated USING(public.can_see_finance(auth.uid()));
CREATE OR REPLACE FUNCTION public.sync_order_inventory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE current_status text;
BEGIN
 IF TG_OP = 'UPDATE' AND NEW.item_id IS DISTINCT FROM OLD.item_id THEN RAISE EXCEPTION 'The item on an existing order cannot be changed'; END IF;
 IF NEW.item_id IS NULL THEN RETURN NEW; END IF;
 SELECT status INTO current_status FROM public.items WHERE id=NEW.item_id FOR UPDATE;
 IF NEW.status <> 'Cancelled' AND (TG_OP='INSERT' OR OLD.status='Cancelled') THEN
   IF current_status <> 'Available' OR EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.item_id AND status <> 'Cancelled' AND id <> NEW.id) THEN RAISE EXCEPTION 'This item has already been reserved or sold'; END IF;
 END IF;
 IF NEW.advance_paid < 0 OR NEW.advance_paid > NEW.price THEN RAISE EXCEPTION 'Advance Paid must be between zero and the order total'; END IF;
 UPDATE public.items SET status=CASE WHEN NEW.status='Cancelled' THEN 'Available' WHEN NEW.status IN ('Shipped','Delivered') THEN 'Sold' ELSE 'Reserved' END WHERE id=NEW.item_id;
 RETURN NEW;
END $$;
CREATE TRIGGER order_inventory_lock BEFORE INSERT OR UPDATE OF status,advance_paid,item_id ON public.orders FOR EACH ROW EXECUTE FUNCTION public.sync_order_inventory();
CREATE OR REPLACE FUNCTION public.guard_item_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='Available' AND EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.id AND status<>'Cancelled') AND pg_trigger_depth()=1 THEN RAISE EXCEPTION 'Cancel the active order before making this item available'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_item_availability BEFORE UPDATE OF status ON public.items FOR EACH ROW EXECUTE FUNCTION public.guard_item_release();
CREATE OR REPLACE FUNCTION public.checkout_shop(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; it record; cid uuid; co uuid; ds record; subtotal integer; remaining_discount integer:=0; allocated integer; codes jsonb:='[]'; first_item boolean:=true; order_code text; saved_codes jsonb;
BEGIN
 co := (p->>'checkoutId')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(co::text,0));
 SELECT jsonb_agg(code ORDER BY order_date,id) INTO saved_codes FROM public.orders WHERE checkout_id=co;
 IF saved_codes IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM public.orders o JOIN public.customers c ON c.id=o.customer_id WHERE o.checkout_id=co AND c.phone<>p->>'phone') THEN RAISE EXCEPTION 'This checkout is not available'; END IF;
   RETURN jsonb_build_object('codes',saved_codes);
 END IF;
 SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p->'itemIds');
 IF cardinality(ids) IS NULL OR cardinality(ids)<1 OR cardinality(ids)>10 OR cardinality(ids)<>(SELECT count(DISTINCT x) FROM unnest(ids) x) THEN RAISE EXCEPTION 'Choose distinct available items'; END IF;
 PERFORM id FROM public.items WHERE id=ANY(ids) ORDER BY id FOR UPDATE;
 IF (SELECT count(*) FROM public.items WHERE id=ANY(ids) AND status='Available')<>cardinality(ids) THEN RAISE EXCEPTION 'Sorry, an item has just been reserved or sold'; END IF;
 SELECT sum(sell_price) INTO subtotal FROM public.items WHERE id=ANY(ids);
 IF coalesce(p->>'discountCode','')<>'' THEN
  SELECT * INTO ds FROM public.discount_codes WHERE code=upper(p->>'discountCode') FOR UPDATE;
  IF NOT FOUND OR NOT ds.active OR (ds.expires_at IS NOT NULL AND ds.expires_at<=now()) OR ds.uses>=ds.usage_limit THEN RAISE EXCEPTION 'This discount code is not available'; END IF;
  remaining_discount:=least(subtotal,CASE WHEN ds.kind='percent' THEN floor(subtotal*ds.amount/100.0)::integer ELSE ds.amount END);
  UPDATE public.discount_codes SET uses=uses+1 WHERE id=ds.id;
 END IF;
 SELECT id INTO cid FROM public.customers WHERE phone=p->>'phone';
 IF cid IS NULL THEN
  INSERT INTO public.customers(name,phone,address,city,instagram_handle) VALUES(p->>'name',p->>'phone',p->>'address',p->>'city',nullif(p->>'instagram','')) ON CONFLICT(phone) DO NOTHING RETURNING id INTO cid;
  IF cid IS NULL THEN SELECT id INTO cid FROM public.customers WHERE phone=p->>'phone'; END IF;
 END IF;
 FOR it IN SELECT * FROM public.items WHERE id=ANY(ids) ORDER BY id LOOP
  allocated:=least(it.sell_price,remaining_discount); remaining_discount:=remaining_discount-allocated;
  INSERT INTO public.orders(customer_id,item_id,price,status,advance_paid,advance_status,checkout_id,sales_channel,discount_amount)
   VALUES(cid,it.id,it.sell_price-allocated+CASE WHEN first_item THEN (p->>'deliveryFee')::integer ELSE 0 END,
    CASE WHEN p->>'channel'='Storefront' THEN 'Pending' ELSE 'Confirmed' END,
    CASE WHEN first_item THEN coalesce((p->>'advancePaid')::integer,0) ELSE 0 END,
    CASE WHEN first_item AND coalesce((p->>'advancePaid')::integer,0)>0 THEN 'Received' ELSE 'Pending' END,co,p->>'channel',allocated) RETURNING code INTO order_code;
  codes:=codes||jsonb_build_array(order_code); first_item:=false;
  INSERT INTO public.leads(customer_id,item_id,source,status,note) VALUES(cid,it.id,p->>'channel','Ordered',nullif(p->>'advanceRef',''));
 END LOOP;
 IF p->>'bagId' IS NOT NULL THEN UPDATE public.saved_bags SET state='purchased',checkout_id=co,updated_at=now() WHERE id=(p->>'bagId')::uuid AND token_hash=p->>'bagHash'; END IF;
 RETURN jsonb_build_object('codes',codes);
END $$;
REVOKE ALL ON FUNCTION public.checkout_shop(jsonb) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.checkout_shop(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.start_shop_chat(p_name text,p_phone text,p_hash text,p_body text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; lid uuid; conv uuid;
BEGIN
 SELECT id INTO cid FROM public.customers WHERE phone=p_phone;
 IF cid IS NULL THEN INSERT INTO public.customers(name,phone) VALUES(p_name,p_phone) ON CONFLICT(phone) DO NOTHING RETURNING id INTO cid; IF cid IS NULL THEN SELECT id INTO cid FROM public.customers WHERE phone=p_phone; END IF; END IF;
 INSERT INTO public.leads(customer_id,source,note) VALUES(cid,'Website Chat',p_body) RETURNING id INTO lid;
 INSERT INTO public.chat_conversations(name,phone,token_hash,lead_id) VALUES(p_name,p_phone,p_hash,lid) RETURNING id INTO conv;
 INSERT INTO public.chat_messages(conversation_id,sender,body) VALUES(conv,'visitor',p_body);
 RETURN conv;
END $$;
REVOKE ALL ON FUNCTION public.start_shop_chat(text,text,text,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.start_shop_chat(text,text,text,text) TO service_role;

-- ===== drizzle/migrations/0003_harden_order_transitions_and_bag_ownership.sql =====
ALTER TABLE public.orders ADD COLUMN delivery_details jsonb;
CREATE OR REPLACE FUNCTION public.sync_order_inventory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_status text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.item_id IS DISTINCT FROM OLD.item_id AND NEW.item_id IS NOT NULL THEN RAISE EXCEPTION 'The item on an existing order cannot be changed'; END IF;
 IF NEW.advance_paid<0 OR NEW.advance_paid>NEW.price THEN RAISE EXCEPTION 'Advance Paid must be between zero and the order total'; END IF;
 IF NEW.item_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.status=OLD.status THEN RETURN NEW; END IF;
 SELECT status INTO current_status FROM public.items WHERE id=NEW.item_id FOR UPDATE;
 IF NEW.status<>'Cancelled' AND (TG_OP='INSERT' OR OLD.status='Cancelled') THEN
  IF current_status<>'Available' OR EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.item_id AND status<>'Cancelled' AND id<>NEW.id) THEN RAISE EXCEPTION 'This item has already been reserved or sold'; END IF;
 END IF;
 IF NEW.status='Cancelled' THEN
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.item_id AND status<>'Cancelled' AND id<>NEW.id) THEN UPDATE public.items SET status='Available' WHERE id=NEW.item_id; END IF;
 ELSE UPDATE public.items SET status=CASE WHEN NEW.status IN ('Shipped','Delivered') THEN 'Sold' ELSE 'Reserved' END WHERE id=NEW.item_id;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.snapshot_order_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.delivery_details IS NULL THEN NEW.delivery_details:=nullif(current_setting('shop.delivery_details',true),'')::jsonb; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER checkout_delivery_snapshot BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.snapshot_order_delivery();
CREATE OR REPLACE FUNCTION public.checkout_with_delivery(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM set_config('shop.delivery_details',jsonb_build_object('name',p->>'name','phone',p->>'phone','address',p->>'address','city',p->>'city')::text,true);
 RETURN public.checkout_shop(p);
END $$;
REVOKE ALL ON FUNCTION public.checkout_with_delivery(jsonb) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.checkout_with_delivery(jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.save_shop_bag(p jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE existing public.saved_bags; ids uuid[];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p->>'id',0));
 SELECT * INTO existing FROM public.saved_bags WHERE id=(p->>'id')::uuid FOR UPDATE;
 IF FOUND AND existing.token_hash<>p->>'hash' THEN RAISE EXCEPTION 'This bag is not available'; END IF;
 IF existing.state='purchased' THEN RETURN; END IF;
 SELECT coalesce(array_agg(value::uuid),'{}') INTO ids FROM jsonb_array_elements_text(p->'itemIds');
 INSERT INTO public.saved_bags(id,token_hash,name,phone,item_ids) VALUES((p->>'id')::uuid,p->>'hash',p->>'name',p->>'phone',ids)
 ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,phone=EXCLUDED.phone,item_ids=EXCLUDED.item_ids,updated_at=now();
END $$;
REVOKE ALL ON FUNCTION public.save_shop_bag(jsonb) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.save_shop_bag(jsonb) TO service_role;
CREATE POLICY "finance saved bag metrics" ON public.saved_bags FOR SELECT TO authenticated USING(public.can_see_finance(auth.uid()));

-- ===== drizzle/migrations/0004_scope_customer_access_to_shop_team.sql =====
ALTER POLICY "finance customers read" ON public.customers USING (public.is_staff(auth.uid()));

-- ===== drizzle/migrations/0005_crm_operations.sql =====
-- Shop settings (public: everything here is shown to shoppers)
CREATE TABLE public.shop_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  delivery_fee integer NOT NULL DEFAULT 250 CHECK (delivery_fee BETWEEN 0 AND 10000),
  advance_per_item integer NOT NULL DEFAULT 500 CHECK (advance_per_item BETWEEN 0 AND 100000),
  hold_hours integer NOT NULL DEFAULT 24 CHECK (hold_hours BETWEEN 1 AND 720),
  wallet_number text NOT NULL DEFAULT '' CHECK (length(wallet_number) <= 30),
  wallet_name text NOT NULL DEFAULT '' CHECK (length(wallet_name) <= 80),
  bank_name text NOT NULL DEFAULT '' CHECK (length(bank_name) <= 80),
  bank_account text NOT NULL DEFAULT '' CHECK (length(bank_account) <= 40),
  bank_title text NOT NULL DEFAULT '' CHECK (length(bank_title) <= 80),
  whatsapp_number text NOT NULL DEFAULT '' CHECK (length(whatsapp_number) <= 20),
  instagram_handle text NOT NULL DEFAULT 'thriftsbyalisha' CHECK (length(instagram_handle) <= 60)
);
INSERT INTO public.shop_settings DEFAULT VALUES;
GRANT SELECT ON public.shop_settings TO anon, authenticated;
GRANT UPDATE ON public.shop_settings TO authenticated;
GRANT ALL ON public.shop_settings TO service_role;
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read settings" ON public.shop_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "owner updates settings" ON public.shop_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Orders: account link, payment proof, holds, returns
ALTER TABLE public.orders
  ADD COLUMN user_id uuid,
  ADD COLUMN payment_reference text,
  ADD COLUMN advance_due integer NOT NULL DEFAULT 0,
  ADD COLUMN hold_expires_at timestamptz,
  ADD COLUMN cancel_reason text;
ALTER TABLE public.orders DROP CONSTRAINT orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('Pending','Confirmed','Packed','Shipped','Delivered','Cancelled','Returned'));
DROP INDEX public.one_active_sale_per_item;
CREATE UNIQUE INDEX one_active_sale_per_item ON public.orders(item_id)
  WHERE status NOT IN ('Cancelled','Returned') AND item_id IS NOT NULL;
CREATE INDEX orders_user ON public.orders(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX orders_checkout ON public.orders(checkout_id);
CREATE INDEX orders_customer ON public.orders(customer_id);
-- Signed-in shoppers see the orders they placed themselves (never matched by phone number).
CREATE POLICY "orders placed by me" ON public.orders FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.sync_order_inventory() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_status text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.item_id IS DISTINCT FROM OLD.item_id AND NEW.item_id IS NOT NULL THEN RAISE EXCEPTION 'The item on an existing order cannot be changed'; END IF;
 IF NEW.advance_paid<0 OR NEW.advance_paid>NEW.price THEN RAISE EXCEPTION 'Advance Paid must be between zero and the order total'; END IF;
 IF TG_OP='UPDATE' AND OLD.status='Returned' AND NEW.status<>'Returned' THEN RAISE EXCEPTION 'A returned order cannot be reopened'; END IF;
 IF NEW.status='Returned' AND (TG_OP='INSERT' OR OLD.status<>'Returned') THEN
   IF coalesce(current_setting('shop.processing_return',true),'')<>'yes' THEN RAISE EXCEPTION 'Use Record return to return an order'; END IF;
   RETURN NEW;
 END IF;
 IF NEW.status<>'Pending' THEN NEW.hold_expires_at:=NULL; END IF;
 IF NEW.item_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.status=OLD.status THEN RETURN NEW; END IF;
 SELECT status INTO current_status FROM public.items WHERE id=NEW.item_id FOR UPDATE;
 IF NEW.status<>'Cancelled' AND (TG_OP='INSERT' OR OLD.status='Cancelled') THEN
  IF current_status<>'Available' OR EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.item_id AND status NOT IN ('Cancelled','Returned') AND id<>NEW.id) THEN RAISE EXCEPTION 'This item has already been reserved or sold'; END IF;
 END IF;
 IF NEW.status='Cancelled' THEN
  IF NOT EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.item_id AND status NOT IN ('Cancelled','Returned') AND id<>NEW.id) THEN UPDATE public.items SET status='Available' WHERE id=NEW.item_id; END IF;
 ELSE UPDATE public.items SET status=CASE WHEN NEW.status IN ('Shipped','Delivered') THEN 'Sold' ELSE 'Reserved' END WHERE id=NEW.item_id;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.guard_item_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='Available' AND EXISTS(SELECT 1 FROM public.orders WHERE item_id=NEW.id AND status NOT IN ('Cancelled','Returned')) AND pg_trigger_depth()=1 THEN RAISE EXCEPTION 'Cancel the active order before making this item available'; END IF;
 RETURN NEW;
END $$;

-- Free items held by unpaid website orders whose hold has run out.
CREATE OR REPLACE FUNCTION public.release_expired_orders() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 UPDATE public.orders SET status='Cancelled', cancel_reason='Advance not received in time', hold_expires_at=NULL
  WHERE status='Pending' AND advance_status='Pending' AND payment_reference IS NULL AND hold_expires_at < now();
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.release_expired_orders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_orders() TO service_role;

CREATE OR REPLACE FUNCTION public.checkout_with_delivery(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE co uuid := (p->>'checkoutId')::uuid; existed boolean; result jsonb; s public.shop_settings; target integer; shortfall integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(co::text,0));
 existed := EXISTS(SELECT 1 FROM public.orders WHERE checkout_id=co);
 SELECT * INTO s FROM public.shop_settings WHERE id;
 IF NOT existed AND p->>'channel'='Storefront' THEN
  PERFORM public.release_expired_orders();
  PERFORM pg_advisory_xact_lock(hashtextextended(p->>'phone',1));
  IF (SELECT count(DISTINCT coalesce(o.checkout_id,o.id)) FROM public.orders o JOIN public.customers c ON c.id=o.customer_id
       WHERE c.phone=p->>'phone' AND o.status='Pending' AND o.advance_status='Pending') >= 3 THEN
   RAISE EXCEPTION 'You already have 3 orders awaiting payment. Please message us before placing another.';
  END IF;
 END IF;
 PERFORM set_config('shop.delivery_details',jsonb_build_object('name',p->>'name','phone',p->>'phone','address',p->>'address','city',p->>'city')::text,true);
 result := public.checkout_shop(p);
 IF NOT existed THEN
  UPDATE public.orders SET
    user_id = nullif(p->>'userId','')::uuid,
    payment_reference = nullif(btrim(coalesce(p->>'advanceRef','')),''),
    advance_due = least(price, s.advance_per_item),
    hold_expires_at = CASE WHEN p->>'channel'='Storefront' AND nullif(btrim(coalesce(p->>'advanceRef','')),'') IS NULL
        AND (s.wallet_number<>'' OR s.bank_account<>'') THEN now() + make_interval(hours => s.hold_hours) END
   WHERE checkout_id=co;
  SELECT least(sum(price), s.advance_per_item * count(*)) - sum(advance_due) INTO shortfall FROM public.orders WHERE checkout_id=co;
  IF shortfall > 0 THEN
   UPDATE public.orders SET advance_due = least(price, advance_due + shortfall)
    WHERE id = (SELECT id FROM public.orders WHERE checkout_id=co ORDER BY price DESC, id LIMIT 1);
  END IF;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.checkout_with_delivery(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_with_delivery(jsonb) TO service_role;

-- Staff: confirm the advance for a whole checkout in one step.
CREATE OR REPLACE FUNCTION public.verify_payment(p_order uuid, p_amount integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o record; co uuid; remaining integer; share integer; n integer := 0;
BEGIN
 IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Shop access is required'; END IF;
 SELECT checkout_id INTO co FROM public.orders WHERE id=p_order;
 IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
 IF p_amount < 0 THEN RAISE EXCEPTION 'Amount cannot be negative'; END IF;
 IF p_amount > (SELECT coalesce(sum(price),0) FROM public.orders WHERE (id=p_order OR checkout_id=co) AND status='Pending') THEN RAISE EXCEPTION 'Amount is more than the order total'; END IF;
 remaining := p_amount;
 FOR o IN SELECT id, price FROM public.orders WHERE (id=p_order OR checkout_id=co) AND status='Pending' ORDER BY price DESC, id FOR UPDATE LOOP
  share := least(o.price, remaining); remaining := remaining - share;
  UPDATE public.orders SET advance_paid=share, advance_status=CASE WHEN p_amount>0 THEN 'Received' ELSE 'Pending' END,
    status='Confirmed', hold_expires_at=NULL WHERE id=o.id;
  n := n + 1;
 END LOOP;
 IF n = 0 THEN RAISE EXCEPTION 'This order is no longer waiting for payment'; END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.verify_payment(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.verify_payment(uuid,integer) TO authenticated, service_role;

CREATE TABLE public.order_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(reason) BETWEEN 2 AND 500),
  refund_amount integer NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  -- money collected on the order minus the refund (negative means the shop lost money)
  kept_amount integer NOT NULL DEFAULT 0,
  restocked boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.order_returns TO authenticated; GRANT ALL ON public.order_returns TO service_role;
ALTER TABLE public.order_returns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads returns" ON public.order_returns FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()) OR public.can_see_finance(auth.uid()));

CREATE OR REPLACE FUNCTION public.process_return(p_order uuid, p_reason text, p_refund integer, p_restock boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.orders;
BEGIN
 IF NOT public.is_staff(auth.uid()) THEN RAISE EXCEPTION 'Shop access is required'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.status NOT IN ('Shipped','Delivered') THEN RAISE EXCEPTION 'Only shipped or delivered orders can be returned'; END IF;
 IF p_refund < 0 OR p_refund > o.price THEN RAISE EXCEPTION 'Refund must be between zero and the order total'; END IF;
 PERFORM set_config('shop.processing_return','yes',true);
 UPDATE public.orders SET status='Returned' WHERE id=p_order;
 PERFORM set_config('shop.processing_return','',true);
 INSERT INTO public.order_returns(order_id,reason,refund_amount,restocked,kept_amount)
   VALUES(p_order,p_reason,p_refund,p_restock,(CASE WHEN o.status='Delivered' THEN o.price ELSE o.advance_paid END)-p_refund);
 IF p_restock AND o.item_id IS NOT NULL THEN UPDATE public.items SET status='Available' WHERE id=o.item_id; END IF;
END $$;
REVOKE ALL ON FUNCTION public.process_return(uuid,text,integer,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.process_return(uuid,text,integer,boolean) TO authenticated, service_role;

-- CRM
CREATE TABLE public.customer_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.crm_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  due_date date NOT NULL DEFAULT current_date,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.customer_notes, public.crm_tasks TO authenticated;
GRANT ALL ON public.customer_notes, public.crm_tasks TO service_role;
ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff notes" ON public.customer_notes FOR ALL TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "staff tasks" ON public.crm_tasks FOR ALL TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Customer list with lifetime figures. security_invoker keeps table policies in force.
CREATE VIEW public.customer_overview WITH (security_invoker = true) AS
  SELECT c.id, c.name, c.phone, c.city, c.tags, c.instagram_handle, c.created_at,
    count(DISTINCT coalesce(o.checkout_id,o.id)) FILTER (WHERE o.status IN ('Confirmed','Packed','Shipped','Delivered'))::integer AS order_count,
    coalesce(sum(o.price) FILTER (WHERE o.status IN ('Confirmed','Packed','Shipped','Delivered')),0)::integer AS total_spent,
    max(o.order_date) FILTER (WHERE o.status IN ('Confirmed','Packed','Shipped','Delivered')) AS last_order_at
  FROM public.customers c LEFT JOIN public.orders o ON o.customer_id=c.id GROUP BY c.id;
GRANT SELECT ON public.customer_overview TO authenticated, service_role;

-- Unfinished bags: remember who has been followed up
ALTER TABLE public.saved_bags ADD COLUMN contacted_at timestamptz;
GRANT UPDATE (contacted_at) ON public.saved_bags TO authenticated;
CREATE POLICY "staff marks bags" ON public.saved_bags FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Reviews (only from delivered orders, shown after approval)
CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 40),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 600),
  approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT (id,display_name,rating,body,approved,created_at) ON public.reviews TO anon;
GRANT SELECT,UPDATE,DELETE ON public.reviews TO authenticated; GRANT ALL ON public.reviews TO service_role;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public approved reviews" ON public.reviews FOR SELECT TO anon, authenticated USING (approved);
CREATE POLICY "staff reviews" ON public.reviews FOR ALL TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- New-drop alert list
CREATE TABLE public.subscribers (
  phone text PRIMARY KEY CHECK (phone ~ '^03[0-9]{2}-[0-9]{7}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,DELETE ON public.subscribers TO authenticated; GRANT ALL ON public.subscribers TO service_role;
ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff subscribers read" ON public.subscribers FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "staff subscribers delete" ON public.subscribers FOR DELETE TO authenticated USING (public.is_staff(auth.uid()));

ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
