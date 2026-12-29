import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { createPedidoOnline, criarCheckoutInfinitePay, ehFormaPagarAgora, FORMA_PAGAR_AGORA, getProdutos, validarCupom } from '../../lib/api';
import { queryKeys } from '../../lib/queryClient';
import { precoVenda } from '../../types/database';
import type { SavedItem } from './Carrinho';
import { getCupomAplicado } from './Carrinho';
import { useLojaConfig } from '../../contexts/LojaConfigContext';
import { quantidadeMinimaLoja } from '../../lib/produtoLoja';
import { adicionaisDoProduto, totalAdicionaisCarrinho } from '../../lib/complementos';

const CART_KEY = 'lanchonete_cart';
const CLIENTE_KEY = 'lanchonete_cliente';

type SavedCliente = {
  nome?: string;
  whatsapp?: string;
  email?: string;
  endereco?: string;
  pontoReferencia?: string;
};

function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function observacaoFormaPagamento(forma: string): string {
  if (ehFormaPagarAgora(forma)) return 'via Pix ou crédito';
  const key = forma
    .trim()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
  if (key === 'dinheiro') return 'ao receber o pedido';
  if (key === 'pix') return 'receber chave pelo WhatsApp';
  if (key === 'credito' || key === 'debito') return 'Na maquininha ao receber';
  return '';
}

function getSavedCliente(): SavedCliente | null {
  try {
    const raw = localStorage.getItem(CLIENTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as SavedCliente;
    return null;
  } catch {
    return null;
  }
}

function mascaraWhatsApp(valor: string): string {
  const digitos = valor.replace(/\D/g, '').slice(0, 11);
  if (digitos.length <= 2) return digitos ? `(${digitos}` : '';
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}

function getCart(): SavedItem[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export default function LojaCheckout() {
  const navigate = useNavigate();
  const { loading: configLoading, lanchoneteAberta, soRetirada, formasPagamento, taxaEntrega, mensagemAbertura } = useLojaConfig();
  const [nome, setNome] = useState(() => getSavedCliente()?.nome ?? '');
  const [whatsapp, setWhatsapp] = useState(() => getSavedCliente()?.whatsapp ?? '');
  const [email, setEmail] = useState(() => getSavedCliente()?.email ?? '');
  const whatsappInputRef = useRef<HTMLInputElement | null>(null);
  const [tipoEntrega, setTipoEntrega] = useState<'entrega' | 'retirada'>('entrega');
  const [endereco, setEndereco] = useState(() => getSavedCliente()?.endereco ?? '');
  const [pontoReferencia, setPontoReferencia] = useState(() => getSavedCliente()?.pontoReferencia ?? '');
  const [formaPagamento, setFormaPagamento] = useState('');
  const [precisaTroco, setPrecisaTroco] = useState(false);
  const [trocoPara, setTrocoPara] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [cupom, setCupom] = useState(() => getCupomAplicado()?.codigo ?? '');
  const [cupomValidado, setCupomValidado] = useState<{ codigo: string; porcentagem: number; valorMaximo?: number } | null>(null);
  const [cupomErro, setCupomErro] = useState('');
  const [cupomLoading, setCupomLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [popupConfirmWhats, setPopupConfirmWhats] = useState(false);
  const [whatsappDraft, setWhatsappDraft] = useState('');
  const cupomDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const produtosQuery = useQuery({ queryKey: queryKeys.produtos(true), queryFn: () => getProdutos(true) });
  const produtosCompletos = produtosQuery.data ?? [];
  const produtos = produtosCompletos.map((p) => ({ id: p.id, valor: precoVenda(p, 'online') }));

  const cart = getCart();
  const bloqueado = !configLoading && lanchoneteAberta === false
    ? { motivo: mensagemAbertura ? `A lanchonete está fechada para pedidos online. ${mensagemAbertura.charAt(0).toLowerCase() + mensagemAbertura.slice(1)}.` : 'A lanchonete está fechada para pedidos online no momento. Tente novamente mais tarde.' }
    : null;

  // Campos nome/whatsapp/endereco/pontoReferencia já são inicializados do localStorage.

  useEffect(() => {
    if (soRetirada) setTipoEntrega('retirada');
  }, [soRetirada]);

  useEffect(() => {
    const codigo = cupom.trim();
    if (!codigo) {
      setCupomValidado(null);
      setCupomErro('');
      return;
    }
    if (cupomDebounceRef.current) clearTimeout(cupomDebounceRef.current);
    setCupomLoading(true);
    setCupomErro('');
    cupomDebounceRef.current = setTimeout(async () => {
      cupomDebounceRef.current = null;
      const result = await validarCupom(codigo);
      setCupomLoading(false);
      if ('cupom' in result) {
        setCupomValidado({
          codigo: result.cupom.codigo,
          porcentagem: Number(result.cupom.porcentagem),
          ...(result.cupom.valor_maximo != null && { valorMaximo: Number(result.cupom.valor_maximo) }),
        });
        setCupomErro('');
      } else {
        setCupomValidado(null);
        setCupomErro(result.error);
      }
    }, 500);
    return () => {
      if (cupomDebounceRef.current) clearTimeout(cupomDebounceRef.current);
    };
  }, [cupom]);

  const formasCheckout = (() => {
    const rest: string[] = [];
    let temPagarAgora = false;
    for (const f of formasPagamento) {
      if (ehFormaPagarAgora(f)) temPagarAgora = true;
      else rest.push(f);
    }
    return temPagarAgora ? [FORMA_PAGAR_AGORA, ...rest] : rest;
  })();

  useEffect(() => {
    if (!formaPagamento) return;
    const ok = formasPagamento.some(
      (f) => f === formaPagamento || (ehFormaPagarAgora(f) && ehFormaPagarAgora(formaPagamento)),
    );
    if (!ok) setFormaPagamento('');
  }, [formasPagamento, formaPagamento]);

  const byId: Record<string, number> = {};
  produtos.forEach((p) => { byId[p.id] = Number.isFinite(Number(p.valor)) ? Number(p.valor) : 0; });
  const produtoCompletoPorId = Object.fromEntries(produtosCompletos.map((p) => [p.id, p]));
  const rawSubtotal = cart.reduce((s, i) => {
    const extras = totalAdicionaisCarrinho(i.adicionais, adicionaisDoProduto(produtoCompletoPorId[i.produto_id]));
    return s + (byId[i.produto_id] ?? 0) * (i.quantidade || 0) + extras;
  }, 0);
  const subtotal = Number.isFinite(rawSubtotal) ? rawSubtotal : 0;
  let rawDesconto = cupomValidado ? (subtotal * Number(cupomValidado.porcentagem)) / 100 : 0;
  if (cupomValidado?.valorMaximo != null) rawDesconto = Math.min(rawDesconto, cupomValidado.valorMaximo);
  const desconto = Number.isFinite(rawDesconto) ? rawDesconto : 0;
  const taxaNum = tipoEntrega === 'entrega' && taxaEntrega != null ? Number(taxaEntrega) : 0;
  const taxa = Number.isFinite(taxaNum) ? taxaNum : 0;
  const totalPedido = Math.max(0, (subtotal - desconto + taxa)) || 0;

  if (configLoading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <p className="text-stone-500">Carregando...</p>
      </div>
    );
  }
  if (cart.length === 0 && !submitting) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="text-center">
          <p className="text-stone-600 mb-4">Carrinho vazio.</p>
          <Link to="/" className="text-amber-600 hover:underline">Voltar ao cardápio</Link>
        </div>
      </div>
    );
  }

  if (bloqueado) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="max-w-md text-center rounded-xl bg-red-50 border border-red-200 p-6">
          <p className="font-medium text-red-800 mb-2">Lanchonete fechada</p>
          <p className="text-stone-700 mb-4">{bloqueado.motivo}</p>
          <Link to="/" className="text-amber-600 hover:underline">Voltar ao cardápio</Link>
        </div>
      </div>
    );
  }

  const enviarPedidoOnline = async (whatsToUse: string) => {
    setSubmitting(true);
    try {
      const byId: Record<string, number> = {};
      produtos.forEach((p) => { byId[p.id] = Number.isFinite(Number(p.valor)) ? Number(p.valor) : 0; });
      const itens = cart.filter((i) => byId[i.produto_id] != null).map((i) => ({
        produto_id: i.produto_id,
        quantidade: i.quantidade,
        valor_unitario: byId[i.produto_id],
        observacao: i.observacao || undefined,
        adicionais: i.adicionais?.filter((a) => a.quantidade > 0),
      }));
      if (itens.length === 0) throw new Error('Nenhum item válido no carrinho.');

      const dadosCliente = {
        nome,
        whatsapp: whatsToUse,
        email: email.trim(),
        endereco: tipoEntrega === 'entrega' ? endereco : '',
        pontoReferencia,
      } satisfies SavedCliente;

      if (ehFormaPagarAgora(formaPagamento)) {
        const { url } = await criarCheckoutInfinitePay({
          cliente_nome: nome,
          cliente_whatsapp: whatsToUse,
          cliente_email: email.trim(),
          cliente_endereco: tipoEntrega === 'entrega' ? endereco : 'Retirada no local',
          ponto_referencia: tipoEntrega === 'entrega' && pontoReferencia ? pontoReferencia : undefined,
          tipo_entrega: tipoEntrega,
          observacoes: observacoes || undefined,
          cupom_codigo: cupomValidado ? cupomValidado.codigo : undefined,
          itens: itens.map(({ produto_id, quantidade, observacao, adicionais }) => ({ produto_id, quantidade, observacao, adicionais })),
        });
        localStorage.setItem(CLIENTE_KEY, JSON.stringify(dadosCliente));
        localStorage.removeItem(CART_KEY);
        window.location.assign(url);
        return;
      }

      await createPedidoOnline(
        {
          cliente_nome: nome,
          cliente_whatsapp: whatsToUse,
          cliente_endereco: tipoEntrega === 'entrega' ? endereco : 'Retirada no local',
          ponto_referencia: tipoEntrega === 'entrega' && pontoReferencia ? pontoReferencia : undefined,
          forma_pagamento: formaPagamento,
          tipo_entrega: tipoEntrega,
          troco_para: formaPagamento === 'Dinheiro' && precisaTroco && trocoPara ? Number(trocoPara) : undefined,
          observacoes: observacoes || undefined,
          cupom_codigo: cupomValidado ? cupomValidado.codigo : undefined,
          itens,
        },
        { allowed: true, taxaEntrega: taxaEntrega ?? undefined },
      );

      localStorage.setItem(CLIENTE_KEY, JSON.stringify(dadosCliente));
      localStorage.removeItem(CART_KEY);
      navigate('/obrigado');
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (lanchoneteAberta !== true) {
      setError(mensagemAbertura ? `A lanchonete está fechada para pedidos online. ${mensagemAbertura.charAt(0).toLowerCase() + mensagemAbertura.slice(1)}.` : 'A lanchonete está fechada para pedidos online no momento. Tente novamente mais tarde.');
      return;
    }

    const nomeTrim = nome.trim();
    const whatsTrim = (whatsappDraft || whatsapp).trim();
    const formaTrim = formaPagamento.trim();
    const enderecoTrim = endereco.trim();

    if (!nomeTrim) {
      setError('Informe seu nome.');
      return;
    }
    if (!whatsTrim) {
      setError('Informe o número do WhatsApp.');
      return;
    }
    const emailTrim = email.trim();
    if (!emailTrim) {
      setError('Informe o e-mail.');
      return;
    }
    if (!emailValido(emailTrim)) {
      setError('Informe um e-mail válido.');
      return;
    }
    if (!formaTrim) {
      setError('Selecione a forma de pagamento.');
      return;
    }
    if (tipoEntrega === 'entrega' && !enderecoTrim) {
      setError('Informe o endereço.');
      return;
    }

    const produtoPorId = Object.fromEntries(produtosCompletos.map((p) => [p.id, p]));
    for (const item of cart) {
      const produto = produtoPorId[item.produto_id];
      if (!produto) continue;
      const min = quantidadeMinimaLoja(produto);
      if (item.quantidade < min) {
        const nomeProduto = (produto.nome?.trim() || produto.descricao || 'este produto').trim();
        setError(`Pedido mínimo de ${min} unidades para ${nomeProduto}.`);
        return;
      }
    }

    setWhatsappDraft(whatsapp);
    setPopupConfirmWhats(true);
  };

  const handleConfirmWhatsApp = async () => {
    const whatsTrim = (whatsappDraft || '').trim();
    if (!whatsTrim) {
      setError('Informe o número do WhatsApp.');
      return;
    }

    setPopupConfirmWhats(false);
    setWhatsapp(whatsappDraft);
    await enviarPedidoOnline(whatsTrim);
  };

  const handleBackToFormEdit = () => {
    setPopupConfirmWhats(false);
    setError('');
    setWhatsapp(whatsappDraft);
    setTimeout(() => {
      whatsappInputRef.current?.focus();
      // Ajuda em iOS/Android: deixa o cursor no final do texto.
      try {
        const el = whatsappInputRef.current;
        if (el) el.setSelectionRange?.(el.value.length, el.value.length);
      } catch {
        //
      }
    }, 0);
  };

  const whatsMudouNoModal = whatsappDraft.trim() !== whatsapp.trim();
  const whatsDraftDigits = whatsappDraft.replace(/\D/g, '');
  const whatsDraftTemQuantidadeCorreta = whatsDraftDigits.length === 11;

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white px-4 py-4">
        <Link to="/carrinho" className="text-amber-600 hover:underline">← Voltar ao carrinho</Link>
        <h1 className="text-xl font-bold text-stone-800 mt-2">Finalizar pedido</h1>
      </header>
      <main className="mx-auto max-w-lg px-4 py-6">
        {soRetirada && (
          <p className="mb-4 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            No momento, pedidos estão disponíveis apenas para retirada no local.
          </p>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-stone-600">Nome *</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
          </div>
          <div>
            <label className="block text-sm font-medium text-stone-600">WhatsApp *</label>
            <input
              ref={whatsappInputRef}
              type="tel"
              inputMode="numeric"
              value={whatsapp}
              onChange={(e) => setWhatsapp(mascaraWhatsApp(e.target.value))}
              required
              placeholder="(00) 00000-0000"
              maxLength={15}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-stone-600">E-mail *</label>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="seu@email.com"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-stone-600">Como deseja receber? *</label>
            <div className="mt-2 flex gap-4 flex-wrap">
              {!soRetirada && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="tipoEntrega" value="entrega" checked={tipoEntrega === 'entrega'} onChange={() => setTipoEntrega('entrega')} className="border-stone-300" />
                  <span>Entrega</span>
                  {taxaEntrega !== null && Number.isFinite(taxaEntrega) && taxaEntrega > 0 && <span className="text-stone-500 text-sm">(taxa R$ {taxaEntrega.toFixed(2)})</span>}
                </label>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="tipoEntrega" value="retirada" checked={tipoEntrega === 'retirada'} onChange={() => setTipoEntrega('retirada')} className="border-stone-300" />
                <span>Retirada no local (grátis)</span>
              </label>
            </div>
          </div>
          {tipoEntrega === 'entrega' && (
            <>
              <div>
                <label className="block text-sm font-medium text-stone-600">Endereço *</label>
                <textarea value={endereco} onChange={(e) => setEndereco(e.target.value)} required rows={2} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Rua, número, bairro, complemento" />
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Ponto de referência</label>
                <input value={pontoReferencia} onChange={(e) => setPontoReferencia(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: próximo ao mercado, casa com portão azul" />
              </div>
            </>
          )}
          <div>
            <label className="block text-sm font-medium text-stone-600">Forma de pagamento *</label>
            <select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2">
              <option value="">Selecione</option>
              {formasCheckout.map((f) => {
                const obs = observacaoFormaPagamento(f);
                return (
                  <option key={f} value={f}>{obs ? `${f} (${obs})` : f}</option>
                );
              })}
            </select>
          </div>
          {formaPagamento === 'Dinheiro' && (
            <>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="precisaTroco" checked={precisaTroco} onChange={(e) => setPrecisaTroco(e.target.checked)} className="rounded border-stone-300" />
                <label htmlFor="precisaTroco" className="text-sm font-medium text-stone-600">Necessita de troco?</label>
              </div>
              {precisaTroco && (
                <div>
                  <label className="block text-sm font-medium text-stone-600">Para quanto? (R$)</label>
                  <input type="number" step="0.01" min="0" value={trocoPara} onChange={(e) => setTrocoPara(e.target.value)} placeholder="Ex: 50" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
                </div>
              )}
            </>
          )}
          <div>
            <label className="block text-sm font-medium text-stone-600">Observações do pedido</label>
            <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: tirar cebola, ponto da carne..." />
          </div>
          <div>
            <label className="block text-sm font-medium text-stone-600">Cupom de desconto</label>
            <input value={cupom} onChange={(e) => setCupom(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Código do cupom" />
            {cupomLoading && <p className="mt-1 text-sm text-stone-500">Verificando cupom...</p>}
            {cupomErro && <p className="mt-1 text-sm text-red-600">{cupomErro}</p>}
            {cupomValidado && !cupomErro && <p className="mt-1 text-sm text-green-600">Cupom {cupomValidado.codigo} aplicado ({cupomValidado.porcentagem}% de desconto).</p>}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="rounded-xl bg-stone-100 p-4 mb-4">
            <div className="flex justify-between text-sm text-stone-600"><span>Subtotal</span><span>R$ {(Number.isFinite(subtotal) ? subtotal : 0).toFixed(2)}</span></div>
            {desconto > 0 && <div className="flex justify-between text-sm text-amber-700"><span>Desconto (cupom)</span><span>- R$ {(Number.isFinite(desconto) ? desconto : 0).toFixed(2)}</span></div>}
            {taxa > 0 && <div className="flex justify-between text-sm text-stone-600"><span>Taxa de entrega</span><span>R$ {(Number.isFinite(taxa) ? taxa : 0).toFixed(2)}</span></div>}
            <div className="flex justify-between font-semibold text-stone-800 mt-2 pt-2 border-t border-stone-200"><span>Total</span><span>R$ {(Number.isFinite(totalPedido) ? totalPedido : 0).toFixed(2)}</span></div>
          </div>
          <button type="submit" disabled={submitting} className="w-full rounded-lg bg-amber-600 py-3 font-medium text-white hover:bg-amber-700 disabled:opacity-50">
            {submitting
              ? (ehFormaPagarAgora(formaPagamento) ? 'Abrindo pagamento...' : 'Enviando...')
              : ehFormaPagarAgora(formaPagamento)
                ? `PAGAR AGORA - Total R$ ${(Number.isFinite(totalPedido) ? totalPedido : 0).toFixed(2)}`
                : `Confirmar pedido - Total R$ ${(Number.isFinite(totalPedido) ? totalPedido : 0).toFixed(2)}`}
          </button>
        </form>
      </main>

      {popupConfirmWhats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-2">
              <h3 className="font-semibold text-stone-800">Confirmar WhatsApp</h3>
              <button
                type="button"
                onClick={handleBackToFormEdit}
                disabled={submitting}
                className="rounded-lg border border-stone-200 px-3 py-1 text-sm text-stone-600 hover:bg-stone-50"
                aria-label="Fechar"
                title="Fechar"
              >
                X
              </button>
            </div>
            <p className="text-sm text-stone-600 mb-4">Confirme o número do WhatsApp para contato do pedido. Você pode editar.</p>

            <div className="mb-4">
              <label className="block text-sm font-medium text-stone-600 mb-1">WhatsApp *</label>
              <input
                type="tel"
                inputMode="numeric"
                value={whatsappDraft}
                onChange={(e) => setWhatsappDraft(mascaraWhatsApp(e.target.value))}
                required
                placeholder="(00) 00000-0000"
                maxLength={15}
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>

            {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

            <button
              type="button"
              onClick={handleConfirmWhatsApp}
              disabled={submitting}
              className="w-full rounded-lg bg-amber-600 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {whatsMudouNoModal
                ? whatsDraftTemQuantidadeCorreta
                  ? 'Agora sim está correto'
                  : 'Alterando número'
                : 'Sim! Está correto'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
