import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteEntregador, getConfig, getEntregadores, saveEntregador, setConfig } from '../../lib/api';
import { queryKeys } from '../../lib/queryClient';
import type { Entregador } from '../../types/database';

export default function AdminTaxaEntrega() {
  const queryClient = useQueryClient();
  const { data, isLoading: loading } = useQuery({
    queryKey: queryKeys.configTaxaEntrega,
    queryFn: () => getConfig('taxa_entrega'),
    staleTime: Infinity,
  });
  const entregadoresQuery = useQuery({
    queryKey: queryKeys.entregadores,
    queryFn: getEntregadores,
  });
  const [valor, setValor] = useState('0');
  useEffect(() => {
    if (data != null) setValor(String(data));
  }, [data]);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Entregador | null>(null);
  const [nome, setNome] = useState('');
  const [confirmarExcluir, setConfirmarExcluir] = useState<Entregador | null>(null);

  const handleSave = async () => {
    setSaving(true);
    try {
      await setConfig('taxa_entrega', Number(valor));
      queryClient.invalidateQueries({ queryKey: queryKeys.configTaxaEntrega });
      queryClient.invalidateQueries({ queryKey: queryKeys.lojaConfig });
    } finally {
      setSaving(false);
    }
  };

  const abrir = (item?: Entregador) => {
    setEditing(item ?? null);
    setNome(item?.nome ?? '');
    setOpen(true);
  };

  const mutationSave = useMutation({
    mutationFn: () => saveEntregador({ ...(editing && { id: editing.id }), nome }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.entregadores });
      setOpen(false);
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao salvar entregador.'),
  });

  const mutationDel = useMutation({
    mutationFn: (id: string) => deleteEntregador(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.entregadores });
      setConfirmarExcluir(null);
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao excluir entregador.'),
  });

  const lista = entregadoresQuery.data ?? [];

  if (loading) return <p className="text-stone-500">Carregando...</p>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-stone-800 mb-6">Taxa de entrega</h1>
      <p className="text-stone-600 mb-4">Valor fixo utilizado apenas para pedidos online.</p>
      <div className="flex flex-wrap items-end gap-4 rounded-xl bg-white p-6 shadow-sm max-w-md mb-8">
        <div className="flex-1 min-w-[120px]">
          <label className="block text-sm font-medium text-stone-600">Valor (R$)</label>
          <input type="number" step="0.01" min="0" value={valor} onChange={(e) => setValor(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
        </div>
        <button onClick={handleSave} disabled={saving} className="rounded-lg bg-amber-600 px-4 py-2 text-white hover:bg-amber-700 disabled:opacity-50">
          {saving ? 'Salvando...' : 'Salvar'}
        </button>
      </div>

      <div className="max-w-md">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-stone-800">Entregadores</h2>
          <button type="button" onClick={() => abrir()} className="rounded-lg bg-amber-600 px-4 py-2 text-sm text-white hover:bg-amber-700">
            Novo entregador
          </button>
        </div>
        <p className="mb-3 text-sm text-stone-500">Cadastre só o nome.</p>
        <div className="overflow-hidden rounded-xl bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-left text-stone-600">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3 w-32">Ações</th>
              </tr>
            </thead>
            <tbody>
              {entregadoresQuery.isLoading && (
                <tr><td colSpan={2} className="px-4 py-6 text-stone-500">Carregando...</td></tr>
              )}
              {!entregadoresQuery.isLoading && lista.length === 0 && (
                <tr><td colSpan={2} className="px-4 py-6 text-stone-500">Nenhum entregador cadastrado.</td></tr>
              )}
              {lista.map((item) => (
                <tr key={item.id} className="border-b border-stone-100">
                  <td className="px-4 py-3">{item.nome}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => abrir(item)} className="mr-2 text-amber-600 hover:underline">Editar</button>
                    <button type="button" onClick={() => setConfirmarExcluir(item)} className="text-red-600 hover:underline">Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => { e.preventDefault(); mutationSave.mutate(); }}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-3"
          >
            <h2 className="text-lg font-semibold text-stone-800">{editing ? 'Editar entregador' : 'Novo entregador'}</h2>
            <div>
              <label className="block text-sm font-medium text-stone-600">Nome *</label>
              <input value={nome} onChange={(e) => setNome(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: João" autoFocus />
            </div>
            <div className="flex gap-2 pt-2">
              <button type="submit" disabled={mutationSave.isPending} className="flex-1 rounded-lg bg-amber-600 py-2 text-white hover:bg-amber-700 disabled:opacity-50">
                {mutationSave.isPending ? 'Salvando...' : editing ? 'Salvar' : 'Cadastrar'}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-stone-600">Cancelar</button>
            </div>
          </form>
        </div>
      )}

      {confirmarExcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <p className="text-sm text-stone-700 mb-4">Excluir {confirmarExcluir.nome}?</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => mutationDel.mutate(confirmarExcluir.id)}
                disabled={mutationDel.isPending}
                className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {mutationDel.isPending ? 'Excluindo...' : 'Excluir'}
              </button>
              <button type="button" onClick={() => setConfirmarExcluir(null)} className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-600">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
