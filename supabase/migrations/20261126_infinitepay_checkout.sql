-- Checkout InfinitePay: pedido fica oculto da cozinha até o pagamento ser confirmado.
-- GRANT na mesma migration (Data API a partir de 30/10/2026).

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.pedidos'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%aguardando_aceite%'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.pedidos DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.pedidos
  ADD CONSTRAINT pedidos_status_check
  CHECK (status IN (
    'aguardando_pagamento',
    'aguardando_aceite',
    'novo_pedido',
    'em_preparacao',
    'finalizado',
    'cancelado'
  ));

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS infinitepay_slug TEXT,
  ADD COLUMN IF NOT EXISTS infinitepay_transaction_nsu TEXT,
  ADD COLUMN IF NOT EXISTS infinitepay_checkout_url TEXT;

CREATE INDEX IF NOT EXISTS idx_pedidos_aguardando_pagamento
  ON public.pedidos (created_at)
  WHERE status = 'aguardando_pagamento';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedidos TO anon, authenticated, service_role;
