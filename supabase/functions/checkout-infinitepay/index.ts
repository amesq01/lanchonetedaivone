import { adminClient, cors, extractCheckoutUrl, infinitepayCreds, json } from '../_shared/infinitepay.ts';

type ItemIn = {
  produto_id: string;
  quantidade: number;
  observacao?: string;
  adicionais?: { adicional_id: string; quantidade: number }[];
};

function precoOnline(p: {
  valor: number;
  em_promocao?: boolean | null;
  valor_promocional?: number | null;
}): number {
  if (p.em_promocao && p.valor_promocional != null && Number(p.valor_promocional) > 0) {
    return Number(p.valor_promocional);
  }
  return Number(p.valor);
}

function configNum(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const admin = adminClient();
  let pedidoId: string | null = null;
  let estoqueBaixado = false;

  try {
    const body = await req.json();
    const cliente_nome = String(body.cliente_nome ?? '').trim();
    const cliente_whatsapp = String(body.cliente_whatsapp ?? '').trim();
    const cliente_email = String(body.cliente_email ?? '').trim().toLowerCase();
    let tipo_entrega: 'entrega' | 'retirada' = body.tipo_entrega === 'retirada' ? 'retirada' : 'entrega';
    const cliente_endereco = String(body.cliente_endereco ?? '').trim();
    const ponto_referencia = String(body.ponto_referencia ?? '').trim() || null;
    const observacoes = String(body.observacoes ?? '').trim() || null;
    const cupom_codigo = String(body.cupom_codigo ?? '').trim();
    const itensIn = Array.isArray(body.itens) ? (body.itens as ItemIn[]) : [];
    const redirectOrigin = String(body.redirect_origin ?? req.headers.get('origin') ?? '').replace(/\/$/, '');

    if (!cliente_nome) return json({ error: 'Informe seu nome.' }, 400);
    if (!cliente_whatsapp) return json({ error: 'Informe o número do WhatsApp.' }, 400);
    if (!cliente_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente_email)) {
      return json({ error: 'Informe um e-mail válido para o pagamento.' }, 400);
    }
    if (!itensIn.length) return json({ error: 'Carrinho vazio.' }, 400);
    if (!redirectOrigin.startsWith('http')) return json({ error: 'Origem de redirecionamento inválida.' }, 400);

    const { data: abertaRow } = await admin.from('config').select('value').eq('key', 'pedido_online_aberta').maybeSingle();
    const abertaVal = (abertaRow as { value?: unknown } | null)?.value;
    if (abertaVal != null && Number(abertaVal) !== 1) {
      return json({ error: 'A lanchonete está fechada para pedidos online no momento.' }, 400);
    }

    const { data: soRetRow } = await admin.from('config').select('value').eq('key', 'loja_online_so_retirada').maybeSingle();
    const soRetirada = Number((soRetRow as { value?: unknown } | null)?.value) === 1;
    if (soRetirada) tipo_entrega = 'retirada';
    if (tipo_entrega === 'entrega' && !cliente_endereco) return json({ error: 'Informe o endereço.' }, 400);

    const ids = [...new Set(itensIn.map((i) => i.produto_id))];
    const { data: produtos, error: prodErr } = await admin.from('produtos').select(
      '*, produto_itens_acompanha(quantidade, itens_acompanha(*)), produto_itens_adicional(quantidade, itens_adicional(*))',
    ).in('id', ids);
    if (prodErr) throw prodErr;
    const byId = new Map((produtos ?? []).map((p: Record<string, unknown>) => [p.id as string, p]));

    const itens: {
      produto_id: string;
      quantidade: number;
      valor_unitario: number;
      observacao?: string;
      nome: string;
      adicionais?: { adicional_id: string; quantidade: number }[];
      extrasValor: number;
    }[] = [];
    for (const i of itensIn) {
      const p = byId.get(i.produto_id);
      if (!p) return json({ error: 'Produto não encontrado.' }, 400);
      const qtd = Math.floor(Number(i.quantidade) || 0);
      if (qtd < 1) return json({ error: 'Quantidade inválida.' }, 400);
      const min = Math.max(1, Math.floor(Number(p.quantidade_minima) || 1));
      const nome = String(p.nome || p.descricao || 'Produto').trim();
      if (qtd < min) return json({ error: `Pedido mínimo de ${min} unidades para ${nome}.` }, 400);
      if (p.visivel_loja_online === false) {
        return json({ error: `${nome} não está disponível na loja online.` }, 400);
      }
      if (p.ativo === false || Number(p.quantidade ?? 0) < qtd) {
        return json({ error: `${nome} sem estoque suficiente.` }, 400);
      }
      const linksAdic = Array.isArray(p.produto_itens_adicional) ? p.produto_itens_adicional as {
        quantidade: number;
        itens_adicional: { id: string; nome: string; codigo: string; valor: number; ativo: boolean } | null;
      }[] : [];
      let extrasValor = 0;
      for (const extra of i.adicionais ?? []) {
        const qExtra = Math.max(0, Math.floor(Number(extra.quantidade) || 0));
        if (qExtra < 1) continue;
        const link = linksAdic.find((l) => l.itens_adicional?.id === extra.adicional_id && l.itens_adicional?.ativo !== false);
        if (!link?.itens_adicional) continue;
        extrasValor += Number(link.itens_adicional.valor) * qExtra;
      }
      itens.push({
        produto_id: i.produto_id,
        quantidade: qtd,
        valor_unitario: precoOnline(p as { valor: number; em_promocao?: boolean; valor_promocional?: number }),
        observacao: i.observacao ? String(i.observacao) : undefined,
        nome,
        adicionais: i.adicionais,
        extrasValor,
      });
    }

    const { data: taxaRow } = await admin.from('config').select('value').eq('key', 'taxa_entrega').maybeSingle();
    const taxa = tipo_entrega === 'retirada' ? 0 : configNum((taxaRow as { value?: unknown } | null)?.value);
    const subtotal = itens.reduce((s, i) => s + i.quantidade * i.valor_unitario + i.extrasValor, 0);
    let desconto = 0;
    if (cupom_codigo) {
      const { data: cupomData } = await admin.from('cupons').select('*').ilike('codigo', cupom_codigo).eq('ativo', true).maybeSingle();
      const cupom = cupomData as {
        valido_ate: string;
        usos_restantes: number;
        porcentagem: number;
        valor_maximo?: number | null;
      } | null;
      if (cupom && new Date(cupom.valido_ate) >= new Date() && Number(cupom.usos_restantes) > 0) {
        desconto = (subtotal * Number(cupom.porcentagem)) / 100;
        if (cupom.valor_maximo != null) desconto = Math.min(desconto, Number(cupom.valor_maximo));
      }
    }
    const total = Math.max(0, subtotal - desconto + taxa);
    const amountCents = Math.round(total * 100);
    if (amountCents < 100) return json({ error: 'Valor mínimo para pagamento online é R$ 1,00.' }, 400);

    const p_itens = Object.entries(
      itens.reduce((acc: Record<string, number>, i) => {
        acc[i.produto_id] = (acc[i.produto_id] ?? 0) + i.quantidade;
        return acc;
      }, {}),
    ).map(([produto_id, quantidade]) => ({ produto_id, quantidade }));

    const { data: numero, error: numErr } = await admin.rpc('next_pedido_numero');
    if (numErr) throw numErr;

    const { data: pedido, error: pedErr } = await admin.from('pedidos').insert({
      numero,
      comanda_id: null,
      origem: 'online',
      status: 'aguardando_pagamento',
      cliente_nome,
      cliente_whatsapp,
      cliente_endereco: tipo_entrega === 'entrega' ? cliente_endereco : 'Retirada no local',
      ponto_referencia: tipo_entrega === 'entrega' ? ponto_referencia : null,
      forma_pagamento: 'PAGAR AGORA',
      tipo_entrega,
      observacoes,
      desconto,
      taxa_entrega: taxa,
      pedido_pago: false,
    }).select('id, numero').single();
    if (pedErr) throw pedErr;
    pedidoId = (pedido as { id: string }).id;

    const { data: insertedItens, error: itensErr } = await admin.from('pedido_itens').insert(
      itens.map((i) => ({
        pedido_id: pedidoId,
        produto_id: i.produto_id,
        quantidade: i.quantidade,
        valor_unitario: i.valor_unitario,
        observacao: i.observacao ?? null,
      })),
    ).select('id, produto_id, quantidade');
    if (itensErr) throw itensErr;
    const usedIds = new Set<string>();
    const acompRows: Record<string, unknown>[] = [];
    const adicRows: Record<string, unknown>[] = [];
    for (const src of itens) {
      const row = ((insertedItens ?? []) as { id: string; produto_id: string; quantidade: number }[])
        .find((r) => r.produto_id === src.produto_id && r.quantidade === src.quantidade && !usedIds.has(r.id));
      if (!row) continue;
      usedIds.add(row.id);
      const p = byId.get(src.produto_id);
      const linksAcomp = Array.isArray(p?.produto_itens_acompanha) ? p.produto_itens_acompanha as {
        quantidade: number;
        itens_acompanha: { codigo: string; nome: string; ativo: boolean } | null;
      }[] : [];
      for (const link of linksAcomp) {
        const item = link.itens_acompanha;
        if (!item || item.ativo === false) continue;
        const qtd = Math.max(1, Math.floor(Number(link.quantidade) || 1)) * src.quantidade;
        acompRows.push({ pedido_item_id: row.id, codigo: item.codigo, nome: item.nome, quantidade: qtd });
      }
      const linksAdic = Array.isArray(p?.produto_itens_adicional) ? p.produto_itens_adicional as {
        itens_adicional: { id: string; codigo: string; nome: string; valor: number; ativo: boolean } | null;
      }[] : [];
      for (const extra of src.adicionais ?? []) {
        const qExtra = Math.max(0, Math.floor(Number(extra.quantidade) || 0));
        if (qExtra < 1) continue;
        const link = linksAdic.find((l) => l.itens_adicional?.id === extra.adicional_id && l.itens_adicional?.ativo !== false);
        if (!link?.itens_adicional) continue;
        adicRows.push({
          pedido_item_id: row.id,
          codigo: link.itens_adicional.codigo,
          nome: link.itens_adicional.nome,
          quantidade: qExtra,
          valor_unitario: Number(link.itens_adicional.valor) || 0,
        });
      }
    }
    if (acompRows.length) {
      const { error } = await admin.from('pedido_item_acompanha').insert(acompRows);
      if (error) throw error;
    }
    if (adicRows.length) {
      const { error } = await admin.from('pedido_item_adicional').insert(adicRows);
      if (error) throw error;
    }

    const { error: estErr } = await admin.rpc('decrementar_estoque_itens', { p_itens });
    if (estErr) throw new Error(estErr.message ?? 'Erro ao atualizar estoque.');
    estoqueBaixado = true;

    const { apiKey, handle } = infinitepayCreds();
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const phoneDigits = cliente_whatsapp.replace(/\D/g, '');
    const phone = phoneDigits.length >= 10 ? `+55${phoneDigits.slice(-11)}` : undefined;
    const validUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const payload: Record<string, unknown> = {
      order_nsu: pedidoId,
      redirect_url: `${redirectOrigin}/obrigado`,
      webhook_url: `${supabaseUrl}/functions/v1/infinitepay-webhook`,
      webhook: {
        url: `${supabaseUrl}/functions/v1/infinitepay-webhook`,
        events: ['paid', 'canceled', 'refunded', 'payment_failed'],
      },
      items: [{ quantity: 1, price: amountCents, description: `Pedido #${(pedido as { numero: number }).numero}` }],
      customer: {
        name: cliente_nome,
        email: cliente_email,
        phone_number: phone,
      },
      options: {
        single_payment: true,
        require_delivery_address: false,
        payment_methods_enabled: ['credit_card', 'pix'],
        valid_until: validUntil,
      },
    };
    if (handle) payload.handle = handle;

    const ipRes = await fetch('https://api.checkout.infinitepay.io/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
      body: JSON.stringify(payload),
    });
    const ipBody = (await ipRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!ipRes.ok) {
      const msg = typeof ipBody.message === 'string' ? ipBody.message : typeof ipBody.error === 'string' ? ipBody.error : `InfinitePay ${ipRes.status}`;
      throw new Error(msg);
    }
    const { url, slug } = extractCheckoutUrl(ipBody);
    await admin.from('pedidos').update({
      infinitepay_checkout_url: url,
      infinitepay_slug: slug,
      updated_at: new Date().toISOString(),
    }).eq('id', pedidoId);

    return json({ url, pedido_id: pedidoId });
  } catch (e) {
    if (pedidoId) {
      const now = new Date().toISOString();
      if (estoqueBaixado) {
        await admin.rpc('restaurar_estoque_pedido', { p_pedido_id: pedidoId }).catch(() => {});
      }
      await admin.from('pedidos').update({
        status: 'cancelado',
        motivo_cancelamento: 'Falha ao criar link InfinitePay',
        cancelado_em: now,
        updated_at: now,
      }).eq('id', pedidoId).catch(() => {});
    }
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
