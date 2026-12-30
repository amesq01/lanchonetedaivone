-- Cadastro de entregadores (somente nome) na tela Taxa de entrega.

CREATE TABLE IF NOT EXISTS public.entregadores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entregadores_nome ON public.entregadores (nome);

ALTER TABLE public.entregadores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "entregadores staff full" ON public.entregadores;
CREATE POLICY "entregadores staff full" ON public.entregadores
  FOR ALL USING (public.get_my_profile_role() IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.entregadores TO anon, authenticated, service_role;
