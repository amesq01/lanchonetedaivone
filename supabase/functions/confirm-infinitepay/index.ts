import { adminClient, aplicarPagamentoConfirmado, cors, json, paymentCheck } from '../_shared/infinitepay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json();
    const orderNsu = String(body.order_nsu ?? '').trim();
    const slug = String(body.slug ?? '').trim();
    const transactionNsu = String(body.transaction_nsu ?? '').trim();
    if (!orderNsu || !slug || !transactionNsu) {
      return json({ error: 'Parâmetros incompletos.' }, 400);
    }

    const check = await paymentCheck({ orderNsu, slug, transactionNsu });
    if (!check.paid) {
      return json({ paid: false, success: check.success });
    }

    const admin = adminClient();
    const result = await aplicarPagamentoConfirmado(admin, {
      orderNsu,
      slug,
      transactionNsu,
      captureMethod: check.capture_method,
      amountCents: check.amount,
    });
    return json({ paid: true, ...result });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
