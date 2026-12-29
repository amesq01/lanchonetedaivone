import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ShoppingCart, Trash2, X } from 'lucide-react';
import { getProdutosLojaOnline, getCategorias } from '../../lib/api';
import { queryKeys } from '../../lib/queryClient';
import { produtoIndisponivelNoCardapio, quantidadeMinimaLoja } from '../../lib/produtoLoja';
import type { ProdutoWithCategorias } from '../../types/database';
import type { Categoria } from '../../types/database';
import { precoBase, precoVenda, emPromocaoPorOrigem, imagensProduto } from '../../types/database';
import { getCart, type SavedItem } from './Carrinho';
import { acompanhamentosDoProduto, adicionaisDoProduto, linhaAcompanha, qtdAcompanhaTotal, totalAdicionaisCarrinho } from '../../lib/complementos';
import { CopaBrasilHeaderBg } from '../../components/loja/CopaBrasilHeaderBg';
import { isTemaCopaMundialAtivo } from '../../lib/temaCopa';
import { useLojaConfig } from '../../contexts/LojaConfigContext';

const CART_KEY = 'lanchonete_cart';

/** Nome exibido no cardápio (loja): prioriza nome, senão descrição. */
function nomeCardapioLoja(p: ProdutoWithCategorias): string {
  return (p.nome?.trim() || p.descricao || '').trim();
}

/** Ordem alfabética (pt-BR) pelo nome exibido no cardápio. */
function ordenarProdutosLojaAlfabetico(lista: ProdutoWithCategorias[]): ProdutoWithCategorias[] {
  return [...lista].sort((a, b) =>
    nomeCardapioLoja(a).localeCompare(nomeCardapioLoja(b), 'pt-BR', { sensitivity: 'base' })
  );
}

function LojaLoading() {
  const emojis = ['🍔', '🍣', '🍤', '🍟'];
  return (
    <div className="fixed inset-0 z-50 flex min-h-screen flex-col items-center justify-center gap-8 bg-gradient-to-b from-amber-50 via-orange-50 to-stone-100">
      {/* Prato girando (decorativo) */}
      <div
        className="absolute h-48 w-48 rounded-full border-4 border-amber-200/60 border-dashed opacity-60"
        style={{ animation: 'loading-plate-spin 4s linear infinite' }}
      />
      <div
        className="absolute h-40 w-40 rounded-full border-2 border-amber-300/40"
        style={{ animation: 'loading-plate-spin 6s linear infinite reverse' }}
      />

      <div
        className="relative z-10 flex flex-col items-center gap-6"
        style={{ animation: 'loading-bounce-in 0.6s ease-out both' }}
      >
        <h1 className="text-2xl font-bold tracking-tight text-stone-800 sm:text-3xl">
          Lanchonete Terra e Mar
        </h1>
        <p
          className="text-sm font-medium text-amber-800/90 sm:text-base"
          style={{ animation: 'loading-pulse-text 1.2s ease-in-out infinite' }}
        >
          Montando o cardápio...
        </p>

        {/* Emojis flutuando em onda */}
        <div className="flex items-center justify-center gap-4 sm:gap-6">
          {emojis.map((emoji, i) => (
            <span
              key={i}
              className="text-4xl drop-shadow-sm sm:text-5xl"
              style={{
                animation: 'loading-float 1.8s ease-in-out infinite',
                animationDelay: `${i * 0.2}s`,
              }}
            >
              {emoji}
            </span>
          ))}
        </div>

        {/* Hashi decorativo */}
        <div
          className="mt-2 flex gap-1 opacity-70"
          style={{ animation: 'loading-float 2s ease-in-out infinite' }}
        >
          <span className="text-2xl">🥢</span>
        </div>
      </div>
    </div>
  );
}

function saveCart(items: SavedItem[]) {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
}

export default function LojaOnline() {
  const { lanchoneteAberta, soRetirada, mensagemAbertura } = useLojaConfig();
  const categoriasQuery = useQuery({ queryKey: queryKeys.categorias, queryFn: getCategorias });
  const produtosQuery = useQuery({ queryKey: queryKeys.produtosLojaOnline, queryFn: getProdutosLojaOnline });

  const categorias = categoriasQuery.data ?? [];
  const produtos = produtosQuery.data ?? [];
  const loading = categoriasQuery.isLoading || produtosQuery.isLoading;
  const erro =
    categoriasQuery.isError && categoriasQuery.error
      ? (categoriasQuery.error as Error).message
      : produtosQuery.isError && produtosQuery.error
        ? (produtosQuery.error as Error).message
        : null;
  const refetchCardapio = useCallback(() => {
    categoriasQuery.refetch();
    produtosQuery.refetch();
  }, [categoriasQuery, produtosQuery]);

  const [cartCount, setCartCount] = useState(0);
  const [qtyByProd, setQtyByProd] = useState<Record<string, number>>({});
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(null);
  const [modalProduto, setModalProduto] = useState<ProdutoWithCategorias | null>(null);

  const refreshCartCount = useCallback(() => {
    const cart = getCart();
    setCartCount(cart.reduce((s, i) => s + i.quantidade, 0));
  }, []);

  useEffect(() => {
    if (produtosQuery.data && produtosQuery.data.length > 0) {
      const cart = getCart();
      const byProd: Record<string, number> = {};
      cart.forEach((i) => {
        byProd[i.produto_id] = (byProd[i.produto_id] ?? 0) + i.quantidade;
      });
      setQtyByProd(byProd);
      setCartCount(cart.reduce((s, i) => s + i.quantidade, 0));
    }
  }, [produtosQuery.data]);

  useEffect(() => {
    const onStorage = () => refreshCartCount();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshCartCount]);

  function updateQtyInCart(produto: ProdutoWithCategorias, newQty: number) {
    const cart = getCart();
    const cur = cart.find((x) => x.produto_id === produto.id)?.quantidade ?? 0;
    const min = quantidadeMinimaLoja(produto);
    if (produtoIndisponivelNoCardapio(produto) && newQty > cur) {
      newQty = cur;
    }
    if (newQty > 0 && newQty < min) {
      newQty = cur === 0 ? min : 0;
    }
    if (newQty <= 0) {
      const filtered = cart.filter((x) => x.produto_id !== produto.id);
      saveCart(filtered);
      setQtyByProd((prev) => ({ ...prev, [produto.id]: 0 }));
    } else {
      const exist = cart.find((x) => x.produto_id === produto.id);
      if (exist) {
        exist.quantidade = newQty;
      } else {
        cart.push({ produto_id: produto.id, quantidade: newQty, observacao: '' });
      }
      saveCart(cart);
      setQtyByProd((prev) => ({ ...prev, [produto.id]: newQty }));
    }
    const updated = getCart();
    setCartCount(updated.reduce((s, i) => s + i.quantidade, 0));
  }

  function removeFromCart(produto: ProdutoWithCategorias) {
    updateQtyInCart(produto, 0);
  }

  function openModal(produto: ProdutoWithCategorias) {
    setModalProduto(produto);
  }

  function addToCartFromModal(produto: ProdutoWithCategorias, quantidade: number, extras: Record<string, number>) {
    const extrasArr = Object.entries(extras)
      .filter(([, q]) => q > 0)
      .map(([adicional_id, qtd]) => ({ adicional_id, quantidade: qtd }));
    const cart = getCart();
    const exist = cart.find((x) => x.produto_id === produto.id);
    const min = quantidadeMinimaLoja(produto);
    if (produtoIndisponivelNoCardapio(produto)) return;
    const qty = quantidade > 0 && quantidade < min ? min : quantidade;
    if (qty <= 0) {
      saveCart(cart.filter((x) => x.produto_id !== produto.id));
      setQtyByProd((prev) => ({ ...prev, [produto.id]: 0 }));
    } else if (exist) {
      exist.quantidade = qty;
      exist.adicionais = extrasArr;
      saveCart(cart);
      setQtyByProd((prev) => ({ ...prev, [produto.id]: qty }));
    } else {
      cart.push({ produto_id: produto.id, quantidade: qty, observacao: '', adicionais: extrasArr });
      saveCart(cart);
      setQtyByProd((prev) => ({ ...prev, [produto.id]: qty }));
    }
    setCartCount(getCart().reduce((s, i) => s + i.quantidade, 0));
  }

  const promocoesCategoriaId = categorias.find((c) => c.nome.toUpperCase() === 'PROMOÇÕES')?.id ?? null;

  const byCategoria = (categoriaId: string | null) => {
    if (categoriaId === promocoesCategoriaId) {
      return produtos.filter((p) => p.em_promocao === true);
    }
    return produtos.filter((p) => {
      const ids = (p.produto_categorias ?? []).map((pc) => pc.categoria_id);
      if (ids.length === 0) return false; // ignora produtos sem categoria
      if (categoriaId === null) return true; // "Todos" = todas as categorias (exceto promoções tratadas acima)
      return ids.includes(categoriaId);
    });
  };

  const categoriasComProdutos = categorias.filter((c) => {
    if (c.nome.toUpperCase() === 'PROMOÇÕES') return produtos.some((p) => p.em_promocao === true);
    return byCategoria(c.id).length > 0;
  });
  const exibirCategoria = (cat: Categoria) =>
    categoriaSelecionada === cat.id || (categoriaSelecionada === null && cat.nome.toUpperCase() !== 'PROMOÇÕES');
  const categoriaVazia =
    categoriaSelecionada !== null && byCategoria(categoriaSelecionada).length === 0;

  if (loading && !erro) return <LojaLoading />;

  const temaCopa = isTemaCopaMundialAtivo();

  if (erro) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-stone-50 px-4">
        <p className="text-center text-stone-600">{erro}</p>
        <button
          type="button"
          onClick={refetchCardapio}
          className="rounded-lg bg-amber-600 px-4 py-2 text-white font-medium hover:bg-amber-700"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <header
        className={
          temaCopa
            ? 'sticky top-0 z-10 overflow-hidden border-b-2 border-yellow-400/60 shadow-md shadow-green-900/10'
            : 'sticky top-0 z-10 border-b border-stone-200 bg-white/95 backdrop-blur'
        }
      >
        {temaCopa && <CopaBrasilHeaderBg />}
        <div className={`mx-auto max-w-4xl px-4 py-4 ${temaCopa ? 'relative z-10' : ''}`}>
          {temaCopa && (
            <p className="copa-header-badge mb-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-lg sm:text-xs">
              <span className="copa-header-badge__icon" aria-hidden>
                ⚽
              </span>
              Copa do Mundo · Viva o Brasil
              <span className="copa-header-badge__icon" aria-hidden>
                🇧🇷
              </span>
            </p>
          )}
          <div className="flex items-center justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
              <h1 className={`text-xl font-bold ${temaCopa ? 'text-stone-900 drop-shadow-sm' : 'text-stone-800'}`}>
                Lanchonete Terra e Mar
              </h1>
              {lanchoneteAberta !== null && (
                <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${lanchoneteAberta ? 'text-green-600' : 'text-red-600'}`}>
                  <span className={`h-2 w-2 rounded-full flex-shrink-0 ${lanchoneteAberta ? 'bg-green-500' : 'bg-red-500'}`} />
                  {lanchoneteAberta ? 'Aberto' : 'Fechado'} para pedidos
                  {mensagemAbertura && !lanchoneteAberta && (
                    <span className="text-stone-500 font-normal"> – {mensagemAbertura}</span>
                  )}
                </span>
              )}
            </div>
            <Link
              to="/carrinho"
              className="flex items-center gap-2 rounded-full bg-amber-600 pl-3 pr-4 py-2 text-white hover:bg-amber-700 sm:pl-4"
              aria-label={cartCount > 0 ? `Carrinho com ${cartCount} itens` : 'Carrinho'}
            >
              {cartCount > 0 && (
                <span className="flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-white px-1 text-xs font-bold text-amber-600 shadow">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
              <ShoppingCart className="h-5 w-5 flex-shrink-0" />
              <span className="hidden sm:inline">Finalizar carrinho</span>
            </Link>
          </div>
          {soRetirada && (
            <p className="mt-2 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
              No momento, pedidos estão disponíveis apenas para retirada no local.
            </p>
          )}
          <nav
            className={
              temaCopa
                ? 'mt-3 flex flex-wrap gap-2 rounded-xl border border-white/50 bg-white/60 px-2 py-2 shadow-sm backdrop-blur-sm sm:px-3'
                : 'mt-3 flex flex-wrap gap-2 border-t border-stone-100 pt-3'
            }
          >
            <button
              type="button"
              onClick={() => setCategoriaSelecionada(null)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${categoriaSelecionada === null ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
            >
              Todos
            </button>
            {categorias.map((cat) => {
              const isPromocoes = cat.nome.toUpperCase() === 'PROMOÇÕES';
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoriaSelecionada(cat.id)}
                  className={
                    isPromocoes
                      ? `rounded-full px-3 py-1.5 text-sm font-semibold transition shadow-md ${categoriaSelecionada === cat.id
                        ? 'bg-gradient-to-r from-red-500 to-amber-500 text-white ring-2 ring-amber-300 ring-offset-2'
                        : 'bg-gradient-to-r from-red-400 to-amber-400 text-white hover:from-red-500 hover:to-amber-500 hover:shadow-lg'}`
                      : `rounded-full px-3 py-1.5 text-sm font-medium transition ${categoriaSelecionada === cat.id ? 'bg-amber-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`
                  }
                >
                  {isPromocoes && <span className="mr-1" aria-hidden>🔥</span>}
                  {cat.nome}
                </button>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-2 py-4 sm:px-4 sm:py-6">
        {categoriasComProdutos.filter(exibirCategoria).map((cat) => (
          <section key={cat.id} className="mb-4 sm:mb-8">
            <h2 className="mb-2 sm:mb-4 text-lg font-semibold text-stone-800">{cat.nome}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4 items-stretch">
              {ordenarProdutosLojaAlfabetico(byCategoria(cat.id)).map((p) => (
                <CardProduto key={p.id} produto={p} qty={qtyByProd[p.id] ?? 0} onOpenModal={() => openModal(p)} onRemove={() => removeFromCart(p)} />
              ))}
            </div>
          </section>
        ))}
        {modalProduto && (
          <ModalProduto
            key={modalProduto.id}
            produto={modalProduto}
            qtyInCart={qtyByProd[modalProduto.id] ?? 0}
            onAdd={(qty, extras) => {
              addToCartFromModal(modalProduto, qty, extras);
              setModalProduto(null);
            }}
            onClose={() => setModalProduto(null)}
          />
        )}
        {categoriaVazia && (
          <p className="text-stone-500">Nenhum produto nesta categoria.</p>
        )}
        {produtos.length === 0 && <p className="text-stone-500">Nenhum produto disponível.</p>}
      </main>
    </div>
  );
}

function ModalProduto({
  produto,
  qtyInCart,
  onAdd,
  onClose,
}: {
  produto: ProdutoWithCategorias;
  qtyInCart: number;
  onAdd: (qty: number, extras: Record<string, number>) => void;
  onClose: () => void;
}) {
  const preco = precoVenda(produto, 'online');
  const emPromo = emPromocaoPorOrigem(produto, 'online');
  const minQty = quantidadeMinimaLoja(produto);
  const indisponivel = produtoIndisponivelNoCardapio(produto);
  const fotos = imagensProduto(produto);
  const [idx, setIdx] = useState(0);
  const [qty, setQty] = useState(() => (qtyInCart > 0 ? qtyInCart : minQty));
  const indice = Math.min(idx, Math.max(0, fotos.length - 1));
  const urlAtual = fotos[indice];
  const acompanha = acompanhamentosDoProduto(produto);
  const adicionais = adicionaisDoProduto(produto);
  const [extras, setExtras] = useState<Record<string, number>>(() => {
    const o: Record<string, number> = {};
    for (const a of getCart().find((x) => x.produto_id === produto.id)?.adicionais ?? []) {
      o[a.adicional_id] = a.quantidade;
    }
    return o;
  });

  const extrasLista = Object.entries(extras).map(([adicional_id, quantidade]) => ({ adicional_id, quantidade }));
  const extrasTotal = totalAdicionaisCarrinho(extrasLista, adicionais);
  const totalLinha = preco * qty + extrasTotal;
  const podeAdicionar = !indisponivel && qty >= minQty;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="modal-produto-titulo">
      <div className="bg-white rounded-2xl shadow-xl max-w-[420px] w-full h-[90vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="relative flex-shrink-0">
          <button type="button" onClick={onClose} className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center text-stone-600 hover:text-stone-800" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
          <div className="aspect-square w-full max-h-72 bg-stone-100 flex items-center justify-center text-stone-400 overflow-hidden relative">
            {urlAtual ? <img src={urlAtual} alt="" className={`w-full h-full object-contain object-center ${indisponivel ? 'opacity-50' : ''}`} /> : 'Sem imagem'}
            {indisponivel && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/35 px-3">
                <span className="rounded-lg bg-white/95 px-3 py-2 text-center text-sm font-semibold text-stone-800 shadow-sm">
                  Indisponível no momento
                </span>
              </div>
            )}
            {fotos.length > 1 && (
              <>
                <button type="button" onClick={(e) => { e.stopPropagation(); setIdx((i) => (i - 1 + fotos.length) % fotos.length); }} className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center text-stone-600" aria-label="Imagem anterior"><ChevronLeft className="w-5 h-5" /></button>
                <button type="button" onClick={(e) => { e.stopPropagation(); setIdx((i) => (i + 1) % fotos.length); }} className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white shadow flex items-center justify-center text-stone-600" aria-label="Próxima imagem"><ChevronRight className="w-5 h-5" /></button>
                <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5">
                  {fotos.map((_, i) => (
                    <button key={i} type="button" onClick={(e) => { e.stopPropagation(); setIdx(i); }} className={`w-2 h-2 rounded-full transition ${i === indice ? 'bg-amber-500 scale-110' : 'bg-white/80 hover:bg-white'}`} aria-label={`Ver imagem ${i + 1}`} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="p-5 overflow-y-auto flex-1">
          <h2 id="modal-produto-titulo" className="text-xl font-semibold text-stone-800">{produto.nome || produto.descricao}</h2>
          {produto.nome && produto.descricao && <p className="mt-1 text-stone-600">{produto.descricao}</p>}
          {produto.ingredientes && (
            <p className="mt-3 text-sm text-stone-600"><span className="font-medium text-stone-700">Ingredientes:</span> {produto.ingredientes}</p>
          )}
          {acompanha.length > 0 && (
            <p className="mt-3 text-sm text-stone-600">
              <span className="font-medium text-stone-700">Acompanha{qty > 1 ? ` (${qty} un.)` : ''}:</span>{' '}
              {acompanha.map(({ item, quantidade }) => linhaAcompanha(item.nome, qtdAcompanhaTotal(quantidade, Math.max(1, qty)))).join(', ')}
            </p>
          )}
          {adicionais.length > 0 && (
            <div className="mt-4">
              <p className="rounded-lg bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900">Adicionais</p>
              <ul className="mt-1 space-y-1.5">
                {adicionais.map(({ item, quantidadePadrao }) => {
                  const q = extras[item.id] ?? 0;
                  return (
                    <li key={item.id} className="flex items-center gap-2 text-sm text-stone-700">
                      <span className="flex-1 min-w-0">
                        {item.nome}
                        <span className="text-xs text-stone-500"> · R$ {Number(item.valor).toFixed(2)}</span>
                      </span>
                      <button type="button" onClick={() => setExtras({ ...extras, [item.id]: Math.max(0, q - quantidadePadrao) })} className="w-9 h-9 rounded-lg border border-stone-300 text-lg text-stone-700 disabled:opacity-40" disabled={q <= 0}>−</button>
                      <span className="w-7 text-center font-medium">{q}</span>
                      <button
                        type="button"
                        onClick={() => setExtras({ ...extras, [item.id]: q + quantidadePadrao })}
                        className="w-9 h-9 rounded-lg border border-stone-300 text-lg text-stone-700"
                        disabled={indisponivel}
                      >+</button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {indisponivel && (
            <p className="mt-3 text-sm text-stone-700 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              Este produto está indisponível no momento {produto.ativo === false ? '(inativo no cardápio)' : '(sem estoque)'}.
            </p>
          )}
        </div>
        <div className="flex-shrink-0 border-t border-stone-100 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-stone-600">Quantidade:</span>
            <button type="button" onClick={() => setQty((q) => Math.max(0, q - 1))} className="w-9 h-9 rounded-lg border border-stone-300 text-stone-600 hover:bg-stone-50 font-medium disabled:opacity-50 disabled:cursor-not-allowed" disabled={qty <= 0}>−</button>
            <span className="w-10 text-center font-semibold text-stone-800">{qty}</span>
            <button type="button" onClick={() => setQty((q) => q + 1)} className="w-9 h-9 rounded-lg border border-stone-300 text-stone-600 hover:bg-stone-50 font-medium disabled:opacity-50 disabled:cursor-not-allowed" disabled={indisponivel}>+</button>
          </div>
          {minQty > 1 && (
            <p className="text-xs text-stone-500">Mínimo {minQty} unidades</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <div className={emPromo ? 'flex flex-col' : 'font-semibold text-amber-600'}>
              {emPromo ? (
                <>
                  <span className="text-xs text-stone-500">De: <span className="line-through text-stone-400 font-normal">R$ {precoBase(produto, 'online').toFixed(2)}</span></span>
                  <span className="text-lg font-semibold text-amber-600">Por: R$ {totalLinha.toFixed(2)}</span>
                </>
              ) : (
                <>R$ {totalLinha.toFixed(2)}</>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); if (podeAdicionar) onAdd(qty, extras); }}
              disabled={!podeAdicionar}
              className="flex-1 min-w-[140px] rounded-xl bg-amber-600 py-3 px-3 text-white font-semibold opacity-90 hover:opacity-100 hover:bg-amber-700 flex items-center justify-center gap-1.5 transition-opacity disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:opacity-50"
            >
              <ShoppingCart className="w-5 h-5" />
              {indisponivel ? 'Indisponível' : qtyInCart > 0 ? 'Atualizar carrinho' : 'Adicionar ao carrinho'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function labelAdicionado(q: number): string {
  if (q <= 0) return '';
  if (q === 1) return '1 adicionado';
  return (q < 10 ? '0' : '') + q + ' adicionados';
}

function CardProduto({
  produto,
  qty,
  onOpenModal,
  onRemove,
}: {
  produto: ProdutoWithCategorias;
  qty: number;
  onOpenModal: () => void;
  onRemove: () => void;
}) {
  const quantidade = Math.max(0, qty);
  const preco = precoVenda(produto, 'online');
  const emPromo = emPromocaoPorOrigem(produto, 'online');
  const indisponivel = produtoIndisponivelNoCardapio(produto);
  const minQty = quantidadeMinimaLoja(produto);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpenModal}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenModal(); } }}
      className={`flex h-full min-h-0 flex-row sm:flex-col rounded-2xl border border-stone-100 bg-white p-2 sm:p-4 shadow-sm transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400 focus:ring-offset-2 ${indisponivel ? 'opacity-[0.97] hover:border-stone-100 hover:shadow-sm' : 'hover:shadow-md hover:border-amber-200'}`}
    >
      {/* Imagem: no mobile à esquerda (quadrada), centralizada; no sm+ em cima */}
      <div className="relative w-28 h-28 flex-shrink-0 self-center sm:self-auto sm:w-full sm:h-auto sm:aspect-square overflow-hidden rounded-xl bg-stone-100 flex items-center justify-center text-stone-400 text-xs sm:text-sm">
        {imagensProduto(produto)[0] ? (
          <img src={imagensProduto(produto)[0]} alt="" className={`h-full w-full object-cover object-center ${indisponivel ? 'opacity-55' : ''}`} />
        ) : (
          'Sem imagem'
        )}
        {indisponivel && (
          <div className="absolute inset-0 flex items-center justify-center bg-stone-900/25 px-1">
            <span className="rounded-md bg-white/95 px-2 py-1.5 text-center text-[10px] font-semibold leading-tight text-stone-800 shadow-sm sm:text-xs">
              Indisponível no momento
            </span>
          </div>
        )}
      </div>
      {/* Lado direito no mobile: texto + preço + botão */}
      <div className="flex-1 min-w-0 flex flex-col ml-2 sm:ml-0 sm:mt-3 gap-1 sm:gap-0">
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <div className="font-medium text-stone-800 leading-tight line-clamp-2">{produto.nome || produto.descricao}</div>
          {produto.nome && produto.descricao ? <div className="text-sm text-stone-500 leading-tight line-clamp-1">{produto.descricao}</div> : null}
          {/* Ingredientes e o que acompanha: só a partir de sm (ocultos no mobile); no modal aparecem sempre */}
          {produto.ingredientes ? <div className="hidden sm:block min-h-[1.25rem] text-xs text-stone-500 leading-tight line-clamp-2"><span className="font-medium text-stone-600">Ingredientes:</span> {produto.ingredientes}</div> : null}
          {acompanhamentosDoProduto(produto).length > 0 ? (
            <div className="hidden sm:block min-h-[1.25rem] text-xs text-stone-500 leading-tight line-clamp-2">
              <span className="font-medium text-stone-600">Acompanha:</span>{' '}
              {acompanhamentosDoProduto(produto).map(({ item, quantidade }) => linhaAcompanha(item.nome, quantidade)).join(', ')}
            </div>
          ) : null}
        </div>
        <div className="flex flex-shrink-0 flex-col gap-2 pt-0 mt-1 sm:mt-1" onClick={(e) => e.stopPropagation()}>
          <div className="font-semibold text-amber-600">
            {emPromo ? (
              <>
                <span className="text-stone-400 line-through font-normal mr-1">R$ {precoBase(produto, 'online').toFixed(2)}</span>
                <span className="text-amber-600">R$ {preco.toFixed(2)}</span>
              </>
            ) : (
              <>R$ {preco.toFixed(2)}</>
            )}
          </div>
          {quantidade > 0 && (
            <div className="text-xs font-medium text-stone-600">{labelAdicionado(quantidade)}</div>
          )}
          {minQty > 1 && quantidade === 0 && !indisponivel && (
            <div className="text-xs text-stone-500">Mínimo {minQty} unidades</div>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onOpenModal(); }}
              className={`flex-1 min-w-0 rounded-lg py-2 px-3 text-white font-medium flex items-center justify-center gap-1.5 transition-opacity loja-add-wave max-sm:text-[12px] max-sm:font-semibold max-sm:pt-3 max-sm:pb-1 max-sm:px-3 max-sm:gap-1.5 max-sm:justify-end ${indisponivel ? 'bg-stone-500 opacity-90 hover:opacity-100 max-sm:bg-stone-500 max-sm:hover:bg-stone-600' : 'bg-amber-600 opacity-80 hover:opacity-100 hover:bg-amber-700 max-sm:bg-[#f57c00] max-sm:hover:bg-[#e66d00]'}`}
              aria-label={indisponivel ? 'Ver detalhes (indisponível no momento)' : 'Adicionar ao carrinho'}
              title={indisponivel ? 'Indisponível — toque para ver detalhes' : 'Adicionar ao carrinho'}
            >
              <span className="truncate">{indisponivel ? 'Indisponível' : 'Adicionar ao'}</span>
              {!indisponivel && <ShoppingCart className="w-4 h-4 flex-shrink-0 max-sm:w-3.5 max-sm:h-3.5" />}
            </button>
            {quantidade > 0 && (
              <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }} className="flex-shrink-0 w-9 h-9 max-sm:w-8 max-sm:h-8 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 flex items-center justify-center" aria-label="Retirar do carrinho" title="Retirar do carrinho">
                <Trash2 className="w-4 h-4 max-sm:w-3.5 max-sm:h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
