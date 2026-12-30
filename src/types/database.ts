export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: 'admin' | 'atendente' | 'cozinha';
          codigo: string | null;
          nome: string;
          email: string;
          telefone: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['profiles']['Row'], 'created_at' | 'updated_at'> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
      };
      config: {
        Row: {
          key: string;
          value: Json;
          updated_at: string;
        };
        Insert: { key: string; value: Json; updated_at?: string };
        Update: { key?: string; value?: Json; updated_at?: string };
      };
      mesas: {
        Row: {
          id: string;
          numero: number;
          nome: string;
          is_viagem: boolean;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['mesas']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['mesas']['Insert']>;
      };
      comandas: {
        Row: {
          id: string;
          mesa_id: string;
          atendente_id: string;
          nome_cliente: string;
          telefone: string | null;
          aberta: boolean;
          forma_pagamento: string | null;
          encerrada_em: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['comandas']['Row'], 'created_at' | 'updated_at'> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['comandas']['Insert']>;
      };
      categorias: {
        Row: {
          id: string;
          nome: string;
          ordem: number;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['categorias']['Row'], 'created_at'> & { created_at?: string };
        Update: Partial<Database['public']['Tables']['categorias']['Insert']>;
      };
      produto_categorias: {
        Row: {
          produto_id: string;
          categoria_id: string;
        };
        Insert: Database['public']['Tables']['produto_categorias']['Row'];
        Update: Partial<Database['public']['Tables']['produto_categorias']['Insert']>;
      };
      produtos: {
        Row: {
          id: string;
          codigo: string;
          nome: string | null;
          descricao: string;
          ingredientes: string | null;
          acompanhamentos: string | null;
          valor: number;
          quantidade: number;
          quantidade_minima: number;
          ativo: boolean;
          visivel_loja_online: boolean;
          imagem_url: string | null;
          imagens: string[] | null;
          vai_para_cozinha: boolean;
          categoria_id: string | null;
          em_promocao: boolean;
          valor_promocional: number | null;
          valor_na_casa: number | null;
          em_promocao_na_casa: boolean;
          valor_promocional_na_casa: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['produtos']['Row'], 'created_at' | 'updated_at'> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['produtos']['Insert']>;
      };
      cupons: {
        Row: {
          id: string;
          codigo: string;
          porcentagem: number;
          valor_maximo: number | null;
          valido_ate: string;
          quantidade_usos: number;
          usos_restantes: number;
          ativo: boolean;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['cupons']['Row'], 'created_at'> & { created_at?: string };
        Update: Partial<Database['public']['Tables']['cupons']['Insert']>;
      };
      pedidos: {
        Row: {
          id: string;
          numero: number;
          comanda_id: string | null;
          origem: 'presencial' | 'viagem' | 'online';
          status: 'aguardando_pagamento' | 'aguardando_aceite' | 'novo_pedido' | 'em_preparacao' | 'finalizado' | 'cancelado';
          lancado_pelo_admin: boolean;
          cliente_nome: string | null;
          cliente_whatsapp: string | null;
          cliente_endereco: string | null;
          forma_pagamento: string | null;
          troco_para: number | null;
          observacoes: string | null;
          cupom_id: string | null;
          desconto: number;
          taxa_entrega: number;
          encerrado_em: string | null;
          motivo_cancelamento: string | null;
          cancelado_por: string | null;
          cancelado_em: string | null;
          tipo_entrega: 'entrega' | 'retirada' | null;
          ponto_referencia: string | null;
          imprimido_entrega_em: string | null;
          aceito_em: string | null;
          pedido_pago: boolean;
          infinitepay_slug: string | null;
          infinitepay_transaction_nsu: string | null;
          infinitepay_checkout_url: string | null;
          entregador_id: string | null;
          entregador_nome: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['pedidos']['Row'], 'created_at' | 'updated_at' | 'entregador_id' | 'entregador_nome'> & {
          created_at?: string;
          updated_at?: string;
          entregador_id?: string | null;
          entregador_nome?: string | null;
        };
        Update: Partial<Database['public']['Tables']['pedidos']['Insert']>;
      };
      pedido_itens: {
        Row: {
          id: string;
          pedido_id: string;
          produto_id: string;
          quantidade: number;
          valor_unitario: number;
          observacao: string | null;
          cozinha_preparado: boolean;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['pedido_itens']['Row'], 'created_at' | 'cozinha_preparado'> & {
          created_at?: string;
          cozinha_preparado?: boolean;
        };
        Update: Partial<Database['public']['Tables']['pedido_itens']['Insert']>;
      };
      itens_acompanha: {
        Row: {
          id: string;
          codigo: string;
          nome: string;
          quantidade: number;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['itens_acompanha']['Row'], 'id' | 'codigo' | 'created_at' | 'updated_at'> & {
          id?: string;
          codigo?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['itens_acompanha']['Insert']>;
      };
      itens_adicional: {
        Row: {
          id: string;
          codigo: string;
          nome: string;
          valor: number;
          quantidade: number;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['itens_adicional']['Row'], 'id' | 'codigo' | 'created_at' | 'updated_at'> & {
          id?: string;
          codigo?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['itens_adicional']['Insert']>;
      };
      produto_itens_acompanha: {
        Row: { produto_id: string; item_id: string; quantidade: number };
        Insert: Database['public']['Tables']['produto_itens_acompanha']['Row'];
        Update: Partial<Database['public']['Tables']['produto_itens_acompanha']['Insert']>;
      };
      produto_itens_adicional: {
        Row: { produto_id: string; item_id: string; quantidade: number };
        Insert: Database['public']['Tables']['produto_itens_adicional']['Row'];
        Update: Partial<Database['public']['Tables']['produto_itens_adicional']['Insert']>;
      };
      pedido_item_acompanha: {
        Row: {
          id: string;
          pedido_item_id: string;
          codigo: string;
          nome: string;
          quantidade: number;
        };
        Insert: Omit<Database['public']['Tables']['pedido_item_acompanha']['Row'], 'id'> & { id?: string };
        Update: Partial<Database['public']['Tables']['pedido_item_acompanha']['Insert']>;
      };
      pedido_item_adicional: {
        Row: {
          id: string;
          pedido_item_id: string;
          codigo: string;
          nome: string;
          quantidade: number;
          valor_unitario: number;
        };
        Insert: Omit<Database['public']['Tables']['pedido_item_adicional']['Row'], 'id'> & { id?: string };
        Update: Partial<Database['public']['Tables']['pedido_item_adicional']['Insert']>;
      };
      insumos: {
        Row: {
          id: string;
          nome: string;
          unidade: 'un' | 'kg' | 'g' | 'L' | 'ml';
          custo_unitario: number;
          ativo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['insumos']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['insumos']['Insert']>;
      };
      produto_insumos: {
        Row: {
          produto_id: string;
          insumo_id: string;
          quantidade: number;
        };
        Insert: Database['public']['Tables']['produto_insumos']['Row'];
        Update: Partial<Database['public']['Tables']['produto_insumos']['Insert']>;
      };
      entregadores: {
        Row: {
          id: string;
          nome: string;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['entregadores']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['entregadores']['Insert']>;
      };
      caixa_categorias: {
        Row: {
          id: string;
          nome: string;
          ordem: number;
          ativo: boolean;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['caixa_categorias']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['caixa_categorias']['Insert']>;
      };
      caixa_saidas: {
        Row: {
          id: string;
          categoria_id: string;
          data: string;
          valor: number;
          descricao: string | null;
          forma_pagamento: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['caixa_saidas']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['caixa_saidas']['Insert']>;
      };
      notificacoes: {
        Row: {
          id: string;
          atendente_id: string;
          pedido_id: string;
          pedido_numero: number;
          tipo: string;
          mensagem: string;
          visto: boolean;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['notificacoes']['Row'], 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['notificacoes']['Insert']>;
      };
    };
    Views: Record<string, never>;
    Functions: {
      next_pedido_numero: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      decrementar_estoque_itens: {
        Args: {
          p_itens: Json;
        };
        Returns: null;
      };
      restaurar_estoque_pedido: {
        Args: {
          p_pedido_id: string;
        };
        Returns: null;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Mesa = Database['public']['Tables']['mesas']['Row'];
export type Comanda = Database['public']['Tables']['comandas']['Row'];
export type Categoria = Database['public']['Tables']['categorias']['Row'];
export type ProdutoCategoria = Database['public']['Tables']['produto_categorias']['Row'];
export type Produto = Database['public']['Tables']['produtos']['Row'];
export type ItemAcompanha = Database['public']['Tables']['itens_acompanha']['Row'];
export type ItemAdicional = Database['public']['Tables']['itens_adicional']['Row'];
export type Cupom = Database['public']['Tables']['cupons']['Row'];
export type Insumo = Database['public']['Tables']['insumos']['Row'];
export type ProdutoInsumo = Database['public']['Tables']['produto_insumos']['Row'];
export type Entregador = Database['public']['Tables']['entregadores']['Row'];
export type CaixaCategoria = Database['public']['Tables']['caixa_categorias']['Row'];
export type CaixaSaida = Database['public']['Tables']['caixa_saidas']['Row'];

export const UNIDADES_INSUMO = ['un', 'kg', 'g', 'L', 'ml'] as const;
export type UnidadeInsumo = (typeof UNIDADES_INSUMO)[number];

/** Produto com categorias (via produto_categorias). categorias é array de { id, nome }. */
export type ProdutoWithCategorias = Produto & {
  produto_categorias?: { categoria_id: string; categorias: { id: string; nome: string } | null }[];
  produto_itens_acompanha?: { quantidade: number; itens_acompanha: ItemAcompanha | null }[];
  produto_itens_adicional?: { quantidade: number; itens_adicional: ItemAdicional | null }[];
};

export type OrigemPreco = 'presencial' | 'viagem' | 'online';

export type ProdutoPrecoFields = Pick<
  Produto,
  'valor' | 'valor_na_casa' | 'em_promocao' | 'valor_promocional' | 'em_promocao_na_casa' | 'valor_promocional_na_casa'
>;

/** Preço base (sem promoção) para a origem informada. */
export function precoBase(produto: ProdutoPrecoFields, origem: OrigemPreco): number {
  if (origem === 'presencial') {
    return Number(produto.valor_na_casa ?? produto.valor);
  }
  return Number(produto.valor);
}

/** Preço de venda efetivo (com promoção da faixa correspondente). */
export function precoVenda(produto: ProdutoPrecoFields, origem: OrigemPreco = 'online'): number {
  if (origem === 'presencial') {
    if (
      produto.em_promocao_na_casa &&
      produto.valor_promocional_na_casa != null &&
      Number(produto.valor_promocional_na_casa) > 0
    ) {
      return Number(produto.valor_promocional_na_casa);
    }
    return precoBase(produto, origem);
  }
  if (produto.em_promocao && produto.valor_promocional != null && Number(produto.valor_promocional) > 0) {
    return Number(produto.valor_promocional);
  }
  return precoBase(produto, origem);
}

/** Indica se há promoção ativa na faixa da origem. */
export function emPromocaoPorOrigem(produto: ProdutoPrecoFields, origem: OrigemPreco): boolean {
  if (origem === 'presencial') {
    return (
      produto.em_promocao_na_casa &&
      produto.valor_promocional_na_casa != null &&
      Number(produto.valor_promocional_na_casa) > 0
    );
  }
  return produto.em_promocao && produto.valor_promocional != null && Number(produto.valor_promocional) > 0;
}

/** Lista de URLs de imagens do produto: imagens se houver, senão [imagem_url] se existir. */
export function imagensProduto(produto: Pick<Produto, 'imagem_url' | 'imagens'>): string[] {
  const arr = produto.imagens && Array.isArray(produto.imagens) ? produto.imagens : [];
  if (arr.length > 0) return arr;
  if (produto.imagem_url) return [produto.imagem_url];
  return [];
}
export type Pedido = Database['public']['Tables']['pedidos']['Row'];
export type PedidoItem = Database['public']['Tables']['pedido_itens']['Row'];

export type PedidoWithItens = Pedido & {
  pedido_itens: (PedidoItem & { produtos: Produto | null })[];
};
