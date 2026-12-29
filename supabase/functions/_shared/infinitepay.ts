import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

export function adminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase não configurado na função.');
  return createClient(url, key);
}

export function infinitepayCreds() {
  const apiKey = (Deno.env.get('INFINITEPAY_API_KEY') ?? '').trim();
  const handle = (Deno.env.get('INFINITEPAY_HANDLE') ?? '').trim().replace(/^\$/, '');
  if (!apiKey) throw new Error('INFINITEPAY_API_KEY não configurada. Defina o secret no Supabase.');
  return { apiKey, handle };
}

export function formaFromCapture(method: string | null | undefined): 'PIX' | 'Crédito' {
  return String(method ?? '').toLowerCase() === 'pix' ? 'PIX' : 'Crédito';
}

export function extractCheckoutUrl(body: Record<string, unknown>): { url: string; slug: string | null } {
  const invoice = (body.invoice ?? body.data) as Record<string, unknown> | undefined;
  const url =
    (typeof body.url === 'string' && body.url) ||
    (typeof body.checkout_url === 'string' && body.checkout_url) ||
    (typeof body.link === 'string' && body.link) ||
    (typeof invoice?.url === 'string' && invoice.url) ||
    '';
  const slugRaw = body.slug ?? body.invoice_slug ?? invoice?.slug;
  const slug = typeof slugRaw === 'string' && slugRaw ? slugRaw : null;
  if (!url) throw new Error('InfinitePay não devolveu o link de pagamento.');
  return { url, slug };
}

export async function paymentCheck(args: {
  orderNsu: string;
  transactionNsu: string;
  slug: string;
}): Promise<{ success: boolean; paid: boolean; capture_method?: string; amount?: number }> {
  const { apiKey, handle } = infinitepayCreds();
  const payload: Record<string, string> = {
    order_nsu: args.orderNsu,
    transaction_nsu: args.transactionNsu,
    slug: args.slug,
  };
  if (handle) payload.handle = handle;
  const res = await fetch('https://api.checkout.infinitepay.io/payment_check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return {
    success: data.success === true,
    paid: data.paid === true,
    capture_method: typeof data.capture_method === 'string' ? data.capture_method : undefined,
    amount: typeof data.amount === 'number' ? data.amount : undefined,
  };
}

export async function pedidoTemItemCozinha(admin: SupabaseClient, pedidoId: string): Promise<boolean> {
  const { data: itens } = await admin.from('pedido_itens').select('produto_id').eq('pedido_id', pedidoId);
  const ids = [...new Set((itens ?? []).map((i: { produto_id: string }) => i.produto_id))];
  if (!ids.length) return false;
  const { data: produtos } = await admin.from('produtos').select('id, vai_para_cozinha').in('id', ids);
  const byId: Record<string, boolean> = {};
  for (const p of produtos ?? []) byId[(p as { id: string }).id] = Boolean((p as { vai_para_cozinha: boolean }).vai_para_cozinha);
  return (itens as { produto_id: string }[]).some((i) => byId[i.produto_id]);
}

/** Confirma pagamento: cozinha (novo_pedido) sem aceite do admin. Idempotente. */
export async function aplicarPagamentoConfirmado(
  admin: SupabaseClient,
  args: { orderNsu: string; slug: string; transactionNsu: string; captureMethod?: string; amountCents?: number },
): Promise<{ ok: boolean; already?: boolean; status?: string }> {
  const { data: row, error } = await admin
    .from('pedidos')
    .select('id, status, pedido_pago, origem')
    .eq('id', args.orderNsu)
    .maybeSingle();
  if (error) throw error;
  const ped = row as { id: string; status: string; pedido_pago: boolean; origem: string } | null;
  if (!ped || ped.origem !== 'online') return { ok: false };

  if (ped.status === 'cancelado') return { ok: false, status: 'cancelado' };
  if (ped.pedido_pago || ped.status === 'novo_pedido' || ped.status === 'em_preparacao' || ped.status === 'finalizado') {
    await admin.from('pedidos').update({
      infinitepay_slug: args.slug,
      infinitepay_transaction_nsu: args.transactionNsu,
      updated_at: new Date().toISOString(),
    }).eq('id', ped.id);
    return { ok: true, already: true, status: ped.status };
  }
  if (ped.status !== 'aguardando_pagamento') return { ok: false, status: ped.status };

  const now = new Date().toISOString();
  const vaiCozinha = await pedidoTemItemCozinha(admin, ped.id);
  const status = vaiCozinha ? 'novo_pedido' : 'finalizado';
  const forma = formaFromCapture(args.captureMethod);
  const valor = args.amountCents != null ? args.amountCents / 100 : null;

  const { error: upErr } = await admin.from('pedidos').update({
    status,
    pedido_pago: true,
    aceito_em: now,
    forma_pagamento: forma,
    infinitepay_slug: args.slug,
    infinitepay_transaction_nsu: args.transactionNsu,
    updated_at: now,
  }).eq('id', ped.id);
  if (upErr) throw upErr;

  if (valor != null && valor > 0) {
    await admin.from('pagamentos').insert({
      pedido_id: ped.id,
      valor,
      forma_pagamento: forma,
    });
  }
  return { ok: true, status };
}

export async function cancelarAguardandoPagamento(admin: SupabaseClient, orderNsu: string, motivo: string) {
  const { data: row } = await admin
    .from('pedidos')
    .select('id, status, origem')
    .eq('id', orderNsu)
    .maybeSingle();
  const ped = row as { id: string; status: string; origem: string } | null;
  if (!ped || ped.origem !== 'online' || ped.status !== 'aguardando_pagamento') return;
  const now = new Date().toISOString();
  await admin.rpc('restaurar_estoque_pedido', { p_pedido_id: ped.id });
  await admin.from('pedidos').update({
    status: 'cancelado',
    motivo_cancelamento: motivo,
    cancelado_em: now,
    updated_at: now,
  }).eq('id', ped.id);
}
