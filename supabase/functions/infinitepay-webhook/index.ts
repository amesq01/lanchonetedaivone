import { adminClient, aplicarPagamentoConfirmado, cancelarAguardandoPagamento, cors, json, paymentCheck } from '../_shared/infinitepay.ts';

function pickStr(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const data = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as Record<string, unknown>;
    const event = String(raw.event ?? raw.type ?? data.event ?? '').toLowerCase();
    const orderNsu = pickStr(data, 'order_nsu', 'orderNsu') || pickStr(raw, 'order_nsu');
    const slug = pickStr(data, 'invoice_slug', 'slug') || pickStr(raw, 'invoice_slug', 'slug');
    const transactionNsu = pickStr(data, 'transaction_nsu') || pickStr(raw, 'transaction_nsu');

    const admin = adminClient();

    if (event === 'canceled' || event === 'payment_failed') {
      if (orderNsu) await cancelarAguardandoPagamento(admin, orderNsu, `InfinitePay: ${event || 'pagamento não concluído'}`);
      return json({ ok: true });
    }

    if (!orderNsu || !slug || !transactionNsu) {
      if (event === 'created') return json({ ok: true });
      return json({ ok: true, skipped: 'missing fields' });
    }

    const check = await paymentCheck({ orderNsu, slug, transactionNsu });
    if (check.paid) {
      await aplicarPagamentoConfirmado(admin, {
        orderNsu,
        slug,
        transactionNsu,
        captureMethod: check.capture_method ?? (typeof data.capture_method === 'string' ? data.capture_method : undefined),
        amountCents: check.amount ?? (typeof data.amount === 'number' ? data.amount : undefined),
      });
    } else if (event === 'refunded') {
      // Pedido já pode estar na cozinha; estorno só pelo app InfinitePay. Não cancela sozinho.
    }
    return json({ ok: true, paid: check.paid });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
