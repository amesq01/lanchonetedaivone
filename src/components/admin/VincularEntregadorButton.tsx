import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getEntregadores, setPedidoEntregador } from '../../lib/api';
import { queryKeys } from '../../lib/queryClient';

export function pedidoAceitaEntregador(p: {
  status?: string;
  origem?: string | null;
  tipo_entrega?: string | null;
}): boolean {
  if (p.status !== 'finalizado') return false;
  const o = String(p.origem ?? '').toLowerCase();
  if (o === 'viagem') return true;
  if (o === 'online') return String(p.tipo_entrega ?? '').toLowerCase() !== 'retirada';
  return false;
}

export default function VincularEntregadorButton({
  pedido,
}: {
  pedido: {
    id: string;
    numero: number;
    status?: string;
    origem?: string | null;
    tipo_entrega?: string | null;
    entregador_id?: string | null;
    entregador_nome?: string | null;
  };
}) {
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [entregadorSel, setEntregadorSel] = useState(pedido.entregador_id ?? '');

  const { data: entregadores = [] } = useQuery({
    queryKey: queryKeys.entregadores,
    queryFn: getEntregadores,
    staleTime: 60 * 1000,
    enabled: aberto,
  });

  const mutation = useMutation({
    mutationFn: (entregadorId: string | null) => setPedidoEntregador(pedido.id, entregadorId),
    onSuccess: () => {
      setAberto(false);
      queryClient.invalidateQueries({ queryKey: queryKeys.pedidosOnline });
      queryClient.invalidateQueries({ queryKey: queryKeys.pedidosViagem });
    },
    onError: (e) => {
      alert(e instanceof Error ? e.message : 'Erro ao vincular entregador.');
    },
  });

  if (!pedidoAceitaEntregador(pedido)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setEntregadorSel(pedido.entregador_id ?? '');
          setAberto(true);
        }}
        className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-amber-800 hover:bg-amber-100"
      >
        {pedido.entregador_nome ? `Entregador: ${pedido.entregador_nome}` : 'Vincular entregador'}
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <h3 className="mb-2 font-semibold text-stone-800">Vincular entregador</h3>
            <p className="mb-4 text-sm text-stone-600">Pedido #{pedido.numero}</p>
            {entregadores.length === 0 ? (
              <p className="mb-4 text-sm text-stone-500">Nenhum entregador cadastrado. Cadastre em Taxa de entrega.</p>
            ) : (
              <label className="mb-4 block text-sm text-stone-700">
                Entregador
                <select
                  value={entregadorSel}
                  onChange={(e) => setEntregadorSel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                >
                  <option value="">Selecione</option>
                  {entregadores.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!entregadorSel || mutation.isPending}
                onClick={() => mutation.mutate(entregadorSel || null)}
                className="flex-1 rounded-lg bg-amber-600 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {mutation.isPending ? 'Salvando...' : 'Salvar'}
              </button>
              {pedido.entregador_id && (
                <button
                  type="button"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate(null)}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-600 hover:bg-stone-50"
                >
                  Remover
                </button>
              )}
              <button
                type="button"
                onClick={() => setAberto(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-600 hover:bg-stone-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
