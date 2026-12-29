-- Controle independente: produto some da loja online sem inativar no PDV/admin.
ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS visivel_loja_online BOOLEAN NOT NULL DEFAULT true;
