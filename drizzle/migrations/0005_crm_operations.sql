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
