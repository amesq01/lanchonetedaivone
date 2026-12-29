import { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { getCategorias, getProdutos, getItensAcompanha, getItensAdicional, saveProduto, updateProdutoAtivo, updateProdutoVisivelLojaOnline, updateProdutoQuantidade, deleteProduto } from '../../lib/api';
import { invalidateProdutosQueries, queryKeys } from '../../lib/queryClient';
import type { ProdutoWithCategorias } from '../../types/database';
import type { Categoria } from '../../types/database';
import { imagensProduto, precoVenda } from '../../types/database';
import { AbaAcompanha, AbaAdicional } from './Complementos';
import { nomeContemPoke } from '../../lib/complementos';

type AbaProdutos = 'produtos' | 'acompanha' | 'adicional';

function getCategoriaIds(p: ProdutoWithCategorias): string[] {
  const ids = (p.produto_categorias ?? []).map((pc) => pc.categoria_id);
  if (ids.length > 0) return ids;
  return p.categoria_id ? [p.categoria_id] : [];
}

function produtosDaCategoria(produtos: ProdutoWithCategorias[], categoriaId: string): ProdutoWithCategorias[] {
  return produtos.filter((p) => getCategoriaIds(p).includes(categoriaId));
}

function SwitchAtivo({
  checked,
  disabled,
  onClick,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 disabled:opacity-50 ${checked ? 'bg-amber-600' : 'bg-stone-200'}`}
    >
      <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
    </button>
  );
}

function visivelLoja(p: ProdutoWithCategorias): boolean {
  return p.visivel_loja_online !== false;
}

export default function AdminProdutos() {
  const queryClient = useQueryClient();
  const produtosQuery = useQuery({
    queryKey: queryKeys.produtos(false),
    queryFn: () => getProdutos(false),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const categoriasQuery = useQuery({
    queryKey: queryKeys.categorias,
    queryFn: getCategorias,
    staleTime: 60 * 1000,
  });
  const list = produtosQuery.data ?? [];
  const categorias = categoriasQuery.data ?? [];
  const acompanhaQuery = useQuery({
    queryKey: queryKeys.itensAcompanha,
    queryFn: getItensAcompanha,
    staleTime: 60 * 1000,
  });
  const adicionalQuery = useQuery({
    queryKey: queryKeys.itensAdicional,
    queryFn: getItensAdicional,
    staleTime: 60 * 1000,
  });
  const catalogoAcompanha = (acompanhaQuery.data ?? []).filter((i) => i.ativo);
  const catalogoAdicionalBase = (adicionalQuery.data ?? []).filter((i) => i.ativo);
  const loading = produtosQuery.isLoading || categoriasQuery.isLoading;
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProdutoWithCategorias | null>(null);
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [ingredientes, setIngredientes] = useState('');
  const [valor, setValor] = useState('');
  const [quantidade, setQuantidade] = useState(0);
  const [quantidadeMinima, setQuantidadeMinima] = useState(1);
  const [ativo, setAtivo] = useState(true);
  const [vaiParaCozinha, setVaiParaCozinha] = useState(true);
  const [categoriaIds, setCategoriaIds] = useState<string[]>([]);
  const [imagens, setImagens] = useState<string[]>([]);
  const [emPromocao, setEmPromocao] = useState(false);
  const [valorPromocional, setValorPromocional] = useState('');
  const [valorNaCasa, setValorNaCasa] = useState('');
  const [emPromocaoNaCasa, setEmPromocaoNaCasa] = useState(false);
  const [valorPromocionalNaCasa, setValorPromocionalNaCasa] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [editingQuantidade, setEditingQuantidade] = useState<Record<string, string>>({});
  const [savingQuantidadeId, setSavingQuantidadeId] = useState<string | null>(null);
  const [confirmarExcluir, setConfirmarExcluir] = useState<ProdutoWithCategorias | null>(null);
  const [confirmarArquivar, setConfirmarArquivar] = useState<ProdutoWithCategorias | null>(null);
  const [vinculoAcompanha, setVinculoAcompanha] = useState<Record<string, number>>({});
  const [vinculoAdicional, setVinculoAdicional] = useState<Record<string, number>>({});
  const [aba, setAba] = useState<AbaProdutos>('produtos');
  const catalogoAdicional = useMemo(() => {
    if (!nomeContemPoke(nome)) return catalogoAdicionalBase;
    return catalogoAdicionalBase
      .slice()
      .sort((a, b) => Number(b.valor) - Number(a.valor) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [catalogoAdicionalBase, nome]);

  const mutationExcluir = useMutation({
    mutationFn: (id: string) => deleteProduto(id),
    onSuccess: (_, id) => {
      invalidateProdutosQueries(queryClient);
      setConfirmarExcluir(null);
      if (editing?.id === id) {
        setOpen(false);
        setEditing(null);
      }
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao excluir produto.'),
  });

  const { categoriasComProdutos, semCategoria, arquivados } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (p) =>
            (p.codigo ?? '').toLowerCase().includes(q) ||
            (p.nome ?? '').toLowerCase().includes(q) ||
            (p.descricao ?? '').toLowerCase().includes(q) ||
            (p.ingredientes ?? '').toLowerCase().includes(q)
        )
      : list;
    const emVenda = filtered.filter((p) => visivelLoja(p));
    const arquivadosList = filtered.filter((p) => !visivelLoja(p));
    const promocoesId = categorias.find((c) => c.nome.toUpperCase() === 'PROMOÇÕES')?.id;
    const comProdutos: { categoria: Categoria; produtos: ProdutoWithCategorias[] }[] = [];

    for (const cat of categorias) {
      let prods = produtosDaCategoria(emVenda, cat.id);
      if (cat.id === promocoesId) {
        const emPromo = emVenda.filter((p) => p.em_promocao === true || p.em_promocao_na_casa === true);
        const ids = new Set(prods.map((p) => p.id));
        for (const p of emPromo) {
          if (!ids.has(p.id)) {
            ids.add(p.id);
            prods = [...prods, p];
          }
        }
      }
      if (prods.length > 0) comProdutos.push({ categoria: cat, produtos: prods });
    }

    const promocoesProdutos = emVenda.filter((p) => p.em_promocao === true || p.em_promocao_na_casa === true);
    const temPromocoesCat = !!promocoesId;
    if (promocoesProdutos.length > 0 && !temPromocoesCat) {
      comProdutos.push({
        categoria: { id: 'promocoes-virtual', nome: 'Promoções', ordem: 0, created_at: '' },
        produtos: promocoesProdutos,
      });
    }

    const semCat = emVenda.filter((p) => getCategoriaIds(p).length === 0 && !p.em_promocao && !p.em_promocao_na_casa);
    return { categoriasComProdutos: comProdutos, semCategoria: semCat, arquivados: arquivadosList };
  }, [list, categorias, searchQuery]);

  function toggleAccordion(id: string) {
    setExpandedCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function toggleAtivo(p: ProdutoWithCategorias) {
    if (togglingId === p.id) return;
    const novoAtivo = !p.ativo;
    setTogglingId(p.id);
    try {
      await updateProdutoAtivo(p.id, novoAtivo);
      invalidateProdutosQueries(queryClient);
    } catch {
      // mantém estado atual; poderia mostrar toast
    } finally {
      setTogglingId(null);
    }
  }

  async function setArquivado(p: ProdutoWithCategorias, arquivar: boolean) {
    if (togglingId === p.id) return;
    setTogglingId(p.id);
    try {
      await updateProdutoVisivelLojaOnline(p.id, !arquivar);
      invalidateProdutosQueries(queryClient);
      setConfirmarArquivar(null);
      setConfirmarExcluir(null);
    } catch (e) {
      alert(e instanceof Error ? e.message : arquivar ? 'Erro ao arquivar produto.' : 'Erro ao desarquivar produto.');
    } finally {
      setTogglingId(null);
    }
  }

  function getQuantidadeDisplay(p: ProdutoWithCategorias): string {
    return editingQuantidade[p.id] !== undefined ? editingQuantidade[p.id] : String(Number(p.quantidade) ?? 0);
  }

  function setQuantidadeEdit(p: ProdutoWithCategorias, value: string) {
    setEditingQuantidade((prev) => ({ ...prev, [p.id]: value }));
  }

  async function commitQuantidade(p: ProdutoWithCategorias) {
    const raw = editingQuantidade[p.id] !== undefined ? editingQuantidade[p.id] : String(Number(p.quantidade) ?? 0);
    const qtd = Math.max(0, Math.floor(parseInt(raw, 10) || 0));
    setEditingQuantidade((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    const current = Number(p.quantidade) ?? 0;
    if (qtd === current) return;
    setSavingQuantidadeId(p.id);
    try {
      await updateProdutoQuantidade(p.id, qtd);
      invalidateProdutosQueries(queryClient);
    } catch {
      setEditingQuantidade((prev) => ({ ...prev, [p.id]: raw }));
    } finally {
      setSavingQuantidadeId(null);
    }
  }

  function blurQuantidade(p: ProdutoWithCategorias) {
    commitQuantidade(p);
  }

  function keyDownQuantidade(_p: ProdutoWithCategorias, e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      (e.target as HTMLInputElement).blur();
    }
  }

  function toggleCategoria(id: string) {
    setCategoriaIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  }

  function openForm(prod?: ProdutoWithCategorias) {
    if (prod) {
      setEditing(prod);
      setCodigo(prod.codigo);
      setNome(prod.nome ?? '');
      setDescricao(prod.descricao);
      setIngredientes(prod.ingredientes ?? '');
      setValor(String(prod.valor));
      setQuantidade(prod.quantidade);
      setQuantidadeMinima(Math.max(1, Number(prod.quantidade_minima) || 1));
      setAtivo(prod.ativo);
      setVaiParaCozinha(prod.vai_para_cozinha !== false);
      setCategoriaIds((prod.produto_categorias ?? []).map((pc) => pc.categoria_id));
      setImagens(imagensProduto(prod));
      setEmPromocao(prod.em_promocao === true);
      setValorPromocional(prod.valor_promocional != null ? String(prod.valor_promocional) : '');
      setValorNaCasa(prod.valor_na_casa != null ? String(prod.valor_na_casa) : '');
      setEmPromocaoNaCasa(prod.em_promocao_na_casa === true);
      setValorPromocionalNaCasa(prod.valor_promocional_na_casa != null ? String(prod.valor_promocional_na_casa) : '');
      const acomp: Record<string, number> = {};
      for (const row of prod.produto_itens_acompanha ?? []) {
        if (row.itens_acompanha?.id) acomp[row.itens_acompanha.id] = row.quantidade;
      }
      const adic: Record<string, number> = {};
      for (const row of prod.produto_itens_adicional ?? []) {
        if (row.itens_adicional?.id) adic[row.itens_adicional.id] = row.quantidade;
      }
      setVinculoAcompanha(acomp);
      setVinculoAdicional(adic);
    } else {
      setEditing(null);
      setCodigo('');
      setNome('');
      setDescricao('');
      setIngredientes('');
      setValor('');
      setQuantidade(0);
      setQuantidadeMinima(1);
      setAtivo(true);
      setVaiParaCozinha(true);
      setCategoriaIds([]);
      setImagens([]);
      setEmPromocao(false);
      setValorPromocional('');
      setValorNaCasa('');
      setEmPromocaoNaCasa(false);
      setValorPromocionalNaCasa('');
      setVinculoAcompanha({});
      setVinculoAdicional({});
    }
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await saveProduto({
        ...(editing?.id && { id: editing.id }),
        codigo,
        nome: nome.trim() || null,
        descricao,
        ingredientes: ingredientes.trim() || null,
        valor: Number(valor),
        quantidade,
        quantidade_minima: Math.max(1, Math.floor(Number(quantidadeMinima) || 1)),
        ativo,
        visivel_loja_online: editing ? visivelLoja(editing) : true,
        imagem_url: imagens.length > 0 ? imagens[0].trim() || null : null,
        imagens: imagens.map((u) => u.trim()).filter(Boolean),
        vai_para_cozinha: vaiParaCozinha,
        em_promocao: emPromocao,
        valor_promocional: emPromocao && valorPromocional.trim() ? Number(valorPromocional) : null,
        valor_na_casa: valorNaCasa.trim() ? Number(valorNaCasa) : null,
        em_promocao_na_casa: emPromocaoNaCasa,
        valor_promocional_na_casa: emPromocaoNaCasa && valorPromocionalNaCasa.trim() ? Number(valorPromocionalNaCasa) : null,
        categoria_ids: categoriaIds,
        acompanha: Object.entries(vinculoAcompanha).map(([item_id, quantidade]) => ({ item_id, quantidade })),
        adicionais: Object.entries(vinculoAdicional).map(([item_id, quantidade]) => ({ item_id, quantidade })),
      });
      invalidateProdutosQueries(queryClient);
      setOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-w-0">
      <h1 className="mb-4 text-xl sm:text-2xl font-bold text-stone-800">Produtos</h1>
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAba('produtos')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${aba === 'produtos' ? 'bg-amber-600 text-white' : 'bg-white border border-stone-200 text-stone-700'}`}
        >
          Produtos
        </button>
        <button
          type="button"
          onClick={() => setAba('acompanha')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${aba === 'acompanha' ? 'bg-amber-600 text-white' : 'bg-white border border-stone-200 text-stone-700'}`}
        >
          Acompanha
        </button>
        <button
          type="button"
          onClick={() => setAba('adicional')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${aba === 'adicional' ? 'bg-amber-600 text-white' : 'bg-white border border-stone-200 text-stone-700'}`}
        >
          Adicionais
        </button>
      </div>
      {aba === 'acompanha' && <AbaAcompanha />}
      {aba === 'adicional' && <AbaAdicional />}
      {aba === 'produtos' && loading && <p className="text-stone-500">Carregando...</p>}
      {aba === 'produtos' && !loading && (
      <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setSearchQuery('')}
            placeholder="Buscar por código, nome, descrição ou ingredientes..."
            className="w-full rounded-lg border border-stone-300 py-2 pl-9 pr-3 text-sm placeholder:text-stone-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              setExpandedCats(
                new Set([
                  ...categoriasComProdutos.map((c) => c.categoria.id),
                  ...(semCategoria.length > 0 ? ['sem-categoria'] : []),
                  ...(arquivados.length > 0 ? ['arquivados'] : []),
                ]),
              )
            }
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-50"
          >
            Expandir todos
          </button>
          <button
            type="button"
            onClick={() => setExpandedCats(new Set())}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-50"
          >
            Recolher todos
          </button>
          <button
            onClick={() => openForm()}
            className="rounded-lg bg-amber-600 px-4 py-1.5 text-sm text-white hover:bg-amber-700"
          >
            Novo produto
          </button>
        </div>
      </div>
      <div className="space-y-2">
        {categoriasComProdutos.map(({ categoria, produtos }) => {
          const isOpen = expandedCats.has(categoria.id);
          return (
            <div key={categoria.id} className="overflow-hidden rounded-xl bg-white shadow-sm border border-stone-200">
              <button
                type="button"
                onClick={() => toggleAccordion(categoria.id)}
                className="w-full flex items-center justify-between px-4 py-3 bg-stone-50 hover:bg-stone-100 text-left font-medium text-stone-800"
              >
                <span className="flex items-center gap-2">
                  {isOpen ? <ChevronDown className="h-5 w-5 text-stone-500" /> : <ChevronRight className="h-5 w-5 text-stone-500" />}
                  {categoria.nome} <span className="text-sm font-normal text-stone-500">({produtos.length})</span>
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-stone-200 overflow-x-auto">
                  <table className="w-full min-w-[500px]">
                    <thead className="border-b border-stone-200 bg-stone-50/80">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Código</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Nome</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Descrição</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Preços</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Quantidade</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Ativo</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Foto</th>
                        <th className="px-4 py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {produtos.map((p) => (
                        <tr key={p.id} className="border-b border-stone-100 hover:bg-stone-50/50">
                          <td className="px-4 py-2 text-sm">{p.codigo}</td>
                          <td className="px-4 py-2 text-sm">{p.nome || '—'}</td>
                          <td className="px-4 py-2 text-sm text-stone-600 max-w-[140px] truncate">{p.descricao}</td>
                          <td className="px-4 py-2 text-sm">
                            <span className="block">Na casa: R$ {precoVenda(p, 'presencial').toFixed(2)}</span>
                            <span className="block text-stone-500">Viagem/Online: R$ {precoVenda(p, 'online').toFixed(2)}</span>
                          </td>
                          <td className="px-4 py-2">
                            <input
                              type="number"
                              min={0}
                              value={getQuantidadeDisplay(p)}
                              onChange={(e) => setQuantidadeEdit(p, e.target.value)}
                              onFocus={(e) => (e.target as HTMLInputElement).select()}
                              onBlur={() => blurQuantidade(p)}
                              onKeyDown={(e) => keyDownQuantidade(p, e)}
                              disabled={savingQuantidadeId === p.id}
                              className="w-20 rounded border border-stone-300 px-2 py-1 text-sm text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:bg-stone-100"
                              aria-label="Quantidade"
                            />
                          </td>
                          <td className="px-4 py-2">
                            <SwitchAtivo
                              checked={p.ativo}
                              disabled={togglingId === p.id}
                              onClick={() => toggleAtivo(p)}
                              label={p.ativo ? 'Ativo' : 'Inativo'}
                            />
                          </td>
                          <td className="px-4 py-2">
                            {(imagensProduto(p)[0]) ? <img src={imagensProduto(p)[0]} alt="" className="w-8 h-8 rounded object-cover" /> : <span className="text-stone-400 text-xs">—</span>}
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <button type="button" onClick={() => openForm(p)} className="text-amber-600 hover:underline text-sm">
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmarArquivar(p)}
                                disabled={togglingId === p.id}
                                className="text-stone-600 hover:underline text-sm disabled:opacity-50"
                              >
                                Arquivar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmarExcluir(p)}
                                disabled={mutationExcluir.isPending}
                                className="text-red-600 hover:underline text-sm disabled:opacity-50"
                              >
                                Excluir
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {semCategoria.length > 0 && (
          <div className="overflow-hidden rounded-xl bg-white shadow-sm border border-stone-200">
            <button
              type="button"
              onClick={() => toggleAccordion('sem-categoria')}
              className="w-full flex items-center justify-between px-4 py-3 bg-stone-50 hover:bg-stone-100 text-left font-medium text-stone-800"
            >
              <span className="flex items-center gap-2">
                {expandedCats.has('sem-categoria') ? <ChevronDown className="h-5 w-5 text-stone-500" /> : <ChevronRight className="h-5 w-5 text-stone-500" />}
                Sem categoria <span className="text-sm font-normal text-stone-500">({semCategoria.length})</span>
              </span>
            </button>
            {expandedCats.has('sem-categoria') && (
              <div className="border-t border-stone-200 overflow-x-auto">
                <table className="w-full min-w-[500px]">
                  <thead className="border-b border-stone-200 bg-stone-50/80">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Código</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Nome</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Descrição</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Preços</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Quantidade</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Ativo</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Foto</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {semCategoria.map((p) => (
                      <tr key={p.id} className="border-b border-stone-100 hover:bg-stone-50/50">
                        <td className="px-4 py-2 text-sm">{p.codigo}</td>
                        <td className="px-4 py-2 text-sm">{p.nome || '—'}</td>
                        <td className="px-4 py-2 text-sm text-stone-600 max-w-[140px] truncate">{p.descricao}</td>
                        <td className="px-4 py-2 text-sm">
                          <span className="block">Na casa: R$ {precoVenda(p, 'presencial').toFixed(2)}</span>
                          <span className="block text-stone-500">Viagem/Online: R$ {precoVenda(p, 'online').toFixed(2)}</span>
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            value={getQuantidadeDisplay(p)}
                            onChange={(e) => setQuantidadeEdit(p, e.target.value)}
                            onFocus={(e) => (e.target as HTMLInputElement).select()}
                            onBlur={() => blurQuantidade(p)}
                            onKeyDown={(e) => keyDownQuantidade(p, e)}
                            disabled={savingQuantidadeId === p.id}
                            className="w-20 rounded border border-stone-300 px-2 py-1 text-sm text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:bg-stone-100"
                            aria-label="Quantidade"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <SwitchAtivo
                            checked={p.ativo}
                            disabled={togglingId === p.id}
                            onClick={() => toggleAtivo(p)}
                            label={p.ativo ? 'Ativo' : 'Inativo'}
                          />
                        </td>
                        <td className="px-4 py-2">
                          {(imagensProduto(p)[0]) ? <img src={imagensProduto(p)[0]} alt="" className="w-8 h-8 rounded object-cover" /> : <span className="text-stone-400 text-xs">—</span>}
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => openForm(p)} className="text-amber-600 hover:underline text-sm">
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmarArquivar(p)}
                              disabled={togglingId === p.id}
                              className="text-stone-600 hover:underline text-sm disabled:opacity-50"
                            >
                              Arquivar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmarExcluir(p)}
                              disabled={mutationExcluir.isPending}
                              className="text-red-600 hover:underline text-sm disabled:opacity-50"
                            >
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {arquivados.length > 0 && (
          <div className="overflow-hidden rounded-xl bg-white shadow-sm border border-stone-200">
            <button
              type="button"
              onClick={() => toggleAccordion('arquivados')}
              className="w-full flex items-center justify-between px-4 py-3 bg-stone-100 hover:bg-stone-200/70 text-left font-medium text-stone-800"
            >
              <span className="flex items-center gap-2">
                {expandedCats.has('arquivados') ? <ChevronDown className="h-5 w-5 text-stone-500" /> : <ChevronRight className="h-5 w-5 text-stone-500" />}
                Arquivados <span className="text-sm font-normal text-stone-500">({arquivados.length})</span>
              </span>
            </button>
            {expandedCats.has('arquivados') && (
              <div className="border-t border-stone-200 overflow-x-auto">
                <table className="w-full min-w-[500px]">
                  <thead className="border-b border-stone-200 bg-stone-50/80">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Código</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Nome</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Descrição</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Preços</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Quantidade</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Ativo</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-stone-600">Foto</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {arquivados.map((p) => (
                      <tr key={p.id} className="border-b border-stone-100 bg-stone-50/80 hover:bg-stone-50/50">
                        <td className="px-4 py-2 text-sm">{p.codigo}</td>
                        <td className="px-4 py-2 text-sm">{p.nome || '—'}</td>
                        <td className="px-4 py-2 text-sm text-stone-600 max-w-[140px] truncate">{p.descricao}</td>
                        <td className="px-4 py-2 text-sm">
                          <span className="block">Na casa: R$ {precoVenda(p, 'presencial').toFixed(2)}</span>
                          <span className="block text-stone-500">Viagem/Online: R$ {precoVenda(p, 'online').toFixed(2)}</span>
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            value={getQuantidadeDisplay(p)}
                            onChange={(e) => setQuantidadeEdit(p, e.target.value)}
                            onFocus={(e) => (e.target as HTMLInputElement).select()}
                            onBlur={() => blurQuantidade(p)}
                            onKeyDown={(e) => keyDownQuantidade(p, e)}
                            disabled={savingQuantidadeId === p.id}
                            className="w-20 rounded border border-stone-300 px-2 py-1 text-sm text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:bg-stone-100"
                            aria-label="Quantidade"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <SwitchAtivo
                            checked={p.ativo}
                            disabled={togglingId === p.id}
                            onClick={() => toggleAtivo(p)}
                            label={p.ativo ? 'Ativo' : 'Inativo'}
                          />
                        </td>
                        <td className="px-4 py-2">
                          {(imagensProduto(p)[0]) ? <img src={imagensProduto(p)[0]} alt="" className="w-8 h-8 rounded object-cover" /> : <span className="text-stone-400 text-xs">—</span>}
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => openForm(p)} className="text-amber-600 hover:underline text-sm">
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setArquivado(p, false)}
                              disabled={togglingId === p.id}
                              className="text-amber-700 hover:underline text-sm disabled:opacity-50"
                            >
                              Desarquivar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmarExcluir(p)}
                              disabled={mutationExcluir.isPending}
                              className="text-red-600 hover:underline text-sm disabled:opacity-50"
                            >
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {list.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-center text-stone-500 shadow-sm border border-stone-200">Nenhum produto cadastrado.</p>
        )}
        {list.length > 0 && categoriasComProdutos.length === 0 && semCategoria.length === 0 && arquivados.length === 0 && (
          <p className="rounded-xl bg-white p-6 text-center text-stone-500 shadow-sm border border-stone-200">Nenhum produto encontrado para &quot;{searchQuery}&quot;.</p>
        )}
      </div>
      </>
      )}

      {confirmarArquivar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-stone-200">
            <h3 className="font-semibold text-stone-800 mb-2">Arquivar produto</h3>
            <p className="text-sm text-stone-600 mb-4">
              Arquivar tira{' '}
              <strong className="text-stone-800">
                {confirmarArquivar.nome?.trim() || confirmarArquivar.descricao || 'este produto'}
              </strong>{' '}
              <span className="text-stone-500">(código {confirmarArquivar.codigo})</span> da venda (loja online, mesa e viagem). O cadastro permanece e você pode desarquivar depois.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setArquivado(confirmarArquivar, true)}
                disabled={togglingId === confirmarArquivar.id}
                className="flex-1 rounded-lg bg-stone-800 py-2 text-sm font-medium text-white hover:bg-stone-900 disabled:opacity-50"
              >
                {togglingId === confirmarArquivar.id ? 'Arquivando...' : 'Arquivar'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmarArquivar(null)}
                disabled={togglingId === confirmarArquivar.id}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-600 hover:bg-stone-50 disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmarExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-stone-200">
            <h3 className="font-semibold text-stone-800 mb-2">Excluir produto</h3>
            <p className="text-sm text-stone-600 mb-4">
              Tem certeza que deseja excluir permanentemente{' '}
              <strong className="text-stone-800">
                {confirmarExcluir.nome?.trim() || confirmarExcluir.descricao || 'este produto'}
              </strong>{' '}
              <span className="text-stone-500">(código {confirmarExcluir.codigo})</span>? Esta ação não pode ser desfeita. Produtos que já entraram em pedidos não podem ser excluídos.
            </p>
            {visivelLoja(confirmarExcluir) && (
              <p className="text-sm text-stone-500 mb-4">
                Para só tirar da venda, sem apagar o cadastro, use Arquivar.
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              {visivelLoja(confirmarExcluir) && (
                <button
                  type="button"
                  onClick={() => setArquivado(confirmarExcluir, true)}
                  disabled={togglingId === confirmarExcluir.id || mutationExcluir.isPending}
                  className="flex-1 rounded-lg bg-stone-800 py-2 text-sm font-medium text-white hover:bg-stone-900 disabled:opacity-50"
                >
                  {togglingId === confirmarExcluir.id ? 'Arquivando...' : 'Arquivar'}
                </button>
              )}
              <button
                type="button"
                onClick={() => mutationExcluir.mutate(confirmarExcluir.id)}
                disabled={mutationExcluir.isPending || togglingId === confirmarExcluir.id}
                className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {mutationExcluir.isPending ? 'Excluindo...' : 'Excluir permanente'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmarExcluir(null)}
                disabled={mutationExcluir.isPending || togglingId === confirmarExcluir.id}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-600 hover:bg-stone-50 disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold text-stone-800 mb-4">{editing ? 'Editar produto' : 'Novo produto'}</h2>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-stone-600">Código *</label>
                <input value={codigo} onChange={(e) => setCodigo(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Nome do produto</label>
                <input value={nome} onChange={(e) => setNome(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: X-Burger, Refrigerante 350ml" />
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Descrição *</label>
                <input value={descricao} onChange={(e) => setDescricao(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Ingredientes</label>
                <input value={ingredientes} onChange={(e) => setIngredientes(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: Pão, carne, queijo, alface" />
              </div>
              <div className="rounded-lg border border-stone-200 p-3 space-y-2">
                <p className="text-sm font-semibold text-stone-700">O que acompanha este produto</p>
                <p className="text-xs text-stone-500">Defina a quantidade por unidade. Se o cliente pedir 2, a quantidade dobra.</p>
                {catalogoAcompanha.length === 0 ? (
                  <p className="text-xs text-stone-500">Cadastre itens na aba Acompanha.</p>
                ) : catalogoAcompanha.map((item) => {
                  const marcado = vinculoAcompanha[item.id] != null;
                  return (
                    <label key={item.id} className="flex items-center gap-2 text-sm text-stone-700">
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={(e) => {
                          setVinculoAcompanha((prev) => {
                            const next = { ...prev };
                            if (e.target.checked) next[item.id] = 1;
                            else delete next[item.id];
                            return next;
                          });
                        }}
                        className="rounded border-stone-300"
                      />
                      <span className="flex-1">{item.codigo} – {item.nome}</span>
                      {marcado && (
                        <span className="flex items-center gap-1">
                          <span className="text-xs text-stone-500">Qtd.</span>
                          <input
                            type="number"
                            min={1}
                            value={vinculoAcompanha[item.id]}
                            onChange={(e) => setVinculoAcompanha((prev) => ({ ...prev, [item.id]: Math.max(1, Number(e.target.value) || 1) }))}
                            className="w-16 rounded border border-stone-300 px-1 py-0.5 text-sm"
                            aria-label={`Quantidade de ${item.nome} por unidade`}
                          />
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
              <div className="rounded-lg border border-stone-200 p-3 space-y-2">
                <p className="text-sm font-semibold text-stone-700">Adicionais opcionais deste produto</p>
                <p className="text-xs text-stone-500">Defina a quantidade por unidade deste produto (o cliente escolhe quantos extras no pedido).</p>
                {catalogoAdicional.length === 0 ? (
                  <p className="text-xs text-stone-500">Cadastre itens na aba Adicionais.</p>
                ) : catalogoAdicional.map((item) => {
                  const marcado = vinculoAdicional[item.id] != null;
                  return (
                    <label key={item.id} className="flex items-center gap-2 text-sm text-stone-700">
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={(e) => {
                          setVinculoAdicional((prev) => {
                            const next = { ...prev };
                            if (e.target.checked) next[item.id] = 1;
                            else delete next[item.id];
                            return next;
                          });
                        }}
                        className="rounded border-stone-300"
                      />
                      <span className="flex-1">{item.codigo} – {item.nome} (R$ {Number(item.valor).toFixed(2)})</span>
                      {marcado && (
                        <span className="flex items-center gap-1">
                          <span className="text-xs text-stone-500">Qtd.</span>
                          <input
                            type="number"
                            min={1}
                            value={vinculoAdicional[item.id]}
                            onChange={(e) => setVinculoAdicional((prev) => ({ ...prev, [item.id]: Math.max(1, Number(e.target.value) || 1) }))}
                            className="w-16 rounded border border-stone-300 px-1 py-0.5 text-sm"
                            aria-label={`Quantidade de ${item.nome} por unidade`}
                          />
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-3">
                <p className="text-sm font-semibold text-stone-700">Preço na casa (consumo no local)</p>
                <div>
                  <label className="block text-sm font-medium text-stone-600">Valor na casa (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={valorNaCasa}
                    onChange={(e) => setValorNaCasa(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
                    placeholder="Opcional — se vazio, usa o preço viagem/online"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="em_promocao_na_casa" checked={emPromocaoNaCasa} onChange={(e) => setEmPromocaoNaCasa(e.target.checked)} className="rounded border-stone-300" />
                  <label htmlFor="em_promocao_na_casa" className="text-sm font-medium text-stone-600">Promo na casa?</label>
                </div>
                {emPromocaoNaCasa && (
                  <div>
                    <label className="block text-sm font-medium text-stone-600">Valor promocional na casa (R$)</label>
                    <input type="number" step="0.01" min="0" value={valorPromocionalNaCasa} onChange={(e) => setValorPromocionalNaCasa(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
                  </div>
                )}
              </div>
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-3">
                <p className="text-sm font-semibold text-stone-700">Preço viagem / online (com embalagem)</p>
                <div>
                  <label className="block text-sm font-medium text-stone-600">Valor viagem/online (R$) *</label>
                  <input type="number" step="0.01" min="0" value={valor} onChange={(e) => setValor(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="em_promocao" checked={emPromocao} onChange={(e) => setEmPromocao(e.target.checked)} className="rounded border-stone-300" />
                  <label htmlFor="em_promocao" className="text-sm font-medium text-stone-600">Promo viagem/online?</label>
                </div>
                {emPromocao && (
                  <div>
                    <label className="block text-sm font-medium text-stone-600">Valor promocional viagem/online (R$)</label>
                    <input type="number" step="0.01" min="0" value={valorPromocional} onChange={(e) => setValorPromocional(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Preço na promoção" />
                  </div>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Quantidade (estoque)</label>
                <input type="number" min="0" value={quantidade} onChange={(e) => setQuantidade(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Pedido mínimo (unidades)</label>
                <input type="number" min="1" value={quantidadeMinima} onChange={(e) => setQuantidadeMinima(Math.max(1, Number(e.target.value) || 1))} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
                <p className="mt-1 text-xs text-stone-500">Vale para loja online, mesa e viagem.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600">Fotos do produto (URLs)</label>
                <p className="text-xs text-stone-500 mt-0.5">Adicione quantas imagens quiser; a primeira será a miniatura.</p>
                <div className="mt-2 space-y-2">
                  {imagens.map((url, i) => (
                    <div key={i} className="flex gap-2 items-start">
                      <input type="url" value={url} onChange={(e) => setImagens((prev) => { const n = [...prev]; n[i] = e.target.value; return n; })} className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm" placeholder="https://..." />
                      <button type="button" onClick={() => setImagens((prev) => prev.filter((_, j) => j !== i))} className="rounded-lg border border-red-200 px-2 py-2 text-red-600 hover:bg-red-50 text-sm shrink-0" title="Remover">Remover</button>
                    </div>
                  ))}
                  <button type="button" onClick={() => setImagens((prev) => [...prev, ''])} className="rounded-lg border border-dashed border-stone-300 px-3 py-2 text-sm text-stone-600 hover:bg-stone-50">
                    + Adicionar outra imagem
                  </button>
                </div>
                {imagens.some((u) => u.trim()) && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {imagens.filter((u) => u.trim()).map((u, i) => (
                      <img key={i} src={u} alt="" className="w-16 h-16 rounded object-cover border border-stone-200" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="ativo" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="rounded border-stone-300" />
                <label htmlFor="ativo" className="text-sm text-stone-600">Ativo</label>
              </div>
              <div>
                <label className="block text-sm font-medium text-stone-600 mb-1">Categorias (loja online)</label>
                <div className="mt-1 flex flex-wrap gap-2 rounded-lg border border-stone-300 p-2 max-h-32 overflow-y-auto">
                  {categorias.map((c) => (
                    <label key={c.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
                      <input type="checkbox" checked={categoriaIds.includes(c.id)} onChange={() => toggleCategoria(c.id)} className="rounded border-stone-300" />
                      <span>{c.nome}</span>
                    </label>
                  ))}
                  {categorias.length === 0 && <span className="text-stone-400 text-sm">Nenhuma categoria cadastrada.</span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="vai_para_cozinha" checked={vaiParaCozinha} onChange={(e) => setVaiParaCozinha(e.target.checked)} className="rounded border-stone-300" />
                <label htmlFor="vai_para_cozinha" className="text-sm text-stone-600">Vai para cozinha (preparo)</label>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="submit" disabled={submitting} className="flex-1 rounded-lg bg-amber-600 py-2 text-white hover:bg-amber-700 disabled:opacity-50">
                  {submitting ? 'Salvando...' : editing ? 'Salvar' : 'Cadastrar'}
                </button>
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-stone-600 hover:bg-stone-50">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
