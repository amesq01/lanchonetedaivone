import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteItemAcompanha,
  deleteItemAdicional,
  getItensAcompanha,
  getItensAdicional,
  saveItemAcompanha,
  saveItemAdicional,
} from '../../lib/api';
import { invalidateProdutosQueries, queryKeys } from '../../lib/queryClient';
import type { ItemAcompanha, ItemAdicional } from '../../types/database';

export function AbaAcompanha() {
  const queryClient = useQueryClient();
  const { data: lista = [], isLoading } = useQuery({ queryKey: queryKeys.itensAcompanha, queryFn: getItensAcompanha });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ItemAcompanha | null>(null);
  const [nome, setNome] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [confirmarExcluir, setConfirmarExcluir] = useState<ItemAcompanha | null>(null);

  const abrir = (item?: ItemAcompanha) => {
    if (item) {
      setEditing(item);
      setNome(item.nome);
      setAtivo(item.ativo);
    } else {
      setEditing(null);
      setNome('');
      setAtivo(true);
    }
    setOpen(true);
  };

  const mutationSave = useMutation({
    mutationFn: () => saveItemAcompanha({
      ...(editing && { id: editing.id }),
      nome,
      ativo,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.itensAcompanha });
      invalidateProdutosQueries(queryClient);
      setOpen(false);
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao salvar.'),
  });

  const mutationDel = useMutation({
    mutationFn: (id: string) => deleteItemAcompanha(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.itensAcompanha });
      invalidateProdutosQueries(queryClient);
      setConfirmarExcluir(null);
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao excluir.'),
  });

  if (isLoading) return <p className="text-stone-500">Carregando...</p>;

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <button type="button" onClick={() => abrir()} className="rounded-lg bg-amber-600 px-4 py-2 text-white hover:bg-amber-700">
          Novo acompanhamento
        </button>
      </div>
      <div className="overflow-hidden rounded-xl bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-left text-stone-600">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">Ativo</th>
              <th className="px-4 py-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-6 text-stone-500">Nenhum acompanhamento cadastrado.</td></tr>
            )}
            {lista.map((item) => (
              <tr key={item.id} className="border-b border-stone-100">
                <td className="px-4 py-3 font-medium">{item.codigo}</td>
                <td className="px-4 py-3">{item.nome}</td>
                <td className="px-4 py-3">{item.ativo ? 'Sim' : 'Não'}</td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => abrir(item)} className="mr-2 text-amber-600 hover:underline">Editar</button>
                  <button type="button" onClick={() => setConfirmarExcluir(item)} className="text-red-600 hover:underline">Excluir</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => { e.preventDefault(); mutationSave.mutate(); }}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-3"
          >
            <h2 className="text-lg font-semibold text-stone-800">{editing ? 'Editar acompanhamento' : 'Novo acompanhamento'}</h2>
            {editing && (
              <p className="text-sm text-stone-500">Código automático: <span className="font-medium text-stone-700">{editing.codigo}</span></p>
            )}
            {!editing && <p className="text-xs text-stone-500">O código (ACO001, ACO002…) é gerado automaticamente.</p>}
            <div>
              <label className="block text-sm font-medium text-stone-600">Nome *</label>
              <input value={nome} onChange={(e) => setNome(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: Hashi, Sachê de shoyu" />
              <p className="mt-1 text-xs text-stone-500">A quantidade (ex.: 1 hashi por temaki) é definida no cadastro de cada produto.</p>
            </div>
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="rounded border-stone-300" />
              Ativo
            </label>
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
            <p className="text-sm text-stone-700 mb-4">Excluir {confirmarExcluir.nome}? Ele sai dos produtos vinculados.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => mutationDel.mutate(confirmarExcluir.id)} disabled={mutationDel.isPending} className="flex-1 rounded-lg bg-red-600 py-2 text-white hover:bg-red-700 disabled:opacity-50">Excluir</button>
              <button type="button" onClick={() => setConfirmarExcluir(null)} className="rounded-lg border border-stone-300 px-4 py-2 text-stone-600">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AbaAdicional() {
  const queryClient = useQueryClient();
  const { data: lista = [], isLoading } = useQuery({ queryKey: queryKeys.itensAdicional, queryFn: getItensAdicional });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ItemAdicional | null>(null);
  const [nome, setNome] = useState('');
  const [valor, setValor] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [confirmarExcluir, setConfirmarExcluir] = useState<ItemAdicional | null>(null);

  const abrir = (item?: ItemAdicional) => {
    if (item) {
      setEditing(item);
      setNome(item.nome);
      setValor(String(item.valor));
      setAtivo(item.ativo);
    } else {
      setEditing(null);
      setNome('');
      setValor('');
      setAtivo(true);
    }
    setOpen(true);
  };

  const mutationSave = useMutation({
    mutationFn: () => saveItemAdicional({
      ...(editing && { id: editing.id }),
      nome,
      valor: Number(valor),
      ativo,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.itensAdicional });
      invalidateProdutosQueries(queryClient);
      setOpen(false);
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao salvar.'),
  });

  const mutationDel = useMutation({
    mutationFn: (id: string) => deleteItemAdicional(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.itensAdicional });
      invalidateProdutosQueries(queryClient);
      setConfirmarExcluir(null);
    },
    onError: (e) => alert(e instanceof Error ? e.message : 'Erro ao excluir.'),
  });

  if (isLoading) return <p className="text-stone-500">Carregando...</p>;

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <button type="button" onClick={() => abrir()} className="rounded-lg bg-amber-600 px-4 py-2 text-white hover:bg-amber-700">
          Novo adicional
        </button>
      </div>
      <div className="overflow-hidden rounded-xl bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-left text-stone-600">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">Valor</th>
              <th className="px-4 py-3">Ativo</th>
              <th className="px-4 py-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-stone-500">Nenhum adicional cadastrado.</td></tr>
            )}
            {lista.map((item) => (
              <tr key={item.id} className="border-b border-stone-100">
                <td className="px-4 py-3 font-medium">{item.codigo}</td>
                <td className="px-4 py-3">{item.nome}</td>
                <td className="px-4 py-3">R$ {Number(item.valor).toFixed(2)}</td>
                <td className="px-4 py-3">{item.ativo ? 'Sim' : 'Não'}</td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => abrir(item)} className="mr-2 text-amber-600 hover:underline">Editar</button>
                  <button type="button" onClick={() => setConfirmarExcluir(item)} className="text-red-600 hover:underline">Excluir</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => { e.preventDefault(); mutationSave.mutate(); }}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-3"
          >
            <h2 className="text-lg font-semibold text-stone-800">{editing ? 'Editar adicional' : 'Novo adicional'}</h2>
            {editing && (
              <p className="text-sm text-stone-500">Código automático: <span className="font-medium text-stone-700">{editing.codigo}</span></p>
            )}
            {!editing && <p className="text-xs text-stone-500">O código (ADI001, ADI002…) é gerado automaticamente.</p>}
            <div>
              <label className="block text-sm font-medium text-stone-600">Nome *</label>
              <input value={nome} onChange={(e) => setNome(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="Ex: Extra cream cheese" />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-600">Valor (R$) *</label>
              <input type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} required className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
              <p className="mt-1 text-xs text-stone-500">A quantidade (ex.: 1 extra cream cheese por produto) é definida no cadastro de cada produto.</p>
            </div>
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="rounded border-stone-300" />
              Ativo
            </label>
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
            <p className="text-sm text-stone-700 mb-4">Excluir {confirmarExcluir.nome}? Ele sai dos produtos vinculados.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => mutationDel.mutate(confirmarExcluir.id)} disabled={mutationDel.isPending} className="flex-1 rounded-lg bg-red-600 py-2 text-white hover:bg-red-700 disabled:opacity-50">Excluir</button>
              <button type="button" onClick={() => setConfirmarExcluir(null)} className="rounded-lg border border-stone-300 px-4 py-2 text-stone-600">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
