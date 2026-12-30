import { QueryClient, type QueryClient as QueryClientType } from '@tanstack/react-query';

/** Query keys usados no app para cache e invalidação. */
export const queryKeys = {
  pedidosOnline: ['pedidos-online'] as const,
  pedidosViagem: ['pedidos-viagem'] as const,
  pedidosCozinha: ['pedidos-cozinha'] as const,
  adminSidebarCounts: ['admin-sidebar-counts'] as const,
  produtos: (ativoOnly?: boolean) => (ativoOnly === undefined ? ['produtos'] as const : ['produtos', { ativoOnly }] as const),
  produtosEstoqueBaixo: ['produtos-estoque-baixo'] as const,
  /** Catálogo completo da loja (incl. sem estoque / inativos) para máscara de indisponível. */
  produtosLojaOnline: ['produtos', 'loja-online-catalogo'] as const,
  categorias: ['categorias'] as const,
  mesasDashboard: ['mesas-dashboard'] as const,
  /** Atendente: detalhe da mesa (comanda + pedidos). Invalida em Realtime ao mudar comandas/pedidos. */
  mesaDetail: (mesaId: string) => ['mesa-detail', mesaId] as const,
  /** Admin: detalhe da mesa (comanda + pedidos + conta + pagamentos). Invalida em Realtime. */
  adminMesaDetail: (mesaId: string) => ['admin-mesa-detail', mesaId] as const,
  /** Config da loja online (aberta, soRetirada, agenda, formas, taxa). Invalida quando admin altera. */
  lojaConfig: ['loja-config'] as const,
  cuponsAtivos: ['cupons-ativos'] as const,
  atendentes: ['atendentes'] as const,
  cupons: ['cupons'] as const,
  configTaxaEntrega: ['config', 'taxa_entrega'] as const,
  entregadores: ['entregadores'] as const,
  insumos: ['insumos'] as const,
  itensAcompanha: ['itens-acompanha'] as const,
  itensAdicional: ['itens-adicional'] as const,
  fichaTecnica: (produtoId: string) => ['ficha-tecnica', produtoId] as const,
  relatorioCmv: (desde: string, ate: string) => ['relatorio-cmv', desde, ate] as const,
  caixaCategorias: ['caixa-categorias'] as const,
  caixaSaidas: (desde: string, ate: string) => ['caixa-saidas', desde, ate] as const,
  relatorioFluxoCaixa: (desde: string, ate: string) => ['relatorio-fluxo-caixa', desde, ate] as const,
} as const;

/** Invalida catálogo e estoque (admin, loja, banner) após pedido ou UPDATE em produtos. */
export function invalidateProdutosQueries(queryClient: QueryClientType) {
  queryClient.invalidateQueries({ queryKey: ['produtos'] });
  queryClient.invalidateQueries({ queryKey: queryKeys.produtosLojaOnline });
  queryClient.invalidateQueries({ queryKey: queryKeys.produtosEstoqueBaixo });
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30s
      refetchOnWindowFocus: false,
    },
  },
});
