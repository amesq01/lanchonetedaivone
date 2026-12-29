import type { ItemAdicional, ItemAcompanha, ProdutoWithCategorias } from '../types/database';

export type CartAdicional = { adicional_id: string; quantidade: number };

export function padQtd(n: number): string {
  return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
}

export function acompanhamentosDoProduto(produto: ProdutoWithCategorias | null | undefined): { item: ItemAcompanha; quantidade: number }[] {
  return (produto?.produto_itens_acompanha ?? [])
    .map((row) => {
      const item = row.itens_acompanha;
      if (!item || item.ativo === false) return null;
      return { item, quantidade: Math.max(1, Number(row.quantidade) || 1) };
    })
    .filter((x): x is { item: ItemAcompanha; quantidade: number } => x != null);
}

export function nomeContemPoke(nome: string | null | undefined): boolean {
  return (nome ?? '').toLowerCase().includes('poke');
}

export function adicionaisDoProduto(produto: ProdutoWithCategorias | null | undefined): { item: ItemAdicional; quantidadePadrao: number }[] {
  const list = (produto?.produto_itens_adicional ?? [])
    .map((row) => {
      const item = row.itens_adicional;
      if (!item || item.ativo === false) return null;
      return { item, quantidadePadrao: Math.max(1, Number(row.quantidade) || 1) };
    })
    .filter((x): x is { item: ItemAdicional; quantidadePadrao: number } => x != null);
  if (!nomeContemPoke(produto?.nome)) return list;
  return list.sort((a, b) => Number(b.item.valor) - Number(a.item.valor) || a.item.nome.localeCompare(b.item.nome, 'pt-BR'));
}

export function qtdAcompanhaTotal(qtdPorUnidade: number, qtdProduto: number): number {
  return Math.max(1, Math.floor(Number(qtdPorUnidade) || 1)) * Math.max(0, Math.floor(Number(qtdProduto) || 0));
}

export function totalAdicionaisCarrinho(
  adicionais: CartAdicional[] | undefined,
  catalogo: { item: ItemAdicional }[],
): number {
  const byId = new Map(catalogo.map((c) => [c.item.id, Number(c.item.valor) || 0]));
  return (adicionais ?? []).reduce((s, a) => s + (byId.get(a.adicional_id) ?? 0) * Math.max(0, a.quantidade || 0), 0);
}

export function linhaAcompanha(nome: string, qtd: number): string {
  return `${padQtd(qtd)} ${nome}`;
}
