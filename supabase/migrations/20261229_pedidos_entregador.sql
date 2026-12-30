-- Vincula entregador ao pedido (cozinha) e guarda o nome para o relatório.

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS entregador_id UUID REFERENCES public.entregadores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS entregador_nome TEXT;

CREATE INDEX IF NOT EXISTS idx_pedidos_entregador ON public.pedidos (entregador_id);
