-- Cadastro de itens que acompanham o produto e de adicionais opcionais.

CREATE SEQUENCE IF NOT EXISTS itens_acompanha_codigo_seq START WITH 1;
CREATE SEQUENCE IF NOT EXISTS itens_adicional_codigo_seq START WITH 1;

CREATE OR REPLACE FUNCTION public.next_codigo_acompanha()
RETURNS TEXT
LANGUAGE sql
AS $$
  SELECT 'ACO' || lpad(nextval('public.itens_acompanha_codigo_seq')::text, 3, '0');
$$;

CREATE OR REPLACE FUNCTION public.next_codigo_adicional()
RETURNS TEXT
LANGUAGE sql
AS $$
  SELECT 'ADI' || lpad(nextval('public.itens_adicional_codigo_seq')::text, 3, '0');
$$;

CREATE TABLE IF NOT EXISTS public.itens_acompanha (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT NOT NULL UNIQUE DEFAULT public.next_codigo_acompanha(),
  nome TEXT NOT NULL,
  quantidade INTEGER NOT NULL DEFAULT 1 CHECK (quantidade >= 1),
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.itens_adicional (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT NOT NULL UNIQUE DEFAULT public.next_codigo_adicional(),
  nome TEXT NOT NULL,
  valor DECIMAL(10, 2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  quantidade INTEGER NOT NULL DEFAULT 1 CHECK (quantidade >= 1),
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.produto_itens_acompanha (
  produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.itens_acompanha(id) ON DELETE CASCADE,
  quantidade INTEGER NOT NULL DEFAULT 1 CHECK (quantidade >= 1),
  PRIMARY KEY (produto_id, item_id)
);

CREATE TABLE IF NOT EXISTS public.produto_itens_adicional (
  produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.itens_adicional(id) ON DELETE CASCADE,
  quantidade INTEGER NOT NULL DEFAULT 1 CHECK (quantidade >= 1),
  PRIMARY KEY (produto_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_produto_itens_acompanha_item ON public.produto_itens_acompanha(item_id);
CREATE INDEX IF NOT EXISTS idx_produto_itens_adicional_item ON public.produto_itens_adicional(item_id);

CREATE TABLE IF NOT EXISTS public.pedido_item_acompanha (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_item_id UUID NOT NULL REFERENCES public.pedido_itens(id) ON DELETE CASCADE,
  codigo TEXT NOT NULL,
  nome TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade >= 1)
);

CREATE TABLE IF NOT EXISTS public.pedido_item_adicional (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_item_id UUID NOT NULL REFERENCES public.pedido_itens(id) ON DELETE CASCADE,
  codigo TEXT NOT NULL,
  nome TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade >= 1),
  valor_unitario DECIMAL(10, 2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_pedido_item_acompanha_item ON public.pedido_item_acompanha(pedido_item_id);
CREATE INDEX IF NOT EXISTS idx_pedido_item_adicional_item ON public.pedido_item_adicional(pedido_item_id);

ALTER TABLE public.itens_acompanha ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itens_adicional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produto_itens_acompanha ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produto_itens_adicional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_item_acompanha ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_item_adicional ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "itens_acompanha public read" ON public.itens_acompanha;
CREATE POLICY "itens_acompanha public read" ON public.itens_acompanha FOR SELECT USING (true);
DROP POLICY IF EXISTS "itens_acompanha staff full" ON public.itens_acompanha;
CREATE POLICY "itens_acompanha staff full" ON public.itens_acompanha FOR ALL USING (public.get_my_profile_role() IS NOT NULL);

DROP POLICY IF EXISTS "itens_adicional public read" ON public.itens_adicional;
CREATE POLICY "itens_adicional public read" ON public.itens_adicional FOR SELECT USING (true);
DROP POLICY IF EXISTS "itens_adicional staff full" ON public.itens_adicional;
CREATE POLICY "itens_adicional staff full" ON public.itens_adicional FOR ALL USING (public.get_my_profile_role() IS NOT NULL);

DROP POLICY IF EXISTS "produto_itens_acompanha public read" ON public.produto_itens_acompanha;
CREATE POLICY "produto_itens_acompanha public read" ON public.produto_itens_acompanha FOR SELECT USING (true);
DROP POLICY IF EXISTS "produto_itens_acompanha staff full" ON public.produto_itens_acompanha;
CREATE POLICY "produto_itens_acompanha staff full" ON public.produto_itens_acompanha FOR ALL USING (public.get_my_profile_role() IS NOT NULL);

DROP POLICY IF EXISTS "produto_itens_adicional public read" ON public.produto_itens_adicional;
CREATE POLICY "produto_itens_adicional public read" ON public.produto_itens_adicional FOR SELECT USING (true);
DROP POLICY IF EXISTS "produto_itens_adicional staff full" ON public.produto_itens_adicional;
CREATE POLICY "produto_itens_adicional staff full" ON public.produto_itens_adicional FOR ALL USING (public.get_my_profile_role() IS NOT NULL);

DROP POLICY IF EXISTS "pedido_item_acompanha public read" ON public.pedido_item_acompanha;
CREATE POLICY "pedido_item_acompanha public read" ON public.pedido_item_acompanha FOR SELECT USING (true);
DROP POLICY IF EXISTS "pedido_item_acompanha staff full" ON public.pedido_item_acompanha;
CREATE POLICY "pedido_item_acompanha staff full" ON public.pedido_item_acompanha FOR ALL USING (public.get_my_profile_role() IS NOT NULL);
DROP POLICY IF EXISTS "pedido_item_acompanha anon insert" ON public.pedido_item_acompanha;
CREATE POLICY "pedido_item_acompanha anon insert" ON public.pedido_item_acompanha FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "pedido_item_adicional public read" ON public.pedido_item_adicional;
CREATE POLICY "pedido_item_adicional public read" ON public.pedido_item_adicional FOR SELECT USING (true);
DROP POLICY IF EXISTS "pedido_item_adicional staff full" ON public.pedido_item_adicional;
CREATE POLICY "pedido_item_adicional staff full" ON public.pedido_item_adicional FOR ALL USING (public.get_my_profile_role() IS NOT NULL);
DROP POLICY IF EXISTS "pedido_item_adicional anon insert" ON public.pedido_item_adicional;
CREATE POLICY "pedido_item_adicional anon insert" ON public.pedido_item_adicional FOR INSERT WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.itens_acompanha TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.itens_adicional TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.produto_itens_acompanha TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.produto_itens_adicional TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedido_item_acompanha TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedido_item_adicional TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.itens_acompanha_codigo_seq TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.itens_adicional_codigo_seq TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.next_codigo_acompanha() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.next_codigo_adicional() TO anon, authenticated, service_role;
