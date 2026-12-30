import { supabase } from './supabase';
import type { Database } from '../types/database';
import type { Entregador, ItemAdicional, ItemAcompanha, OrigemPreco, ProdutoWithCategorias } from '../types/database';
import { precoVenda } from '../types/database';
import { acompanhamentosDoProduto, adicionaisDoProduto, linhaAcompanha, qtdAcompanhaTotal } from './complementos';

type ConfigKey = 'taxa_entrega' | 'quantidade_mesas';

/** Exige que o usuário atual seja admin. Usado para transferência de pedidos entre mesas. */
async function exigirAdminTransferencia(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Não autorizado.');
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if ((profile as { role: string } | null)?.role !== 'admin') {
    throw new Error('Apenas o admin pode transferir pedidos entre mesas.');
  }
}

export async function getConfig(key: ConfigKey): Promise<number> {
  const { data } = await supabase.from('config').select('value').eq('key', key).single();
  const row = data as { value?: unknown } | null;
  const v = row?.value;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export async function setConfig(key: ConfigKey, value: number) {
  await (supabase as any).from('config').upsert({ key, value, updated_at: new Date().toISOString() });
}

/** Valor bruto de config (string ou number). */
export async function getConfigValue(key: string): Promise<string | number | null> {
  const { data } = await supabase.from('config').select('value').eq('key', key).maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  if (v === undefined || v === null) return null;
  return typeof v === 'string' || typeof v === 'number' ? v : null;
}

export async function setConfigValue(key: string, value: string | number) {
  await (supabase as any).from('config').upsert({ key, value, updated_at: new Date().toISOString() });
}

const FORMAS_PAGAMENTO_PADRAO = ['PIX', 'Crédito', 'Débito', 'Dinheiro'];

/** Pagamento online via checkout hospedado da InfinitePay. */
export const FORMA_PAGAR_AGORA = 'PAGAR AGORA';

/** Converte texto sem acentos / espaços extras para comparação. */
function formaPagamentoChaveNormalizada(s: string): string {
  return String(s)
    .trim()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function ehFormaPagarAgora(forma: string | null | undefined): boolean {
  return formaPagamentoChaveNormalizada(forma ?? '') === 'pagar agora';
}

/** Unifica rótulos legados (cartão crédito/débito etc.) para o padrão da loja online. */
function migrarFormaPagamentoLojaOnline(s: string): string {
  const t = String(s).trim();
  if (!t) return t;
  const key = formaPagamentoChaveNormalizada(t);
  if (key === 'pagar agora') return FORMA_PAGAR_AGORA;
  if (key.includes('debito')) return 'Débito';
  if (key === 'credito' || key === 'cartao credito' || key === 'cartao de credito') return 'Crédito';
  return t;
}

function ordenarFormasPagamentoLoja(formas: string[]): string[] {
  const rest: string[] = [];
  let temPagarAgora = false;
  for (const f of formas) {
    if (ehFormaPagarAgora(f)) temPagarAgora = true;
    else rest.push(f);
  }
  return temPagarAgora ? [FORMA_PAGAR_AGORA, ...rest] : rest;
}

/** Formas de pagamento disponíveis na loja online. Retorna as marcadas no admin. */
export async function getLojaOnlineFormasPagamento(): Promise<string[]> {
  const { data } = await supabase.from('config').select('value').eq('key', 'loja_online_formas_pagamento').maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  if (!Array.isArray(v) || v.length === 0) return [...FORMAS_PAGAMENTO_PADRAO];
  return ordenarFormasPagamentoLoja(
    v.filter((x): x is string => typeof x === 'string').map(migrarFormaPagamentoLojaOnline),
  );
}

/** Atualiza as formas de pagamento disponíveis na loja online. */
export async function setLojaOnlineFormasPagamento(formas: string[]) {
  const validas = ordenarFormasPagamentoLoja(
    formas.filter((f) => typeof f === 'string' && f.trim()).map(migrarFormaPagamentoLojaOnline),
  );
  await (supabase as any).from('config').upsert({ key: 'loja_online_formas_pagamento', value: validas.length ? validas : FORMAS_PAGAMENTO_PADRAO, updated_at: new Date().toISOString() });
}

/** Lanchonete aberta para pedidos online? (toggle admin). Default true se não configurado. */
export async function getLanchoneteAberta(): Promise<boolean> {
  const v = await getConfigValue('pedido_online_aberta');
  if (v === null || v === undefined) return true;
  return Number(v) === 1;
}

export async function setLanchoneteAberta(aberta: boolean) {
  await setConfigValue('pedido_online_aberta', aberta ? 1 : 0);
}

/** Pedidos online disponíveis apenas para retirada? (toggle admin). Default false. */
export async function getLojaOnlineSoRetirada(): Promise<boolean> {
  const v = await getConfigValue('loja_online_so_retirada');
  if (v === null || v === undefined) return false;
  return Number(v) === 1;
}

export async function setLojaOnlineSoRetirada(soRetirada: boolean) {
  await setConfigValue('loja_online_so_retirada', soRetirada ? 1 : 0);
}

/** Horário de abertura da loja online (ex.: "08:00"). null se não configurado. @deprecated Use getLojaOnlineAgendaAbertura */
export async function getLojaOnlineHorarioAbertura(): Promise<string | null> {
  const agenda = await getLojaOnlineAgendaAbertura();
  return agenda.horario || null;
}

export async function setLojaOnlineHorarioAbertura(horario: string) {
  const agenda = await getLojaOnlineAgendaAbertura();
  await setLojaOnlineAgendaAbertura(agenda.dias, horario.trim() || '');
}

/** Agenda de abertura: dias da semana (0=dom, 1=seg, ..., 6=sáb) e horário "HH:mm". */
export async function getLojaOnlineAgendaAbertura(): Promise<{ dias: number[]; horario: string }> {
  const { data } = await supabase.from('config').select('value').eq('key', 'loja_online_agenda_abertura').maybeSingle();
  const v = (data as { value?: { dias?: number[]; horario?: string } } | null)?.value;
  if (v && typeof v === 'object' && Array.isArray(v.dias) && typeof v.horario === 'string' && v.horario.trim()) {
    return { dias: v.dias.filter((d) => d >= 0 && d <= 6), horario: v.horario.trim() };
  }
  const legacy = await getConfigValue('loja_online_horario_abertura');
  const horarioLegacy = legacy != null ? String(legacy).trim() : '';
  return { dias: [1, 2, 3, 4, 5, 6], horario: horarioLegacy || '08:00' };
}

export async function setLojaOnlineAgendaAbertura(dias: number[], horario: string) {
  const h = horario.trim() || '08:00';
  const d = dias.filter((x) => x >= 0 && x <= 6);
  await (supabase as any).from('config').upsert({ key: 'loja_online_agenda_abertura', value: { dias: d.length ? d : [1, 2, 3, 4, 5, 6], horario: h }, updated_at: new Date().toISOString() });
}

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function formatarHoraExibicao(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  const hour = parseInt(h ?? '0', 10);
  const min = parseInt(m ?? '0', 10);
  if (Number.isNaN(hour)) return hhmm;
  if (hour === 0 && min === 0) return 'meia-noite';
  if (min === 0) return `${hour}h`;
  return `${hour}h${min.toString().padStart(2, '0')}`;
}

/** Deriva a mensagem de abertura a partir da agenda (síncrono). "Abre hoje às 19h" ou "Abre segunda às 19h" etc. */
export function mensagemAberturaFromAgenda(agenda: { dias: number[]; horario: string }): string | null {
  if (!agenda.horario || agenda.dias.length === 0) return null;
  const horaFmt = formatarHoraExibicao(agenda.horario);
  const hoje = new Date().getDay();
  if (agenda.dias.includes(hoje)) return `Abre hoje às ${horaFmt}`;
  for (let i = 1; i <= 7; i++) {
    const prox = (hoje + i) % 7;
    if (agenda.dias.includes(prox)) {
      if (i === 1) return `Abre amanhã às ${horaFmt}`;
      return `Abre ${DIAS_SEMANA[prox]} às ${horaFmt}`;
    }
  }
  return `Abre ${DIAS_SEMANA[agenda.dias[0]]} às ${horaFmt}`;
}

/** Mensagem para o cliente: "Abre hoje às 19h" ou "Abre segunda às 19h" etc. */
export async function getLojaOnlineMensagemAbertura(): Promise<string | null> {
  const agenda = await getLojaOnlineAgendaAbertura();
  return mensagemAberturaFromAgenda(agenda);
}

/** Retorna se o cliente pode fazer pedido online (lanchonete aberta). */
export async function canPlaceOrderOnline(): Promise<{ allowed: boolean; message?: string; mensagemAbertura?: string | null }> {
  const [aberta, mensagem] = await Promise.all([getLanchoneteAberta(), getLojaOnlineMensagemAbertura()]);
  if (aberta) return { allowed: true, mensagemAbertura: mensagem };
  const msg = mensagem
    ? `A lanchonete está fechada para pedidos online. ${mensagem.charAt(0).toLowerCase() + mensagem.slice(1)}.`
    : 'A lanchonete está fechada para pedidos online no momento. Tente novamente mais tarde.';
  return { allowed: false, message: msg, mensagemAbertura: mensagem };
}

export async function getMesas() {
  const { data, error } = await supabase.from('mesas').select('*').order('numero');
  if (error) throw error;
  return data as Database['public']['Tables']['mesas']['Row'][];
}

export async function initMesas(quantidade: number) {
  const mesasExistentes = await getMesas();
  if (mesasExistentes.length > 0) {
    const viagem = mesasExistentes.find((m) => m.is_viagem);
    const nums = Array.from({ length: quantidade }, (_, i) => i + 1);
    const toInsert = nums.filter((n) => !mesasExistentes.some((m) => m.numero === n)).map((numero) => ({ numero, nome: `Mesa ${numero}`, is_viagem: false }));
    if (!viagem) toInsert.push({ numero: 0, nome: 'VIAGEM', is_viagem: true });
    if (toInsert.length) await (supabase as any).from('mesas').insert(toInsert);
  } else {
    const rows = Array.from({ length: quantidade }, (_, i) => ({ numero: i + 1, nome: `Mesa ${i + 1}`, is_viagem: false }));
    rows.push({ numero: 0, nome: 'VIAGEM', is_viagem: true });
    await (supabase as any).from('mesas').insert(rows);
  }
  await setConfig('quantidade_mesas', quantidade);
  return getMesas();
}

export async function getComandaByMesa(mesaId: string) {
  const { data } = await supabase.from('comandas').select('*').eq('mesa_id', mesaId).eq('aberta', true).maybeSingle();
  return data as Database['public']['Tables']['comandas']['Row'] | null;
}

/** Todas as comandas abertas de uma mesa (viagem pode ter várias). */
export async function getComandasAbertasByMesa(mesaId: string): Promise<Database['public']['Tables']['comandas']['Row'][]> {
  const { data } = await supabase.from('comandas').select('*').eq('mesa_id', mesaId).eq('aberta', true).order('created_at');
  return (data ?? []) as Database['public']['Tables']['comandas']['Row'][];
}

/** Comanda aberta da mesa + nome do atendente que abriu. Retorna null se não houver comanda aberta. */
export async function getComandaByMesaComAtendente(mesaId: string): Promise<{ comanda: Database['public']['Tables']['comandas']['Row']; atendente_nome: string } | null> {
  const comanda = await getComandaByMesa(mesaId);
  if (!comanda) return null;
  const { data: profile } = await supabase.from('profiles').select('nome').eq('id', comanda.atendente_id).maybeSingle();
  return { comanda, atendente_nome: (profile as { nome: string } | null)?.nome ?? '-' };
}

/** Mesas com comanda aberta (salão + viagem), atendente, cliente e números dos pedidos. */
export async function getMesasComComandaAberta(): Promise<{ mesa_id: string; atendente_id: string; atendente_nome: string; nome_cliente: string | null; pedidos_numeros: number[] }[]> {
  const [comandasData, mesasData] = await Promise.all([
    supabase.from('comandas').select('id, mesa_id, atendente_id, nome_cliente').eq('aberta', true),
    getMesas(),
  ]);
  const comandas = (comandasData.data ?? []) as { id: string; mesa_id: string; atendente_id: string; nome_cliente: string | null }[];
  const mesaIds = new Set((mesasData ?? []).map((m: any) => m.id));
  const filtradas = comandas.filter((c) => mesaIds.has(c.mesa_id));
  if (!filtradas.length) return [];
  const comandaIds = filtradas.map((c) => c.id);
  const { data: pedidosData } = await supabase.from('pedidos').select('comanda_id, numero').in('comanda_id', comandaIds).neq('status', 'cancelado');
  const pedidosPorComanda: Record<string, number[]> = {};
  (pedidosData ?? []).forEach((p: { comanda_id: string; numero: number }) => {
    if (!pedidosPorComanda[p.comanda_id]) pedidosPorComanda[p.comanda_id] = [];
    pedidosPorComanda[p.comanda_id].push(Number(p.numero));
  });
  const ids = [...new Set(filtradas.map((c) => c.atendente_id))];
  const { data: profiles } = await supabase.from('profiles').select('id, nome').in('id', ids);
  const nomes: Record<string, string> = {};
  (profiles ?? []).forEach((r: any) => { nomes[r.id] = r.nome; });
  return filtradas.map((c) => ({
    mesa_id: c.mesa_id,
    atendente_id: c.atendente_id,
    atendente_nome: nomes[c.atendente_id] ?? '-',
    nome_cliente: c.nome_cliente ?? null,
    pedidos_numeros: (pedidosPorComanda[c.id] ?? []).sort((a, b) => a - b),
  }));
}

/** Mesa IDs que têm comanda aberta (uma única requisição em vez de N) */
export async function getMesaIdsComComandaAberta(): Promise<Set<string>> {
  const { data } = await supabase.from('comandas').select('mesa_id').eq('aberta', true);
  const rows = (data ?? []) as { mesa_id: string }[];
  return new Set(rows.map((r) => r.mesa_id));
}

/** Mesas SEM comanda aberta (livres) para transferência. Apenas admin. Exclui mesa Viagem e mesaIdExcluir se informado. No destino será aberta uma nova comanda. Ordenadas por número (menor para maior). */
export async function getMesasFechadasParaTransferencia(mesaIdExcluir?: string): Promise<{ mesaId: string; mesaNome: string }[]> {
  const todas = await getMesasParaTransferencia(mesaIdExcluir);
  return todas.filter((m) => !m.comandaId).map(({ mesaId, mesaNome }) => ({ mesaId, mesaNome }));
}

/** Mesas para transferência: abertas (com comanda) e livres. Apenas admin. Quando comandaId existe, os pedidos vão para a comanda existente; quando null, será aberta nova comanda. */
export async function getMesasParaTransferencia(mesaIdExcluir?: string): Promise<{ mesaId: string; mesaNome: string; comandaId: string | null }[]> {
  await exigirAdminTransferencia();
  const [comandasAbertasRes, mesasRes] = await Promise.all([
    supabase.from('comandas').select('id, mesa_id').eq('aberta', true),
    supabase.from('mesas').select('id, nome, is_viagem, numero'),
  ]);
  const comandaPorMesa = new Map<string, string>();
  (comandasAbertasRes.data ?? []).forEach((c: any) => comandaPorMesa.set(c.mesa_id, c.id));
  const mesas = (mesasRes.data ?? []) as { id: string; nome: string; is_viagem: boolean; numero: number }[];
  const out: { mesaId: string; mesaNome: string; comandaId: string | null; numero: number }[] = [];
  for (const m of mesas) {
    if (m.is_viagem) continue;
    if (mesaIdExcluir && m.id === mesaIdExcluir) continue;
    const comandaId = comandaPorMesa.get(m.id) ?? null;
    out.push({
      mesaId: m.id,
      mesaNome: m.nome ?? `Mesa ${m.numero}`,
      comandaId,
      numero: typeof m.numero === 'number' && !Number.isNaN(m.numero) ? m.numero : 0,
    });
  }
  out.sort((a, b) => a.numero - b.numero);
  return out.map(({ mesaId, mesaNome, comandaId }) => ({ mesaId, mesaNome, comandaId }));
}

/** Mesma regra que aceitar pedido online: itens para cozinha → novo_pedido; caso contrário → finalizado. */
async function statusPedidoOnlineAposAceite(pedidoId: string): Promise<'novo_pedido' | 'finalizado'> {
  const { data: itens } = await supabase.from('pedido_itens').select('produto_id').eq('pedido_id', pedidoId);
  const ids = [...new Set((itens ?? []).map((i: any) => i.produto_id))];
  let temItemParaCozinha = false;
  if (ids.length > 0) {
    const { data: produtos } = await supabase.from('produtos').select('id, vai_para_cozinha').in('id', ids);
    const byId: Record<string, { vai_para_cozinha: boolean }> = {};
    (produtos ?? []).forEach((p: any) => { byId[p.id] = p; });
    temItemParaCozinha = (itens as any[]).some((i) => Boolean(byId[i.produto_id]?.vai_para_cozinha));
  }
  return temItemParaCozinha ? 'novo_pedido' : 'finalizado';
}

/** Transfere pedidos para outra comanda. Apenas admin. A mesa de destino deve estar com comanda aberta. Se passar fecharComandasOrigemIds, comandas de origem que ficarem sem pedidos são encerradas (mesa fica livre para novo atendimento). */
export async function movePedidosParaOutraComanda(
  pedidoIds: string[],
  comandaIdDestino: string,
  opts?: { novoNomeCliente?: string; fecharComandasOrigemIds?: string[]; onlineParaPresencial?: boolean }
) {
  await exigirAdminTransferencia();
  if (!pedidoIds.length) throw new Error('Nenhum pedido selecionado.');
  const { data: dest, error: errDest } = await supabase.from('comandas').select('id, aberta').eq('id', comandaIdDestino).maybeSingle();
  if (errDest) throw new Error('Erro ao verificar mesa de destino.');
  if (!dest) throw new Error('Mesa de destino não encontrada.');
  if (!(dest as { aberta: boolean }).aberta) throw new Error('A mesa de destino não está com comanda aberta. Só é possível transferir para uma mesa que esteja aberta.');
  const now = new Date().toISOString();
  await (supabase as any).from('pedidos').update({ comanda_id: comandaIdDestino, updated_at: now }).in('id', pedidoIds);
  if (opts?.onlineParaPresencial) {
    const { data: aguardandoRows } = await supabase
      .from('pedidos')
      .select('id')
      .in('id', pedidoIds)
      .eq('origem', 'online')
      .eq('status', 'aguardando_aceite');
    for (const row of (aguardandoRows ?? []) as { id: string }[]) {
      const status = await statusPedidoOnlineAposAceite(row.id);
      await (supabase as any)
        .from('pedidos')
        .update({ status, aceito_em: now, lancado_pelo_admin: true, updated_at: now })
        .eq('id', row.id);
    }
    await (supabase as any)
      .from('pedidos')
      .update({ origem: 'presencial', tipo_entrega: null, taxa_entrega: 0, updated_at: now })
      .in('id', pedidoIds)
      .eq('origem', 'online');
  }
  if (opts?.novoNomeCliente != null && opts.novoNomeCliente.trim()) {
    await (supabase as any).from('comandas').update({ nome_cliente: opts.novoNomeCliente.trim(), updated_at: now }).eq('id', comandaIdDestino);
  }
  if (opts?.fecharComandasOrigemIds?.length) {
    for (const cid of opts.fecharComandasOrigemIds) {
      const { data: rest } = await supabase.from('pedidos').select('id').eq('comanda_id', cid).limit(1);
      if (!(rest ?? []).length) {
        await (supabase as any).from('comandas').update({ aberta: false, forma_pagamento: 'Transferido', encerrada_em: now, updated_at: now }).eq('id', cid);
      }
    }
  }
}

/** Mesa IDs que têm comanda aberta com pelo menos um pedido não finalizado/cancelado */
export async function getMesasIdsComPedidosAbertos(): Promise<Set<string>> {
  const { data: comandasData } = await supabase.from('comandas').select('id, mesa_id').eq('aberta', true);
  const comandas = (comandasData ?? []) as { id: string; mesa_id: string }[];
  if (!comandas.length) return new Set();
  const ids = comandas.map((c) => c.id);
  const { data: pedidosData } = await supabase.from('pedidos').select('comanda_id').in('comanda_id', ids).in('status', ['novo_pedido', 'em_preparacao', 'aguardando_aceite']);
  const pedidos = (pedidosData ?? []) as { comanda_id: string }[];
  const comandasComPedido = new Set(pedidos.map((p) => p.comanda_id));
  const mesaIds = new Set<string>();
  comandas.forEach((c) => { if (comandasComPedido.has(c.id)) mesaIds.add(c.mesa_id); });
  return mesaIds;
}

/** Se há pedidos de viagem em aberto (não finalizados/cancelados) */
export async function getViagemTemPedidosAbertos(): Promise<boolean> {
  const { data } = await supabase.from('pedidos').select('id').eq('origem', 'viagem').in('status', ['novo_pedido', 'em_preparacao', 'aguardando_aceite']).limit(1);
  return (data?.length ?? 0) > 0;
}

/** Mesa IDs (presencial) que têm comanda aberta com pelo menos um pedido finalizado = conta pendente de encerramento */
export async function getMesasIdsComContaPendente(): Promise<Set<string>> {
  const { data: comandasData } = await supabase.from('comandas').select('id, mesa_id').eq('aberta', true);
  const comandas = (comandasData ?? []) as { id: string; mesa_id: string }[];
  if (!comandas.length) return new Set();
  const ids = comandas.map((c) => c.id);
  const { data: pedidosData } = await supabase.from('pedidos').select('comanda_id').in('comanda_id', ids).eq('status', 'finalizado');
  const pedidos = (pedidosData ?? []) as { comanda_id: string }[];
  const comandasComFinalizado = new Set(pedidos.map((p) => p.comanda_id));
  const mesaIds = new Set<string>();
  comandas.forEach((c) => { if (comandasComFinalizado.has(c.id)) mesaIds.add(c.mesa_id); });
  return mesaIds;
}

/** Busca mínima para contagem viagem na sidebar: só id, status e comandas.aberta. */
async function getPedidosViagemAbertosParaContagem(): Promise<{ id: string; status: string; comandas: { aberta?: boolean }[] | { aberta?: boolean } }[]> {
  const { data: mesas } = await supabase.from('mesas').select('id').eq('is_viagem', true).limit(1);
  const viagemMesaId = ((mesas ?? []) as { id: string }[])[0]?.id;
  if (!viagemMesaId) return [];
  const { data: comandas } = await supabase.from('comandas').select('id').eq('mesa_id', viagemMesaId).eq('aberta', true);
  const comandaIds = (comandas ?? []).map((c: { id: string }) => c.id);
  if (!comandaIds.length) return [];
  const { data } = await supabase
    .from('pedidos')
    .select('id, status, comandas(aberta)')
    .in('comanda_id', comandaIds)
    .neq('status', 'cancelado');
  return (data ?? []) as any[];
}

/** Busca mínima para contagem online na sidebar: só id, status, encerrado_em (hoje). */
async function getPedidosOnlineParaContagem(): Promise<{ id: string; status: string; encerrado_em: string | null }[]> {
  const { desde, ate } = hojeBrasiliaUTC();
  const { data } = await supabase
    .from('pedidos')
    .select('id, status, encerrado_em')
    .eq('origem', 'online')
    .neq('status', 'cancelado')
    .gte('created_at', desde)
    .lte('created_at', ate);
  return (data ?? []) as any[];
}

/** Item conta para cozinha se não estiver explicitamente false (igual tela de produtos). */
function pedidoTemItemCozinhaRow(p: { pedido_itens?: { produtos?: { vai_para_cozinha?: boolean | null } | null }[] }): boolean {
  const itens = p.pedido_itens ?? [];
  return itens.some((i: any) => i.produtos?.vai_para_cozinha !== false);
}

/** Busca mínima para contagem cozinha na sidebar. Consultas separadas evitam o limite padrão de 1000 linhas misturando milhares de finalizados com a fila ativa. */
async function getPedidosCozinhaParaContagem(): Promise<{ id: string; status: string; pedido_itens: { produtos: { vai_para_cozinha: boolean } | null }[] }[]> {
  const { desde, ate } = janelaFinalizadosCozinhaUTC();
  const sel = 'id, status, pedido_itens(produtos(vai_para_cozinha))';
  const [{ data: ativos, error: e1 }, { data: finEnc, error: e2 }, { data: finSem, error: e3 }] = await Promise.all([
    supabase.from('pedidos').select(sel).in('status', ['novo_pedido', 'em_preparacao']),
    supabase.from('pedidos').select(sel).eq('status', 'finalizado').not('encerrado_em', 'is', null).gte('encerrado_em', desde).lte('encerrado_em', ate),
    supabase.from('pedidos').select(sel).eq('status', 'finalizado').is('encerrado_em', null).gte('updated_at', desde).lte('updated_at', ate),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;
  const list = [...(ativos ?? []), ...(finEnc ?? []), ...(finSem ?? [])] as any[];
  const seen = new Set<string>();
  return list.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return pedidoTemItemCozinhaRow(p);
  });
}

/** Contagens para badges da sidebar admin: mesas (conta pendente), viagem (pedidos prontos p/ encerrar), online (aguardando aceite + em andamento + finalizados p/ encerrar), cozinha (novo + em preparação). Usa queries leves (só campos necessários). */
export async function getAdminSidebarCounts(): Promise<{ mesas: number; viagem: number; online: number; cozinha: number }> {
  const [mesasSet, viagemList, onlineList, cozinhaList] = await Promise.all([
    getMesasIdsComContaPendente(),
    getPedidosViagemAbertosParaContagem(),
    getPedidosOnlineParaContagem(),
    getPedidosCozinhaParaContagem(),
  ]);
  const comandaAberta = (p: any) => (Array.isArray(p.comandas) ? p.comandas[0]?.aberta : p.comandas?.aberta) !== false;
  const viagem = (viagemList as any[]).filter((p) => p.status === 'finalizado' && comandaAberta(p)).length;
  const online = (onlineList as any[]).filter(
    (p) => p.status === 'aguardando_pagamento' || p.status === 'aguardando_aceite' || p.status === 'novo_pedido' || p.status === 'em_preparacao' || (p.status === 'finalizado' && !p.encerrado_em)
  ).length;
  const cozinha = (cozinhaList as any[]).filter((p) => p.status === 'novo_pedido' || p.status === 'em_preparacao').length;
  return { mesas: mesasSet.size, viagem, online, cozinha };
}

export async function openComanda(mesaId: string, atendenteId: string, nomeCliente: string, telefone?: string) {
  const payload: Record<string, unknown> = { mesa_id: mesaId, atendente_id: atendenteId, nome_cliente: nomeCliente };
  if (telefone != null && String(telefone).trim()) payload.telefone = String(telefone).trim();
  const { data, error } = await (supabase as any).from('comandas').insert(payload).select().single();
  if (error) throw error;
  return data as Database['public']['Tables']['comandas']['Row'];
}

/** Lista atendentes (id, nome) para dropdown de atribuição de mesa. */
export async function getAtendentes(): Promise<{ id: string; nome: string }[]> {
  const { data, error } = await supabase.from('profiles').select('id, nome').eq('role', 'atendente').order('nome');
  if (error) throw error;
  return (data ?? []) as { id: string; nome: string }[];
}

/** Admin: atribui a comanda (mesa aberta) a outro atendente. */
export async function atribuirComandaParaAtendente(comandaId: string, novoAtendenteId: string): Promise<void> {
  await exigirAdminTransferencia();
  const { error } = await (supabase as any).from('comandas').update({ atendente_id: novoAtendenteId, updated_at: new Date().toISOString() }).eq('id', comandaId);
  if (error) throw error;
}

/** Lista de pagamentos já registrados na comanda (parciais e os que forem inseridos no encerramento). */
export async function getPagamentosComanda(comandaId: string): Promise<{ id: string; valor: number; forma_pagamento: string; nome_quem_pagou: string | null; tipo: string | null; pedido_ids: string[] | null; created_at: string }[]> {
  const { data } = await supabase.from('pagamentos').select('id, valor, forma_pagamento, nome_quem_pagou, tipo, pedido_ids, created_at').eq('comanda_id', comandaId).order('created_at', { ascending: true });
  const rows = (data ?? []) as any[];
  return rows.map((r) => ({
    id: r.id,
    valor: Number(r.valor),
    forma_pagamento: r.forma_pagamento ?? '',
    nome_quem_pagou: r.nome_quem_pagou ?? null,
    tipo: r.tipo ?? null,
    pedido_ids: Array.isArray(r.pedido_ids) ? r.pedido_ids : null,
    created_at: r.created_at ?? '',
  }));
}

/** Total a pagar da comanda (soma itens - descontos - pagamentos já registrados). */
export async function getTotalAPagarComanda(comandaId: string): Promise<number> {
  const { total } = await getTotalComanda(comandaId);
  const { data: peds } = await supabase.from('pedidos').select('desconto').eq('comanda_id', comandaId).neq('status', 'cancelado');
  const descontoTotal = (peds ?? []).reduce((s: number, p: any) => s + Number(p.desconto ?? 0), 0);
  const totalBruto = Math.max(0, total - descontoTotal);
  const { data: pagamentosData } = await supabase.from('pagamentos').select('valor').eq('comanda_id', comandaId);
  const jaPago = (pagamentosData ?? []).reduce((s: number, r: any) => s + Number(r.valor ?? 0), 0);
  return Math.max(0, totalBruto - jaPago);
}

export type FraçãoPagamento = { valor: number; forma_pagamento: string; nome_quem_pagou?: string };

/** Registra um pagamento parcial na comanda (antes do encerramento). tipo: 'parcial_pedidos' (valor dos pedidos selecionados) ou 'parcial_avulso'. */
export async function addPagamentoParcial(
  comandaId: string,
  opts: { valor: number; forma_pagamento: string; nome_quem_pagou: string; tipo: 'parcial_pedidos' | 'parcial_avulso'; pedido_ids?: string[] }
) {
  if (opts.valor <= 0) throw new Error('Valor deve ser maior que zero.');
  if (!opts.nome_quem_pagou?.trim()) throw new Error('Informe o nome de quem pagou.');
  await (supabase as any).from('pagamentos').insert({
    comanda_id: comandaId,
    valor: opts.valor,
    forma_pagamento: opts.forma_pagamento,
    nome_quem_pagou: opts.nome_quem_pagou.trim(),
    tipo: opts.tipo,
    pedido_ids: opts.pedido_ids ?? null,
  });
}

/** Remove um pagamento parcial da comanda (só parciais; exige confirmação na UI). */
export async function deletePagamentoParcial(pagamentoId: string): Promise<void> {
  const { data } = await supabase.from('pagamentos').select('id, tipo').eq('id', pagamentoId).single();
  if (!data) throw new Error('Pagamento não encontrado.');
  const tipo = (data as any).tipo;
  if (tipo !== 'parcial_pedidos' && tipo !== 'parcial_avulso') throw new Error('Só é possível excluir pagamentos parciais.');
  const { error } = await supabase.from('pagamentos').delete().eq('id', pagamentoId);
  if (error) throw error;
}

export async function closeComanda(comandaId: string, pagamentosOrForma: FraçãoPagamento[] | string) {
  const totalAPagar = await getTotalAPagarComanda(comandaId);
  const pagamentos: FraçãoPagamento[] = typeof pagamentosOrForma === 'string'
    ? (totalAPagar > 0 ? [{ valor: totalAPagar, forma_pagamento: pagamentosOrForma }] : [])
    : pagamentosOrForma;
  if (pagamentos.length === 0) {
    if (totalAPagar > 0.01) throw new Error('Informe ao menos uma forma de pagamento.');
    const now = new Date().toISOString();
    const resumo = typeof pagamentosOrForma === 'string' ? pagamentosOrForma : 'Sem consumo';
    await (supabase as any).from('comandas').update({ aberta: false, forma_pagamento: resumo, encerrada_em: now, updated_at: now }).eq('id', comandaId);
    await (supabase as any).from('pedidos').update({ encerrado_em: now, forma_pagamento: resumo, updated_at: now }).eq('comanda_id', comandaId).neq('status', 'cancelado');
    return;
  }
  const totalPago = pagamentos.reduce((s, p) => s + p.valor, 0);
  if (totalPago < totalAPagar - 0.01) throw new Error(`Valor pago (R$ ${totalPago.toFixed(2)}) é menor que o total restante da conta (R$ ${totalAPagar.toFixed(2)}).`);
  const now = new Date().toISOString();
  const resumo = pagamentos.length === 1 ? pagamentos[0].forma_pagamento : `Misto (${pagamentos.map((p) => p.forma_pagamento).join(', ')})`;
  for (const p of pagamentos) {
    if (p.valor > 0) {
      await (supabase as any).from('pagamentos').insert({
        comanda_id: comandaId,
        valor: p.valor,
        forma_pagamento: p.forma_pagamento,
        nome_quem_pagou: p.nome_quem_pagou?.trim() || null,
        tipo: null,
      });
    }
  }
  await (supabase as any).from('comandas').update({ aberta: false, forma_pagamento: resumo, encerrada_em: now, updated_at: now }).eq('id', comandaId);
  await (supabase as any).from('pedidos').update({ encerrado_em: now, forma_pagamento: resumo, updated_at: now }).eq('comanda_id', comandaId).neq('status', 'cancelado');
}

/** Total a pagar de um pedido (subtotal - desconto + taxa). */
export async function getTotalAPagarPedido(pedidoId: string): Promise<number> {
  const r = await getTotalPedidoById(pedidoId);
  return r.total;
}

function textoAcompanhaPedidoItem(i: {
  quantidade?: number;
  pedido_item_acompanha?: { nome?: string; quantidade?: number }[];
  produtos?: ProdutoWithCategorias | null;
}): string {
  const snap = (i.pedido_item_acompanha ?? []).filter((a) => Number(a.quantidade) > 0 && (a.nome ?? '').trim());
  if (snap.length) return snap.map((a) => linhaAcompanha(String(a.nome), Number(a.quantidade))).join(', ');
  const fromProd = acompanhamentosDoProduto(i.produtos);
  if (!fromProd.length) return '';
  const qtd = Number(i.quantidade) || 0;
  return fromProd.map(({ item, quantidade }) => linhaAcompanha(item.nome, qtdAcompanhaTotal(quantidade, qtd))).join(', ');
}

/** Itens e total de um pedido (para impressão de conta). Funciona para qualquer pedido (mesa, viagem, online). */
export async function getTotalPedidoById(pedidoId: string): Promise<{ itens: { codigo: string; descricao: string; quantidade: number; valor: number; acompanha?: string }[]; total: number }> {
  const { data: ped } = await supabase.from('pedidos').select('desconto, taxa_entrega').eq('id', pedidoId).single();
  if (!ped) return { itens: [], total: 0 };
  const { data: itensData } = await supabase.from('pedido_itens').select('*, produtos(codigo, descricao, nome, produto_itens_acompanha(quantidade, itens_acompanha(nome, ativo))), pedido_item_acompanha(nome, quantidade), pedido_item_adicional(nome, quantidade, valor_unitario)').eq('pedido_id', pedidoId);
  const itens = (itensData ?? []) as any[];
  const list: { codigo: string; descricao: string; quantidade: number; valor: number; acompanha?: string }[] = [];
  let subtotal = 0;
  for (const i of itens) {
    const prod = i.produtos;
    const descricao = (prod?.nome ?? prod?.descricao) ?? '';
    const codigo = prod?.codigo ?? '';
    const extras = (i.pedido_item_adicional ?? []) as { nome: string; quantidade: number; valor_unitario: number }[];
    const extrasValor = extras.reduce((s, e) => s + Number(e.quantidade) * Number(e.valor_unitario), 0);
    const valor = i.quantidade * Number(i.valor_unitario) + extrasValor;
    const extraNomes = extras.filter((e) => e.quantidade > 0).map((e) => `${e.quantidade}x ${e.nome}`).join(', ');
    const acompanha = textoAcompanhaPedidoItem(i);
    list.push({ codigo, descricao: extraNomes ? `${descricao} (${extraNomes})` : descricao, quantidade: i.quantidade, valor, ...(acompanha ? { acompanha } : {}) });
    subtotal += valor;
  }
  const desconto = Number((ped as any).desconto ?? 0);
  const taxa = Number((ped as any).taxa_entrega ?? 0);
  const total = Math.max(0, subtotal - desconto + taxa);
  return { itens: list, total };
}

export async function getComandaWithPedidos(comandaId: string) {
  const { data: comanda } = await supabase.from('comandas').select('*, profiles(nome)').eq('id', comandaId).maybeSingle();
  if (!comanda) return null;
  const { data: pedidos } = await supabase.from('pedidos').select('*, pedido_itens(*, produtos(*, produto_itens_acompanha(quantidade, itens_acompanha(*))), pedido_item_acompanha(*), pedido_item_adicional(*))').eq('comanda_id', comandaId).order('created_at', { ascending: false });
  return { comanda, pedidos: pedidos ?? [] };
}

export async function getCategorias() {
  const { data, error } = await supabase.from('categorias').select('*').order('ordem');
  if (error) throw error;
  return (data ?? []) as Database['public']['Tables']['categorias']['Row'][];
}

/** Limite (unidades) para aviso de estoque baixo no admin. */
export const ESTOQUE_BAIXO_LIMITE = 4;

export type ProdutoEstoqueBaixo = {
  id: string;
  codigo: string;
  nome: string;
  quantidade: number;
};

/** Produtos ativos com quantidade menor que o limite (padrão: 4). */
export async function getProdutosEstoqueBaixo(limite = ESTOQUE_BAIXO_LIMITE): Promise<ProdutoEstoqueBaixo[]> {
  const { data, error } = await supabase
    .from('produtos')
    .select('id, codigo, nome, descricao, quantidade')
    .eq('ativo', true)
    .lt('quantidade', limite)
    .order('quantidade', { ascending: true })
    .order('codigo', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as { id: string; codigo: string; nome: string | null; descricao: string; quantidade: number }[]).map(
    (p) => ({
      id: p.id,
      codigo: p.codigo,
      nome: p.nome?.trim() || p.descricao || p.codigo,
      quantidade: Number(p.quantidade) ?? 0,
    })
  );
}

const PRODUTOS_SELECT =
  '*, produto_categorias(categoria_id, categorias(id, nome)), produto_itens_acompanha(quantidade, itens_acompanha(*)), produto_itens_adicional(quantidade, itens_adicional(*))';

/** Se ativoOnly, só produtos em venda: ativos, não arquivados e com estoque. */
export async function getProdutos(ativoOnly = false): Promise<ProdutoWithCategorias[]> {
  let q = supabase
    .from('produtos')
    .select(PRODUTOS_SELECT)
    .order('codigo');
  if (ativoOnly) {
    q = q.eq('ativo', true).eq('visivel_loja_online', true).gt('quantidade', 0);
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as ProdutoWithCategorias[];
}

/** Catálogo da loja online: produtos marcados como visíveis (ativos/inativos, qualquer estoque) para exibir indisponível. */
export async function getProdutosLojaOnline(): Promise<ProdutoWithCategorias[]> {
  const { data, error } = await supabase
    .from('produtos')
    .select(PRODUTOS_SELECT)
    .eq('visivel_loja_online', true)
    .order('codigo');
  if (error) throw error;
  return (data ?? []) as ProdutoWithCategorias[];
}

export async function getItensAcompanha(): Promise<ItemAcompanha[]> {
  const { data, error } = await supabase.from('itens_acompanha').select('*').order('codigo');
  if (error) throw error;
  return (data ?? []) as ItemAcompanha[];
}

export async function saveItemAcompanha(payload: { id?: string; nome: string; ativo: boolean }) {
  const nome = payload.nome.trim();
  if (!nome) throw new Error('Informe o nome.');
  const now = new Date().toISOString();
  if (payload.id) {
    const { error } = await (supabase as any).from('itens_acompanha').update({
      nome,
      ativo: payload.ativo,
      updated_at: now,
    }).eq('id', payload.id);
    if (error) throw error;
    return;
  }
  const { error } = await (supabase as any).from('itens_acompanha').insert({ nome, ativo: payload.ativo });
  if (error) throw error;
}

export async function deleteItemAcompanha(id: string) {
  const { error } = await supabase.from('itens_acompanha').delete().eq('id', id);
  if (error) throw error;
}

export async function getItensAdicional(): Promise<ItemAdicional[]> {
  const { data, error } = await supabase.from('itens_adicional').select('*').order('codigo');
  if (error) throw error;
  return (data ?? []) as ItemAdicional[];
}

export async function saveItemAdicional(payload: { id?: string; nome: string; valor: number; ativo: boolean }) {
  const nome = payload.nome.trim();
  if (!nome) throw new Error('Informe o nome.');
  const valor = Math.max(0, Number(payload.valor) || 0);
  const now = new Date().toISOString();
  if (payload.id) {
    const { error } = await (supabase as any).from('itens_adicional').update({
      nome,
      valor,
      ativo: payload.ativo,
      updated_at: now,
    }).eq('id', payload.id);
    if (error) throw error;
    return;
  }
  const { error } = await (supabase as any).from('itens_adicional').insert({ nome, valor, ativo: payload.ativo });
  if (error) throw error;
}

export async function getEntregadores(): Promise<Entregador[]> {
  const { data, error } = await supabase.from('entregadores').select('*').order('nome');
  if (error) throw error;
  return (data ?? []) as Entregador[];
}

export async function saveEntregador(payload: { id?: string; nome: string }) {
  const nome = payload.nome.trim();
  if (!nome) throw new Error('Informe o nome.');
  const now = new Date().toISOString();
  if (payload.id) {
    const { error } = await (supabase as any).from('entregadores').update({ nome, updated_at: now }).eq('id', payload.id);
    if (error) throw error;
    return;
  }
  const { error } = await (supabase as any).from('entregadores').insert({ nome });
  if (error) throw error;
}

export async function deleteEntregador(id: string) {
  const { error } = await supabase.from('entregadores').delete().eq('id', id);
  if (error) throw error;
}

/** Vincula (ou remove) o entregador de um pedido já finalizado na cozinha. */
export async function setPedidoEntregador(pedidoId: string, entregadorId: string | null) {
  if (!entregadorId) {
    const { error } = await (supabase as any)
      .from('pedidos')
      .update({ entregador_id: null, entregador_nome: null, updated_at: new Date().toISOString() })
      .eq('id', pedidoId);
    if (error) throw error;
    return;
  }
  const { data, error: selErr } = await supabase
    .from('entregadores')
    .select('id, nome')
    .eq('id', entregadorId)
    .maybeSingle();
  if (selErr) throw selErr;
  const row = data as { id: string; nome: string } | null;
  if (!row) throw new Error('Entregador não encontrado.');
  const { error } = await (supabase as any)
    .from('pedidos')
    .update({
      entregador_id: row.id,
      entregador_nome: row.nome,
      updated_at: new Date().toISOString(),
    })
    .eq('id', pedidoId);
  if (error) throw error;
}

export async function deleteItemAdicional(id: string) {
  const { error } = await supabase.from('itens_adicional').delete().eq('id', id);
  if (error) throw error;
}

/** Salva produto (insert ou update) e sincroniza categorias em produto_categorias. */
export async function saveProduto(payload: {
  id?: string;
  codigo: string;
  nome: string | null;
  descricao: string;
  ingredientes: string | null;
  acompanhamentos?: string | null;
  valor: number;
  quantidade: number;
  quantidade_minima: number;
  ativo: boolean;
  visivel_loja_online: boolean;
  imagem_url: string | null;
  imagens?: string[];
  vai_para_cozinha: boolean;
  em_promocao: boolean;
  valor_promocional: number | null;
  valor_na_casa: number | null;
  em_promocao_na_casa: boolean;
  valor_promocional_na_casa: number | null;
  categoria_ids: string[];
  acompanha?: { item_id: string; quantidade: number }[];
  adicionais?: { item_id: string; quantidade: number }[];
}) {
  const { categoria_ids, acompanha, adicionais, ...prod } = payload;
  const imagens = prod.imagens ?? [];
  const imagem_url = imagens.length > 0 ? imagens[0] : (prod.imagem_url ?? null);
  const row = {
    ...prod,
    imagens: imagens.length ? imagens : null,
    imagem_url,
    updated_at: new Date().toISOString(),
  };
  let produtoId: string;
  if (payload.id) {
    await (supabase as any).from('produtos').update(row).eq('id', payload.id);
    produtoId = payload.id;
  } else {
    const { data: inserted, error } = await (supabase as any).from('produtos').insert(row).select('id').single();
    if (error) throw error;
    produtoId = (inserted as { id: string }).id;
  }
  await (supabase as any).from('produto_categorias').delete().eq('produto_id', produtoId);
  if (categoria_ids.length > 0) {
    await (supabase as any).from('produto_categorias').insert(categoria_ids.map((categoria_id) => ({ produto_id: produtoId, categoria_id })));
  }
  if (acompanha) {
    await (supabase as any).from('produto_itens_acompanha').delete().eq('produto_id', produtoId);
    if (acompanha.length > 0) {
      await (supabase as any).from('produto_itens_acompanha').insert(
        acompanha.map((a) => ({ produto_id: produtoId, item_id: a.item_id, quantidade: Math.max(1, Math.floor(a.quantidade) || 1) })),
      );
    }
  }
  if (adicionais) {
    await (supabase as any).from('produto_itens_adicional').delete().eq('produto_id', produtoId);
    if (adicionais.length > 0) {
      await (supabase as any).from('produto_itens_adicional').insert(
        adicionais.map((a) => ({ produto_id: produtoId, item_id: a.item_id, quantidade: Math.max(1, Math.floor(a.quantidade) || 1) })),
      );
    }
  }
}

/** Atualiza apenas o campo ativo do produto. */
export async function updateProdutoAtivo(produtoId: string, ativo: boolean): Promise<void> {
  const { error } = await (supabase as any)
    .from('produtos')
    .update({ ativo, updated_at: new Date().toISOString() })
    .eq('id', produtoId);
  if (error) throw error;
}

/** Arquiva (false) ou restaura (true) o produto na venda (loja, mesa e viagem). */
export async function updateProdutoVisivelLojaOnline(produtoId: string, visivel: boolean): Promise<void> {
  const { error } = await (supabase as any)
    .from('produtos')
    .update({ visivel_loja_online: visivel, updated_at: new Date().toISOString() })
    .eq('id', produtoId);
  if (error) throw error;
}

/** Atualiza quantidade do produto. Se quantidade for 0, marca como inativo. */
export async function updateProdutoQuantidade(produtoId: string, quantidade: number): Promise<void> {
  const qtd = Math.max(0, Math.floor(quantidade));
  const { error } = await (supabase as any)
    .from('produtos')
    .update({ quantidade: qtd, ativo: qtd > 0, updated_at: new Date().toISOString() })
    .eq('id', produtoId);
  if (error) throw error;
}

/**
 * Remove o produto e vínculos em produto_categorias (CASCADE).
 * Bloqueia se existir pedido_itens — evita apagar histórico de pedidos (FK CASCADE apagaria linhas de itens).
 */
export async function deleteProduto(produtoId: string): Promise<void> {
  const { count, error: countErr } = await supabase
    .from('pedido_itens')
    .select('id', { count: 'exact', head: true })
    .eq('produto_id', produtoId);
  if (countErr) throw countErr;
  if ((count ?? 0) > 0) {
    throw new Error(
      'Não é possível excluir este produto: ele já consta em pedidos. Inative-o ou ajuste o estoque em vez de excluir.'
    );
  }
  const { error } = await supabase.from('produtos').delete().eq('id', produtoId);
  if (error) throw error;
}

async function fetchProdutosParaPreco(ids: string[]): Promise<Map<string, ProdutoWithCategorias>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map();
  const { data, error } = await supabase.from('produtos').select(PRODUTOS_SELECT).in('id', uniq);
  if (error) throw error;
  const map = new Map<string, ProdutoWithCategorias>();
  for (const p of (data ?? []) as ProdutoWithCategorias[]) {
    map.set(p.id, p);
  }
  return map;
}

function assertPrecosItens(
  produtosPorId: Map<string, ProdutoWithCategorias>,
  itens: { produto_id: string; valor_unitario: number }[],
  origem: OrigemPreco
) {
  for (const item of itens) {
    const prod = produtosPorId.get(item.produto_id);
    if (!prod) throw new Error('Produto não encontrado.');
    const esperado = precoVenda(prod, origem);
    if (Math.abs(Number(item.valor_unitario) - esperado) > 0.001) {
      const nome = prod.nome || prod.descricao || 'Produto';
      throw new Error(`Preço inválido para ${nome}. Atualize a página e tente novamente.`);
    }
  }
}

export async function nextPedidoNumero(): Promise<number> {
  const { data, error } = await supabase.rpc('next_pedido_numero');
  if (error) throw error;
  return data as number;
}

/** Verifica se a comanda existe e está aberta; lança se estiver fechada ou não existir. */
export async function getComandaAbertaOuErro(comandaId: string) {
  const { data, error } = await supabase.from('comandas').select('id, aberta').eq('id', comandaId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Comanda não encontrada.');
  const row = data as { id: string; aberta: boolean };
  if (row.aberta !== true) throw new Error('Esta mesa já foi encerrada. Não é possível incluir novos pedidos.');
  return row;
}

/** Agrupa itens por produto_id somando quantidade. */
function agruparItensPorProduto(itens: { produto_id: string; quantidade: number }[]): Record<string, number> {
  const byId: Record<string, number> = {};
  for (const i of itens) {
    byId[i.produto_id] = (byId[i.produto_id] ?? 0) + i.quantidade;
  }
  return byId;
}

/**
 * Decrementa estoque dos produtos ao lançar pedido (RPC SECURITY DEFINER — funciona no checkout anônimo).
 * Se quantidade ficar negativa, lança erro.
 * Se quantidade chegar a 0, marca produto como inativo (ativo = false).
 */
export async function decrementarEstoque(itens: { produto_id: string; quantidade: number }[]) {
  if (itens.length === 0) return;
  const porProduto = agruparItensPorProduto(itens);
  const p_itens = Object.entries(porProduto).map(([produto_id, quantidade]) => ({
    produto_id,
    quantidade,
  }));
  const { error } = await (supabase as any).rpc('decrementar_estoque_itens', { p_itens });
  if (error) throw new Error(error.message ?? 'Erro ao atualizar estoque.');
}

/**
 * Restaura estoque ao cancelar pedido: soma as quantidades dos itens de volta ao produto e reativa (ativo = true).
 */
export async function restaurarEstoque(pedidoId: string) {
  const { error } = await (supabase as any).rpc('restaurar_estoque_pedido', { p_pedido_id: pedidoId });
  if (error) throw error;
}

export async function createPedidoPresencial(
  comandaId: string,
  itens: { produto_id: string; quantidade: number; valor_unitario: number; observacao?: string }[],
  opts?: { lancadoPeloAdmin?: boolean }
) {
  await getComandaAbertaOuErro(comandaId);
  const produtosPorId = await fetchProdutosParaPreco(itens.map((i) => i.produto_id));
  assertPrecosItens(produtosPorId, itens, 'presencial');
  await decrementarEstoque(itens);
  const numero = await nextPedidoNumero();
  const { data: pedido, error: e1 } = await (supabase as any).from('pedidos').insert({
    numero,
    comanda_id: comandaId,
    origem: 'presencial',
    status: 'novo_pedido',
    lancado_pelo_admin: opts?.lancadoPeloAdmin ?? false,
  }).select().single();
  if (e1) throw e1;
  const ped = pedido as { id: string };
  const { data: insertedItens, error: eItens } = await (supabase as any)
    .from('pedido_itens')
    .insert(itens.map((i) => ({ pedido_id: ped.id, produto_id: i.produto_id, quantidade: i.quantidade, valor_unitario: i.valor_unitario, observacao: i.observacao ?? null })))
    .select('id, produto_id, quantidade');
  if (eItens) throw eItens;
  await persistirComplementosPedidoItens(
    (insertedItens ?? []) as { id: string; produto_id: string; quantidade: number }[],
    itens,
    produtosPorId,
  );
  return pedido;
}

export async function createPedidoViagem(
  nomeCliente: string,
  atendenteId: string,
  itens: { produto_id: string; quantidade: number; valor_unitario: number; observacao?: string }[],
  opts?: { lancadoPeloAdmin?: boolean; telefone?: string }
) {
  const produtosPorId = await fetchProdutosParaPreco(itens.map((i) => i.produto_id));
  assertPrecosItens(produtosPorId, itens, 'viagem');
  await decrementarEstoque(itens);
  const numero = await nextPedidoNumero();
  const { data: mesaViagem } = await supabase.from('mesas').select('id').eq('is_viagem', true).single();
  if (!mesaViagem) throw new Error('Mesa VIAGEM não encontrada');
  const mesa = mesaViagem as { id: string };
  const comandaPayload: Record<string, unknown> = { mesa_id: mesa.id, atendente_id: atendenteId, nome_cliente: nomeCliente, aberta: true };
  if (opts?.telefone != null && String(opts.telefone).trim()) comandaPayload.telefone = String(opts.telefone).trim();
  const { data: comanda, error: ec } = await (supabase as any).from('comandas').insert(comandaPayload).select().single();
  if (ec) throw ec;
  const com = comanda as { id: string };
  const ids = [...new Set(itens.map((i) => i.produto_id))];
  const { data: produtos } = await supabase.from('produtos').select('id, vai_para_cozinha').in('id', ids);
  const byId: Record<string, { vai_para_cozinha: boolean }> = {};
  (produtos ?? []).forEach((p: any) => { byId[p.id] = p; });
  const temItemParaCozinha = itens.some((i) => Boolean(byId[i.produto_id]?.vai_para_cozinha));
  const status = temItemParaCozinha ? 'novo_pedido' : 'finalizado';
  const payload: Record<string, unknown> = { numero, comanda_id: com.id, origem: 'viagem', status, cliente_nome: nomeCliente, lancado_pelo_admin: opts?.lancadoPeloAdmin ?? false };
  const { data: pedido, error: e1 } = await (supabase as any).from('pedidos').insert(payload).select().single();
  if (e1) throw e1;
  const ped = pedido as { id: string };
  const { data: insertedItens, error: eItens } = await (supabase as any)
    .from('pedido_itens')
    .insert(itens.map((i) => ({ pedido_id: ped.id, produto_id: i.produto_id, quantidade: i.quantidade, valor_unitario: i.valor_unitario, observacao: i.observacao ?? null })))
    .select('id, produto_id, quantidade');
  if (eItens) throw eItens;
  await persistirComplementosPedidoItens(
    (insertedItens ?? []) as { id: string; produto_id: string; quantidade: number }[],
    itens,
    produtosPorId,
  );
  return { pedido, comanda };
}

export async function updatePedidoStatus(
  pedidoId: string,
  status: 'novo_pedido' | 'em_preparacao' | 'finalizado' | 'cancelado',
  opts?: { motivo_cancelamento?: string; cancelado_por?: string; adminOverride?: boolean }
) {
  if (status === 'cancelado') {
    const { data: atual } = await supabase.from('pedidos').select('status').eq('id', pedidoId).single();
    const statusAtual = (atual as { status: string } | null)?.status;
    if (statusAtual !== 'cancelado') {
      if (!opts?.adminOverride && statusAtual && !STATUS_EDITAVEL.includes(statusAtual)) {
        throw new Error(`Pedido não pode ser cancelado. Status atual: ${statusAtual}. Apenas admin pode cancelar após início do preparo.`);
      }
      await restaurarEstoque(pedidoId);
    }
  }
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = { status, updated_at: now };
  if (status === 'cancelado' && opts) {
    if (opts.motivo_cancelamento) payload.motivo_cancelamento = opts.motivo_cancelamento;
    if (opts.cancelado_por) payload.cancelado_por = opts.cancelado_por;
    payload.cancelado_em = now;
  }
  await (supabase as any).from('pedidos').update(payload).eq('id', pedidoId);
}

export async function getPedidosByComanda(comandaId: string) {
  const { data } = await supabase.from('pedidos').select('*, pedido_itens(*, produtos(*, produto_itens_acompanha(quantidade, itens_acompanha(*))), pedido_item_acompanha(*), pedido_item_adicional(*)), comandas(profiles(nome))').eq('comanda_id', comandaId).order('created_at', { ascending: false });
  return (data ?? []) as any[];
}

/** Busca o status atual de um pedido (para verificação em tempo real). */
export async function getPedidoStatus(pedidoId: string): Promise<{ status: string } | null> {
  const { data } = await supabase.from('pedidos').select('status').eq('id', pedidoId).single();
  return data as { status: string } | null;
}

const STATUS_EDITAVEL = ['novo_pedido', 'aguardando_aceite', 'aguardando_pagamento'];

/**
 * Atualiza os itens de um pedido. Só permite se o status for novo_pedido ou aguardando_aceite.
 * Ajusta estoque: restaura o que foi removido, decrementa o que foi adicionado.
 */
export async function updatePedidoItens(
  pedidoId: string,
  itens: { produto_id: string; quantidade: number; valor_unitario: number; observacao?: string }[],
  opts?: { adminOverride?: boolean }
) {
  const { data: ped, error: ePed } = await supabase.from('pedidos').select('status, origem').eq('id', pedidoId).single();
  if (ePed || !ped) throw new Error('Pedido não encontrado.');
  const pedRow = ped as { status: string; origem: OrigemPreco };
  const status = pedRow.status;
  if (!opts?.adminOverride && !STATUS_EDITAVEL.includes(status)) throw new Error(`Pedido não pode ser editado. Status atual: ${status}.`);

  if (itens.length > 0) {
    const produtosPorId = await fetchProdutosParaPreco(itens.map((i) => i.produto_id));
    assertPrecosItens(produtosPorId, itens, pedRow.origem);
  }

  const { data: atuais, error: eItens } = await supabase.from('pedido_itens').select('produto_id, quantidade').eq('pedido_id', pedidoId);
  if (eItens) throw eItens;
  const antigoPorProduto = agruparItensPorProduto((atuais ?? []) as { produto_id: string; quantidade: number }[]);
  const novoPorProduto = agruparItensPorProduto(itens);

  const todosProdutos = [...new Set([...Object.keys(antigoPorProduto), ...Object.keys(novoPorProduto)])];
  const now = new Date().toISOString();
  for (const produtoId of todosProdutos) {
    const antigo = antigoPorProduto[produtoId] ?? 0;
    const novo = novoPorProduto[produtoId] ?? 0;
    const delta = novo - antigo;
    if (delta > 0) {
      const { data: row } = await supabase.from('produtos').select('id, nome, quantidade').eq('id', produtoId).single();
      const atual = (row as { quantidade: number } | null) ? Number((row as any).quantidade) : 0;
      if (atual < delta) {
        const nome = (row as { nome?: string } | null)?.nome ?? 'Produto';
        throw new Error(`${nome} sem estoque suficiente. Disponível: ${atual}.`);
      }
      const novaQtd = Math.max(0, atual - delta);
      await (supabase as any).from('produtos').update({ quantidade: novaQtd, ativo: novaQtd > 0, updated_at: now }).eq('id', produtoId);
    } else if (delta < 0) {
      const { data: row } = await supabase.from('produtos').select('quantidade').eq('id', produtoId).single();
      const atual = (row as { quantidade: number } | null) ? Number((row as any).quantidade) : 0;
      await (supabase as any).from('produtos').update({ quantidade: atual + Math.abs(delta), ativo: true, updated_at: now }).eq('id', produtoId);
    }
  }

  await (supabase as any).from('pedido_itens').delete().eq('pedido_id', pedidoId);
  if (itens.length > 0) {
    await (supabase as any).from('pedido_itens').insert(itens.map((i) => ({ pedido_id: pedidoId, produto_id: i.produto_id, quantidade: i.quantidade, valor_unitario: i.valor_unitario, observacao: i.observacao ?? null })));
  }
}

const SELECT_PEDIDOS_COZINHA_KANBAN =
  'id, numero, status, origem, tipo_entrega, cliente_nome, observacoes, encerrado_em, updated_at, aceito_em, created_at, comanda_id, lancado_pelo_admin, pedido_itens(id, quantidade, observacao, cozinha_preparado, produtos(id, nome, descricao, vai_para_cozinha, produto_itens_acompanha(quantidade, itens_acompanha(nome, ativo))), pedido_item_acompanha(nome, quantidade), pedido_item_adicional(nome, quantidade)), comandas(nome_cliente, mesa_id, mesas(numero, nome), profiles(nome))';

/** Cozinha: marca item como preparado (só com pedido em em_preparacao). */
export async function setPedidoItemCozinhaPreparado(pedidoItemId: string, preparado: boolean) {
  const { data: row, error: selErr } = await supabase
    .from('pedido_itens')
    .select('id, pedido_id')
    .eq('id', pedidoItemId)
    .maybeSingle();
  if (selErr) throw selErr;
  const item = row as { id: string; pedido_id: string } | null;
  if (!item) throw new Error('Item não encontrado.');
  const { data: ped, error: pedErr } = await supabase.from('pedidos').select('status').eq('id', item.pedido_id).maybeSingle();
  if (pedErr) throw pedErr;
  const status = (ped as { status: string } | null)?.status;
  if (status !== 'em_preparacao') throw new Error('Só é possível marcar itens com o pedido em preparação.');
  const { error } = await (supabase as any).from('pedido_itens').update({ cozinha_preparado: preparado }).eq('id', pedidoItemId);
  if (error) throw error;
}

/**
 * Kanban cozinha: fila ativa (novo + em preparação) sem filtro de data — não compete com o limite de linhas do PostgREST.
 * Finalizados: dia operacional 04:00→04:00 em Brasília (encerrado_em, ou updated_at se encerrado_em for nulo).
 */
export async function getPedidosCozinha() {
  const { desde, ate } = janelaFinalizadosCozinhaUTC();
  const [{ data: ativos, error: e1 }, { data: finEnc, error: e2 }, { data: finSem, error: e3 }] = await Promise.all([
    supabase
      .from('pedidos')
      .select(SELECT_PEDIDOS_COZINHA_KANBAN)
      .in('status', ['novo_pedido', 'em_preparacao'])
      .order('created_at', { ascending: true }),
    supabase
      .from('pedidos')
      .select(SELECT_PEDIDOS_COZINHA_KANBAN)
      .eq('status', 'finalizado')
      .not('encerrado_em', 'is', null)
      .gte('encerrado_em', desde)
      .lte('encerrado_em', ate)
      .order('encerrado_em', { ascending: false }),
    supabase
      .from('pedidos')
      .select(SELECT_PEDIDOS_COZINHA_KANBAN)
      .eq('status', 'finalizado')
      .is('encerrado_em', null)
      .gte('updated_at', desde)
      .lte('updated_at', ate)
      .order('updated_at', { ascending: false }),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;
  const merged = [...(ativos ?? []), ...(finEnc ?? []), ...(finSem ?? [])] as any[];
  const seen = new Set<string>();
  return merged.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return pedidoTemItemCozinhaRow(p);
  });
}

/** Pedidos que estão na mesa Viagem (comanda da mesa viagem aberta). Não usa origem do pedido, para que pedidos movidos para outra mesa deixem de aparecer aqui. */
export async function getPedidosViagemAbertos() {
  const { data: mesas } = await supabase.from('mesas').select('id').eq('is_viagem', true).limit(1);
  const viagemMesaId = ((mesas ?? []) as { id: string }[])[0]?.id;
  if (!viagemMesaId) return [];
  const { data: comandas } = await supabase.from('comandas').select('id').eq('mesa_id', viagemMesaId).eq('aberta', true);
  const comandaIds = (comandas ?? []).map((c: { id: string }) => c.id);
  if (!comandaIds.length) return [];
  const { data } = await supabase
    .from('pedidos')
    .select('*, pedido_itens(*, produtos(*, produto_itens_acompanha(quantidade, itens_acompanha(*))), pedido_item_acompanha(*), pedido_item_adicional(*)), comandas(nome_cliente, telefone, aberta, atendente_id, profiles(nome))')
    .in('comanda_id', comandaIds)
    .neq('status', 'cancelado')
    .order('created_at', { ascending: false });
  return (data ?? []) as any[];
}

/** Atualiza nome do cliente no pedido e na comanda, e telefone na comanda (mesa viagem). */
export async function updatePedidoViagemCliente(pedidoId: string, payload: { nome_cliente: string; telefone: string | null }) {
  const nome = payload.nome_cliente.trim();
  if (!nome) throw new Error('Informe o nome do cliente.');
  const tel = payload.telefone?.trim() ? payload.telefone.trim() : null;
  const { data: pedRow, error: ePed } = await supabase.from('pedidos').select('id, comanda_id, status').eq('id', pedidoId).maybeSingle();
  if (ePed) throw ePed;
  const ped = pedRow as { id: string; comanda_id: string | null; status: string } | null;
  if (!ped?.comanda_id) throw new Error('Pedido sem comanda.');
  if (ped.status === 'cancelado') throw new Error('Não é possível alterar um pedido cancelado.');
  const { data: comRow, error: eCom } = await supabase
    .from('comandas')
    .select('id, mesa_id, mesas(is_viagem)')
    .eq('id', ped.comanda_id)
    .maybeSingle();
  if (eCom) throw eCom;
  const com = comRow as { id: string; mesa_id: string; mesas: { is_viagem: boolean } | null } | null;
  if (!com?.mesas?.is_viagem) throw new Error('Este pedido não está na mesa viagem.');
  const now = new Date().toISOString();
  const { error: eUpPed } = await (supabase as any).from('pedidos').update({ cliente_nome: nome, updated_at: now }).eq('comanda_id', ped.comanda_id);
  if (eUpPed) throw eUpPed;
  const { error: eUpCom } = await (supabase as any)
    .from('comandas')
    .update({ nome_cliente: nome, telefone: tel, updated_at: now })
    .eq('id', ped.comanda_id);
  if (eUpCom) throw eUpCom;
}

/** Salão: atualiza nome e telefone da comanda e replica o nome em todos os pedidos. Mesa viagem: use Admin > Mesa viagem. */
export async function updateComandaClienteMesaSalao(comandaId: string, payload: { nome_cliente: string; telefone: string | null }) {
  const nome = payload.nome_cliente.trim();
  if (!nome) throw new Error('Informe o nome do cliente.');
  const tel = payload.telefone?.trim() ? payload.telefone.trim() : null;
  const { data: comRow, error: eCom } = await supabase
    .from('comandas')
    .select('id, aberta, mesa_id, mesas(is_viagem)')
    .eq('id', comandaId)
    .maybeSingle();
  if (eCom) throw eCom;
  const com = comRow as { id: string; aberta: boolean; mesa_id: string; mesas: { is_viagem: boolean } | null } | null;
  if (!com) throw new Error('Comanda não encontrada.');
  if (com.mesas?.is_viagem) throw new Error('Para mesa viagem, edite o cliente em Admin > Mesa viagem.');
  if (!com.aberta) throw new Error('A comanda está fechada; não é possível alterar o cliente.');
  const now = new Date().toISOString();
  const { error: eUpCom } = await (supabase as any)
    .from('comandas')
    .update({ nome_cliente: nome, telefone: tel, updated_at: now })
    .eq('id', comandaId);
  if (eUpCom) throw eUpCom;
  const { error: eUpPed } = await (supabase as any).from('pedidos').update({ cliente_nome: nome, updated_at: now }).eq('comanda_id', comandaId);
  if (eUpPed) throw eUpPed;
}

/** Pedidos da mesa Viagem já encerrados hoje (para o accordion de finalizados). */
export async function getPedidosViagemEncerradosHoje() {
  const { data: mesas } = await supabase.from('mesas').select('id').eq('is_viagem', true).limit(1);
  const viagemMesaId = ((mesas ?? []) as { id: string }[])[0]?.id;
  if (!viagemMesaId) return [];
  const { data: comandas } = await supabase.from('comandas').select('id').eq('mesa_id', viagemMesaId).eq('aberta', false);
  const comandaIds = (comandas ?? []).map((c: { id: string }) => c.id);
  if (!comandaIds.length) return [];
  const { desde, ate } = hojeBrasiliaUTC();
  const { data } = await supabase
    .from('pedidos')
    .select('*, pedido_itens(*, produtos(*, produto_itens_acompanha(quantidade, itens_acompanha(*))), pedido_item_acompanha(*), pedido_item_adicional(*)), comandas(nome_cliente, telefone, aberta, atendente_id, profiles(nome))')
    .in('comanda_id', comandaIds)
    .eq('status', 'finalizado')
    .not('encerrado_em', 'is', null)
    .gte('encerrado_em', desde)
    .lte('encerrado_em', ate)
    .order('encerrado_em', { ascending: false });
  return (data ?? []) as any[];
}

/** Pedidos presencial (mesas) criados na data atual (fuso Brasília). */
export async function getPedidosPresencialHoje() {
  const { desde, ate } = hojeBrasiliaUTC();
  const { data } = await supabase
    .from('pedidos')
    .select('*, pedido_itens(*, produtos(*)), comandas(nome_cliente, mesa_id, atendente_id, mesas(numero, nome), profiles(nome))')
    .eq('origem', 'presencial')
    .neq('status', 'cancelado')
    .gte('created_at', desde)
    .lte('created_at', ate)
    .order('created_at', { ascending: false });
  return (data ?? []) as any[];
}

/** Pedidos viagem criados na data atual (fuso Brasília). */
export async function getPedidosViagemHoje() {
  const { desde, ate } = hojeBrasiliaUTC();
  const { data } = await supabase
    .from('pedidos')
    .select('*, pedido_itens(*, produtos(*)), comandas(nome_cliente, aberta, atendente_id, profiles(nome))')
    .eq('origem', 'viagem')
    .neq('status', 'cancelado')
    .gte('created_at', desde)
    .lte('created_at', ate)
    .order('created_at', { ascending: false });
  return (data ?? []) as any[];
}

/** Retorna início e fim do dia de hoje em Brasília (America/Sao_Paulo) em ISO UTC. */
function hojeBrasiliaUTC(): { desde: string; ate: string } {
  const brDateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const [y, m, d] = brDateStr.split('-').map(Number);
  const desde = new Date(Date.UTC(y, m - 1, d, 3, 0, 0, 0)).toISOString();
  const ate = new Date(Date.UTC(y, m - 1, d + 1, 2, 59, 59, 999)).toISOString();
  return { desde, ate };
}

/**
 * Dia operacional da cozinha para a coluna Finalizados: 04:00 → 04:00 em Brasília.
 * Antes das 04:00 ainda vale o dia anterior (ex.: sábado 22h e domingo 02h somem domingo às 04:00).
 */
function janelaFinalizadosCozinhaUTC(): { desde: string; ate: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const n = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  const y = n('year');
  const m = n('month');
  const d = n('day');
  const hora = n('hour');
  const inicioDia = hora < 4 ? d - 1 : d;
  const desde = new Date(Date.UTC(y, m - 1, inicioDia, 7, 0, 0, 0)).toISOString();
  const ate = new Date(Date.UTC(y, m - 1, inicioDia + 1, 6, 59, 59, 999)).toISOString();
  return { desde, ate };
}

/**
 * Janela das últimas 12h (ISO UTC) para o kanban de pedidos online.
 * O limite superior usa margem de +15 min: se o relógio do cliente estiver atrás do do servidor
 * (ou do Postgres), `created_at` pode ficar “no futuro” em relação ao `Date.now()` do browser
 * e o pedido some de `.lte(created_at, ate)` — a badge (dia em Brasília) ainda conta o pedido.
 */
function ultimas12HorasUTC(): { desde: string; ate: string } {
  const agora = Date.now();
  const ate = new Date(agora + 15 * 60 * 1000).toISOString();
  const desde = new Date(agora - 12 * 60 * 60 * 1000).toISOString();
  return { desde, ate };
}

export async function getPedidosPresencialEncerradosHoje() {
  const { desde, ate } = hojeBrasiliaUTC();
  const { data } = await supabase
    .from('pedidos')
    .select('*, pedido_itens(*, produtos(*)), comandas(nome_cliente, mesa_id, mesas(numero, nome))')
    .eq('origem', 'presencial')
    .eq('status', 'finalizado')
    .not('encerrado_em', 'is', null)
    .gte('encerrado_em', desde)
    .lte('encerrado_em', ate)
    .order('encerrado_em', { ascending: false });
  return (data ?? []) as any[];
}

const PEDIDOS_ONLINE_SELECT = '*, pedido_itens(*, produtos(*, produto_itens_acompanha(quantidade, itens_acompanha(*))), pedido_item_acompanha(*), pedido_item_adicional(*))';

export async function getPedidosOnlinePendentes() {
  const { desde, ate } = ultimas12HorasUTC();
  const { data } = await supabase
    .from('pedidos')
    .select(PEDIDOS_ONLINE_SELECT)
    .eq('origem', 'online')
    .eq('status', 'aguardando_aceite')
    .gte('created_at', desde)
    .lte('created_at', ate)
    .order('created_at', { ascending: true });
  return (data ?? []) as any[];
}

export async function getPedidosOnlineAguardandoPagamento() {
  const { desde, ate } = ultimas12HorasUTC();
  const { data } = await supabase
    .from('pedidos')
    .select(PEDIDOS_ONLINE_SELECT)
    .eq('origem', 'online')
    .eq('status', 'aguardando_pagamento')
    .gte('created_at', desde)
    .lte('created_at', ate)
    .order('created_at', { ascending: true });
  return (data ?? []) as any[];
}

export async function getPedidosOnlineTodos() {
  const { desde, ate } = ultimas12HorasUTC();
  const { data } = await supabase
    .from('pedidos')
    .select(PEDIDOS_ONLINE_SELECT)
    .eq('origem', 'online')
    .neq('status', 'cancelado')
    .gte('created_at', desde)
    .lte('created_at', ate)
    .order('created_at', { ascending: false });
  return (data ?? []) as any[];
}

export async function getPedidosOnlineEncerradosHoje() {
  const { desde, ate } = hojeBrasiliaUTC();
  const { data } = await supabase.from('pedidos').select(PEDIDOS_ONLINE_SELECT).eq('origem', 'online').eq('status', 'finalizado').not('encerrado_em', 'is', null).gte('encerrado_em', desde).lte('encerrado_em', ate).order('encerrado_em', { ascending: false });
  return (data ?? []) as any[];
}

/** Encerrados nas últimas 12 horas (para o kanban de Pedidos Online). */
async function getPedidosOnlineEncerradosUltimas12h() {
  const { desde, ate } = ultimas12HorasUTC();
  const { data } = await supabase
    .from('pedidos')
    .select(PEDIDOS_ONLINE_SELECT)
    .eq('origem', 'online')
    .eq('status', 'finalizado')
    .not('encerrado_em', 'is', null)
    .gte('encerrado_em', desde)
    .lte('encerrado_em', ate)
    .order('encerrado_em', { ascending: false });
  return (data ?? []) as any[];
}

/** Retorno usado por useQuery (Pedidos Online + useNovoPedidoOnline). Kanban mostra últimas 12 horas. Realtime invalida a query. */
export async function fetchPedidosOnlineData(): Promise<{
  pendentes: any[];
  aguardandoPagamento: any[];
  todos: any[];
  encerradosHoje: any[];
}> {
  const [pend, aguardandoPag, all, encerrados] = await Promise.all([
    getPedidosOnlinePendentes(),
    getPedidosOnlineAguardandoPagamento(),
    getPedidosOnlineTodos(),
    getPedidosOnlineEncerradosUltimas12h(),
  ]);
  const todos = (all as any[]).filter(
    (p) => p.status !== 'aguardando_aceite' && p.status !== 'aguardando_pagamento' && !p.encerrado_em,
  );
  return { pendentes: pend, aguardandoPagamento: aguardandoPag, todos, encerradosHoje: encerrados };
}

export async function acceptPedidoOnline(pedidoId: string) {
  const now = new Date().toISOString();
  const status = await statusPedidoOnlineAposAceite(pedidoId);
  await (supabase as any).from('pedidos').update({ status, aceito_em: now, updated_at: now }).eq('id', pedidoId);
}

/** Admin: cliente pagou por fora (ex.: PIX no WhatsApp). Marca pago e aceita, como o webhook da InfinitePay. */
export async function confirmarPagamentoManualEAceitarPedidoOnline(pedidoId: string) {
  const { data: row, error: selErr } = await supabase.from('pedidos').select('id, origem, status').eq('id', pedidoId).maybeSingle();
  if (selErr) throw selErr;
  const ped = row as { id: string; origem: string; status: string } | null;
  if (!ped || ped.origem !== 'online') throw new Error('Pedido não encontrado ou não é online.');
  if (ped.status === 'cancelado') throw new Error('Não é possível alterar pedido cancelado.');
  if (ped.status !== 'aguardando_pagamento') {
    throw new Error('Só é possível confirmar pagamento de pedido aguardando pagamento.');
  }
  const now = new Date().toISOString();
  const status = await statusPedidoOnlineAposAceite(pedidoId);
  const { error } = await (supabase as any).from('pedidos').update({
    status,
    pedido_pago: true,
    aceito_em: now,
    forma_pagamento: 'PIX',
    updated_at: now,
  }).eq('id', pedidoId);
  if (error) throw error;
}

export async function setImprimidoEntregaPedido(pedidoId: string) {
  await (supabase as any).from('pedidos').update({ imprimido_entrega_em: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', pedidoId);
}

/** Pedido online: marca se já foi pago (impressão sem QR, com selo PEDIDO PAGO). */
export async function setPedidoOnlinePedidoPago(pedidoId: string, pedidoPago: boolean) {
  const { data: row, error: selErr } = await supabase.from('pedidos').select('id, origem, status').eq('id', pedidoId).maybeSingle();
  if (selErr) throw selErr;
  const ped = row as { id: string; origem: string; status: string } | null;
  if (!ped || ped.origem !== 'online') throw new Error('Pedido não encontrado ou não é online.');
  if (ped.status === 'cancelado') throw new Error('Não é possível alterar pedido cancelado.');
  const now = new Date().toISOString();
  const { error } = await (supabase as any).from('pedidos').update({ pedido_pago: pedidoPago, updated_at: now }).eq('id', pedidoId);
  if (error) throw error;
}

export async function encerrarPedidoOnline(pedidoId: string, pagamentos: FraçãoPagamento[]) {
  const totalAPagar = await getTotalAPagarPedido(pedidoId);
  const contaZerada = totalAPagar < 0.01;
  if (!contaZerada && (!pagamentos?.length)) throw new Error('Informe ao menos uma forma de pagamento.');
  const totalPago = (pagamentos ?? []).reduce((s, p) => s + p.valor, 0);
  if (!contaZerada && totalPago < totalAPagar - 0.01) throw new Error(`Valor pago (R$ ${totalPago.toFixed(2)}) é menor que o total do pedido (R$ ${totalAPagar.toFixed(2)}).`);
  const now = new Date().toISOString();
  const resumo = contaZerada || !pagamentos?.length ? 'Cortesia' : pagamentos.length === 1 ? pagamentos[0].forma_pagamento : `Misto (${pagamentos.map((p) => p.forma_pagamento).join(', ')})`;
  for (const p of pagamentos ?? []) {
    await (supabase as any).from('pagamentos').insert({ pedido_id: pedidoId, valor: p.valor, forma_pagamento: p.forma_pagamento });
  }
  await (supabase as any).from('pedidos').update({ encerrado_em: now, forma_pagamento: resumo, updated_at: now }).eq('id', pedidoId);
}

/** Atualiza dados do cliente e entrega de um pedido online (não altera número nem itens). Recalcula taxa_entrega conforme tipo_entrega. */
export async function updatePedidoOnlineCliente(
  pedidoId: string,
  payload: {
    cliente_nome: string;
    cliente_whatsapp: string;
    cliente_endereco: string;
    ponto_referencia: string | null;
    /** Ignorado se o pedido já estiver encerrado (mantém resumo do encerramento). */
    forma_pagamento?: string;
    tipo_entrega: 'entrega' | 'retirada';
    troco_para: number | null;
  },
) {
  const nome = payload.cliente_nome.trim();
  if (!nome) throw new Error('Informe o nome do cliente.');
  const whats = payload.cliente_whatsapp.trim();
  if (!whats) throw new Error('Informe o telefone/WhatsApp.');
  const { data: rowPre, error: selErrPre } = await supabase.from('pedidos').select('id, origem, status, encerrado_em').eq('id', pedidoId).maybeSingle();
  if (selErrPre) throw selErrPre;
  const pedPre = rowPre as { id: string; origem: string; status: string; encerrado_em: string | null } | null;
  if (!pedPre || pedPre.origem !== 'online') throw new Error('Pedido não encontrado ou não é online.');
  if (pedPre.status === 'cancelado') throw new Error('Não é possível alterar um pedido cancelado.');
  const jaEncerrado = Boolean(pedPre.encerrado_em);
  const forma = (payload.forma_pagamento ?? '').trim();
  if (!jaEncerrado && !forma) throw new Error('Selecione a forma de pagamento.');
  const enderecoTrim = payload.cliente_endereco.trim();
  if (payload.tipo_entrega === 'entrega' && !enderecoTrim) throw new Error('Informe o endereço para entrega.');
  const enderecoFinal = payload.tipo_entrega === 'retirada' ? (enderecoTrim || 'Retirada no local') : enderecoTrim;
  const taxa = payload.tipo_entrega === 'retirada' ? 0 : await getConfig('taxa_entrega');
  const ponto = payload.ponto_referencia?.trim() ? payload.ponto_referencia.trim() : null;
  const troco =
    !jaEncerrado &&
    forma.toLowerCase().includes('dinheiro') &&
    payload.troco_para != null &&
    Number.isFinite(payload.troco_para) &&
    payload.troco_para > 0
      ? payload.troco_para
      : null;
  const now = new Date().toISOString();
  const baseUpdate = {
    cliente_nome: nome,
    cliente_whatsapp: whats,
    cliente_endereco: enderecoFinal,
    ponto_referencia: payload.tipo_entrega === 'entrega' ? ponto : null,
    tipo_entrega: payload.tipo_entrega,
    taxa_entrega: taxa,
    updated_at: now,
  };
  const updateRow = jaEncerrado
    ? baseUpdate
    : { ...baseUpdate, forma_pagamento: forma, troco_para: troco };
  const { error } = await (supabase as any).from('pedidos').update(updateRow).eq('id', pedidoId);
  if (error) throw error;
}

async function persistirComplementosPedidoItens(
  inserted: { id: string; produto_id: string; quantidade: number }[],
  source: { produto_id: string; quantidade: number; adicionais?: { adicional_id: string; quantidade: number }[] }[],
  produtosPorId: Map<string, ProdutoWithCategorias>,
) {
  const used = new Set<string>();
  const acompRows: { pedido_item_id: string; codigo: string; nome: string; quantidade: number }[] = [];
  const adicRows: { pedido_item_id: string; codigo: string; nome: string; quantidade: number; valor_unitario: number }[] = [];
  for (const src of source) {
    const row = inserted.find((r) => r.produto_id === src.produto_id && r.quantidade === src.quantidade && !used.has(r.id));
    if (!row) continue;
    used.add(row.id);
    const prod = produtosPorId.get(src.produto_id);
    for (const a of acompanhamentosDoProduto(prod)) {
      const qtd = qtdAcompanhaTotal(a.quantidade, src.quantidade);
      if (qtd < 1) continue;
      acompRows.push({ pedido_item_id: row.id, codigo: a.item.codigo, nome: a.item.nome, quantidade: qtd });
    }
    const catalogo = adicionaisDoProduto(prod);
    for (const extra of src.adicionais ?? []) {
      const qtd = Math.max(0, Math.floor(Number(extra.quantidade) || 0));
      if (qtd < 1) continue;
      const cat = catalogo.find((c) => c.item.id === extra.adicional_id);
      if (!cat) continue;
      adicRows.push({
        pedido_item_id: row.id,
        codigo: cat.item.codigo,
        nome: cat.item.nome,
        quantidade: qtd,
        valor_unitario: Number(cat.item.valor) || 0,
      });
    }
  }
  if (acompRows.length) {
    const { error } = await (supabase as any).from('pedido_item_acompanha').insert(acompRows);
    if (error) throw error;
  }
  if (adicRows.length) {
    const { error } = await (supabase as any).from('pedido_item_adicional').insert(adicRows);
    if (error) throw error;
  }
}

export async function createPedidoOnline(
  payload: {
    cliente_nome: string;
    cliente_whatsapp: string;
    cliente_endereco: string;
    ponto_referencia?: string;
    forma_pagamento: string;
    tipo_entrega?: 'entrega' | 'retirada';
    troco_para?: number;
    observacoes?: string;
    cupom_codigo?: string;
    itens: { produto_id: string; quantidade: number; valor_unitario: number; observacao?: string; adicionais?: { adicional_id: string; quantidade: number }[] }[];
  },
  opts?: { allowed?: boolean; taxaEntrega?: number },
) {
  if (opts?.allowed === false) throw new Error('A lanchonete está fechada para pedidos online.');
  if (opts?.allowed !== true) {
    const { allowed, message } = await canPlaceOrderOnline();
    if (!allowed) throw new Error(message ?? 'A lanchonete está fechada para pedidos online.');
  }
  const produtosPorId = await fetchProdutosParaPreco(payload.itens.map((i) => i.produto_id));
  for (const i of payload.itens) {
    const prod = produtosPorId.get(i.produto_id);
    if (prod && prod.visivel_loja_online === false) {
      const nome = (prod.nome?.trim() || prod.descricao || 'Produto').trim();
      throw new Error(`${nome} não está disponível na loja online.`);
    }
  }
  assertPrecosItens(produtosPorId, payload.itens, 'online');
  await decrementarEstoque(payload.itens);
  const tipoEntrega = payload.tipo_entrega ?? 'entrega';
  const taxa =
    tipoEntrega === 'retirada' ? 0 : opts?.taxaEntrega != null ? opts.taxaEntrega : await getConfig('taxa_entrega');
  const numero = await nextPedidoNumero();
  let desconto = 0;
  if (payload.cupom_codigo) {
    const codigoTrim = payload.cupom_codigo.trim();
    const { data: cupomData } = await supabase.from('cupons').select('*').ilike('codigo', codigoTrim).eq('ativo', true).maybeSingle();
    const cupom = cupomData as { valido_ate: string; usos_restantes: number; porcentagem: number; valor_maximo?: number | null } | null;
    if (cupom && new Date(cupom.valido_ate) >= new Date() && Number(cupom.usos_restantes) > 0) {
      const subTotal = payload.itens.reduce((s, i) => {
        const prod = produtosPorId.get(i.produto_id);
        const extras = adicionaisDoProduto(prod);
        const extrasValor = (i.adicionais ?? []).reduce((se, a) => {
          const cat = extras.find((c) => c.item.id === a.adicional_id);
          return se + (cat ? Number(cat.item.valor) * Math.max(0, a.quantidade || 0) : 0);
        }, 0);
        return s + i.quantidade * i.valor_unitario + extrasValor;
      }, 0);
      desconto = (subTotal * Number(cupom.porcentagem)) / 100;
      if (cupom.valor_maximo != null) desconto = Math.min(desconto, Number(cupom.valor_maximo));
    }
  }
  const { data: pedido, error: e1 } = await (supabase as any).from('pedidos').insert({
    numero,
    comanda_id: null,
    origem: 'online',
    status: 'aguardando_aceite',
    cliente_nome: payload.cliente_nome,
    cliente_whatsapp: payload.cliente_whatsapp,
    cliente_endereco: payload.cliente_endereco,
    ponto_referencia: payload.ponto_referencia ?? null,
    forma_pagamento: payload.forma_pagamento,
    tipo_entrega: tipoEntrega,
    troco_para: payload.troco_para ?? null,
    observacoes: payload.observacoes ?? null,
    desconto,
    taxa_entrega: taxa,
  }).select().single();
  if (e1) throw e1;
  const ped = pedido as { id: string };
  const { data: insertedItens, error: eItens } = await (supabase as any)
    .from('pedido_itens')
    .insert(payload.itens.map((i) => ({ pedido_id: ped.id, produto_id: i.produto_id, quantidade: i.quantidade, valor_unitario: i.valor_unitario, observacao: i.observacao ?? null })))
    .select('id, produto_id, quantidade');
  if (eItens) throw eItens;
  await persistirComplementosPedidoItens(
    (insertedItens ?? []) as { id: string; produto_id: string; quantidade: number }[],
    payload.itens,
    produtosPorId,
  );
  return pedido;
}

export async function criarCheckoutInfinitePay(payload: {
  cliente_nome: string;
  cliente_whatsapp: string;
  cliente_email: string;
  cliente_endereco: string;
  ponto_referencia?: string;
  tipo_entrega?: 'entrega' | 'retirada';
  observacoes?: string;
  cupom_codigo?: string;
  itens: { produto_id: string; quantidade: number; observacao?: string; adicionais?: { adicional_id: string; quantidade: number }[] }[];
}): Promise<{ url: string; pedido_id: string }> {
  const { data, error } = await supabase.functions.invoke('checkout-infinitepay', {
    body: { ...payload, redirect_origin: window.location.origin },
  });
  if (error) throw new Error(error.message || 'Erro ao criar pagamento online.');
  const url = (data as { url?: string; error?: string } | null)?.url;
  const errMsg = (data as { error?: string } | null)?.error;
  if (errMsg) throw new Error(errMsg);
  if (!url) throw new Error('InfinitePay não devolveu o link de pagamento.');
  return { url, pedido_id: (data as { pedido_id: string }).pedido_id };
}

export async function confirmarPagamentoInfinitePay(args: {
  order_nsu: string;
  slug: string;
  transaction_nsu: string;
}): Promise<{ paid: boolean; already?: boolean; error?: string }> {
  const { data, error } = await supabase.functions.invoke('confirm-infinitepay', { body: args });
  if (error) throw new Error(error.message || 'Erro ao confirmar pagamento.');
  const body = data as { paid?: boolean; already?: boolean; error?: string } | null;
  if (body?.error) throw new Error(body.error);
  return { paid: Boolean(body?.paid), already: body?.already };
}

export async function getCuponsAtivos() {
  const { data } = await supabase.from('cupons').select('*').eq('ativo', true).gt('usos_restantes', 0).order('codigo');
  return (data ?? []) as Database['public']['Tables']['cupons']['Row'][];
}

/** Repõe os usos restantes do cupom para o valor total (quantidade_usos). */
export async function reporUsosCupom(cupomId: string) {
  const { data: cupomData } = await supabase.from('cupons').select('quantidade_usos').eq('id', cupomId).single();
  const cupom = cupomData as { quantidade_usos: number } | null;
  if (!cupom) return;
  await (supabase as any).from('cupons').update({ usos_restantes: Number(cupom.quantidade_usos) }).eq('id', cupomId);
}

/** Remove referências ao cupom nos pedidos e exclui o cupom. */
export async function deleteCupom(cupomId: string) {
  await (supabase as any).from('pedidos').update({ cupom_id: null }).eq('cupom_id', cupomId);
  const { error } = await supabase.from('cupons').delete().eq('id', cupomId);
  if (error) throw error;
}

/** Valida cupom por código no banco. Retorna o cupom se válido ou mensagem de erro. */
export async function validarCupom(codigo: string): Promise<{ cupom: Database['public']['Tables']['cupons']['Row'] } | { error: string }> {
  const codigoTrim = codigo?.trim();
  if (!codigoTrim) return { error: 'Informe o código do cupom.' };
  const { data: cupomData, error: err } = await supabase.from('cupons').select('*').ilike('codigo', codigoTrim).maybeSingle();
  if (err) return { error: 'Erro ao consultar cupom.' };
  const cupom = cupomData as Database['public']['Tables']['cupons']['Row'] | null;
  if (!cupom) return { error: 'Cupom não encontrado.' };
  if (!cupom.ativo) return { error: 'Cupom inativo.' };
  if (new Date(cupom.valido_ate) < new Date()) return { error: 'Cupom expirado.' };
  if (Number(cupom.usos_restantes) <= 0) return { error: 'Cupom sem usos disponíveis.' };
  return { cupom };
}

export async function getTotalComanda(comandaId: string): Promise<{ itens: { descricao: string; codigo: string; quantidade: number; valor: number; acompanha?: string }[]; total: number }> {
  const { data: pedidosData } = await supabase.from('pedidos').select('id').eq('comanda_id', comandaId).neq('status', 'cancelado');
  const pedidos = (pedidosData ?? []) as { id: string }[];
  if (!pedidos.length) return { itens: [], total: 0 };
  const { data: itensData } = await supabase.from('pedido_itens').select('*, produtos(codigo, descricao, nome, produto_itens_acompanha(quantidade, itens_acompanha(nome, ativo))), pedido_item_acompanha(nome, quantidade)').in('pedido_id', pedidos.map((p) => p.id));
  const itens = (itensData ?? []) as any[];
  const list: { descricao: string; codigo: string; quantidade: number; valor: number; acompanha?: string }[] = [];
  let total = 0;
  for (const i of itens) {
    const prod = i.produtos;
    const acompanha = textoAcompanhaPedidoItem(i);
    const linha = { descricao: (prod?.nome ?? prod?.descricao) ?? '', codigo: prod?.codigo ?? '', quantidade: i.quantidade, valor: i.quantidade * i.valor_unitario, ...(acompanha ? { acompanha } : {}) };
    list.push(linha);
    total += linha.valor;
  }
  return { itens: list, total };
}

const RELATORIO_PAGE = 1000;
const RELATORIO_IN_CHUNK = 150;

export type EntregaPorEntregador = {
  nome: string;
  quantidade: number;
  total: number;
};

function somarEntregasPorEntregador(
  linhas: { origem?: string | null; tipo_entrega?: string | null; entregador_nome?: string | null; taxa?: number }[],
): EntregaPorEntregador[] {
  const map = new Map<string, EntregaPorEntregador>();
  for (const p of linhas) {
    const nome = String(p.entregador_nome ?? '').trim();
    if (!nome) continue;
    const o = String(p.origem ?? '').toLowerCase();
    const tipo = String(p.tipo_entrega ?? '').toLowerCase();
    const ehEntrega = o === 'viagem' || (o === 'online' && tipo !== 'retirada');
    if (!ehEntrega) continue;
    const cur = map.get(nome) ?? { nome, quantidade: 0, total: 0 };
    cur.quantidade += 1;
    cur.total += Number(p.taxa ?? 0);
    map.set(nome, cur);
  }
  return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

async function fetchAllPaged<T>(
  queryPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await queryPage(offset, offset + RELATORIO_PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < RELATORIO_PAGE) break;
    offset += RELATORIO_PAGE;
  }
  return all;
}

async function fetchInIdChunks<T>(
  ids: string[],
  queryChunk: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let i = 0; i < ids.length; i += RELATORIO_IN_CHUNK) {
    const chunk = ids.slice(i, i + RELATORIO_IN_CHUNK);
    const { data, error } = await queryChunk(chunk);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
  }
  return all;
}

export async function getRelatorioFinanceiro(desde: string, ate: string) {
  const pedidos = await fetchAllPaged<any>((from, to) =>
    supabase
      .from('pedidos')
      .select(
        'id, numero, origem, tipo_entrega, encerrado_em, created_at, cliente_nome, desconto, taxa_entrega, forma_pagamento, comanda_id, entregador_id, entregador_nome, comandas(nome_cliente, mesa_id, atendente_id, mesas(numero, nome))'
      )
      .eq('status', 'finalizado')
      .gte('encerrado_em', desde)
      .lte('encerrado_em', ate)
      .order('encerrado_em', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (!pedidos.length) return { pedidos: [], totalGeral: 0, entregasPorEntregador: [] as EntregaPorEntregador[] };
  const ids = pedidos.map((p: any) => p.id);
  const itens = await fetchInIdChunks<any>(ids, (chunk) =>
    supabase.from('pedido_itens').select('pedido_id, quantidade, valor_unitario').in('pedido_id', chunk),
  );
  const totalPorPedido: Record<string, number> = {};
  for (const i of itens) {
    totalPorPedido[i.pedido_id] = (totalPorPedido[i.pedido_id] ?? 0) + i.quantidade * i.valor_unitario;
  }
  const atendenteIds = [...new Set(pedidos.map((p: any) => {
    const c = p.comandas;
    const atendenteId = c && (Array.isArray(c) ? c[0]?.atendente_id : c.atendente_id);
    return atendenteId;
  }).filter(Boolean))] as string[];
  const nomesAtendente: Record<string, string> = {};
  if (atendenteIds.length) {
    const { data: profiles } = await supabase.from('profiles').select('id, nome').in('id', atendenteIds);
    (profiles ?? []).forEach((r: any) => { nomesAtendente[r.id] = r.nome; });
  }
  const linhas = pedidos.map((p: any) => {
    const subtotal = totalPorPedido[p.id] ?? 0;
    const desconto = Number(p.desconto ?? 0);
    const taxa = Number(p.taxa_entrega ?? 0);
    const total = subtotal - desconto + taxa;
    const comanda = p.comandas;
    const clienteNome = p.origem === 'presencial' && comanda
      ? (Array.isArray(comanda) ? comanda[0]?.nome_cliente : comanda.nome_cliente)
      : p.cliente_nome;
    const atendenteId = comanda && (Array.isArray(comanda) ? comanda[0]?.atendente_id : comanda.atendente_id);
    return {
      ...p,
      cliente_nome: clienteNome ?? '-',
      total,
      desconto,
      subtotal,
      taxa,
      atendente_nome: atendenteId ? (nomesAtendente[atendenteId] ?? '-') : '-',
    };
  });

  const comComanda = linhas.filter((p) => p.comanda_id);
  const online = linhas.filter((p) => !p.comanda_id);

  const porComanda = new Map<string, typeof linhas>();
  for (const p of comComanda) {
    const cid = p.comanda_id!;
    if (!porComanda.has(cid)) porComanda.set(cid, []);
    porComanda.get(cid)!.push(p);
  }

  function mesaFromComanda(comanda: any): string {
    if (!comanda) return '-';
    const c = Array.isArray(comanda) ? comanda[0] : comanda;
    const mesas = c?.mesas;
    const m = Array.isArray(mesas) ? mesas[0] : mesas;
    if (!m) return '-';
    return m.nome ?? `Mesa ${m.numero ?? '-'}`;
  }

  const aggregated: any[] = [];
  const comandaIds: string[] = [];
  for (const [comandaId, grupo] of porComanda) {
    comandaIds.push(comandaId);
    const numeros = grupo.map((p) => p.numero).sort((a, b) => a - b);
    const descontoTotal = grupo.reduce((s, p) => s + p.desconto, 0);
    const subtotalMesa = grupo.reduce((s, p) => s + p.subtotal, 0);
    const totalMesa = grupo.reduce((s, p) => s + p.total, 0);
    const primeiro = grupo[0];
    const comanda = (primeiro as any).comandas;
    const origem = String(primeiro.origem ?? 'presencial');
    const nomesEntregador = [
      ...new Set(
        grupo
          .map((p) => String((p as any).entregador_nome ?? '').trim())
          .filter(Boolean),
      ),
    ];
    const taxaGrupo = grupo.reduce((s, p) => s + Number(p.taxa ?? 0), 0);
    const origemEntrega = origem === 'viagem' || origem === 'online';
    aggregated.push({
      id: 'comanda-' + comandaId,
      comanda_id: comandaId,
      numero: numeros.join(', '),
      origem,
      tipo_entrega: (primeiro as any).tipo_entrega ?? null,
      entregador_nome: nomesEntregador.join(', ') || null,
      encerrado_em: primeiro.encerrado_em,
      created_at: primeiro.created_at,
      cliente_nome: primeiro.cliente_nome ?? '-',
      forma_pagamento: primeiro.forma_pagamento ?? '-',
      mesa: mesaFromComanda(comanda),
      subtotal: subtotalMesa,
      taxa: origemEntrega ? taxaGrupo : 0,
      desconto: descontoTotal,
      total: totalMesa,
      atendente_nome: (primeiro as any).atendente_nome ?? '-',
    });
  }

  for (const p of online) {
    (p as any).mesa = 'online';
    (p as any).atendente_nome = 'Online';
  }

  const resultado = [...aggregated, ...online].sort(
    (a, b) => new Date(a.encerrado_em || 0).getTime() - new Date(b.encerrado_em || 0).getTime()
  );
  const totalGeral = resultado.reduce((s, p) => s + p.total, 0);

  const pedidoIdsOnline = online.map((p: any) => p.id);
  const pagamentosComanda = comandaIds.length
    ? await fetchInIdChunks<any>(comandaIds, (chunk) =>
        supabase.from('pagamentos').select('comanda_id, valor, forma_pagamento, nome_quem_pagou').in('comanda_id', chunk),
      )
    : [];
  const pagamentosPedido = pedidoIdsOnline.length
    ? await fetchInIdChunks<any>(pedidoIdsOnline, (chunk) =>
        supabase.from('pagamentos').select('pedido_id, valor, forma_pagamento, nome_quem_pagou').in('pedido_id', chunk),
      )
    : [];
  const pagamentosByComanda: Record<string, { valor: number; forma_pagamento: string; nome_quem_pagou?: string | null }[]> = {};
  const pagamentosByPedido: Record<string, { valor: number; forma_pagamento: string; nome_quem_pagou?: string | null }[]> = {};
  for (const row of pagamentosComanda) {
    if (!row.comanda_id) continue;
    if (!pagamentosByComanda[row.comanda_id]) pagamentosByComanda[row.comanda_id] = [];
    pagamentosByComanda[row.comanda_id].push({
      valor: Number(row.valor),
      forma_pagamento: row.forma_pagamento,
      nome_quem_pagou: row.nome_quem_pagou ?? null,
    });
  }
  for (const row of pagamentosPedido) {
    if (!row.pedido_id) continue;
    if (!pagamentosByPedido[row.pedido_id]) pagamentosByPedido[row.pedido_id] = [];
    pagamentosByPedido[row.pedido_id].push({
      valor: Number(row.valor),
      forma_pagamento: row.forma_pagamento,
      nome_quem_pagou: row.nome_quem_pagou ?? null,
    });
  }
  const totalPorFormaPagamento: Record<string, number> = {};
  const normalizarForma = (s: string): string => {
    const key = formaPagamentoChaveNormalizada(String(s ?? ''));
    if (!key) return '-';
    if (key.startsWith('pix')) return 'pix';
    if (key.startsWith('dinheiro')) return 'dinheiro';
    if (key.includes('debito') || key === 'cartao debito' || key === 'cartao de debito') return 'débito';
    if (key === 'credito' || key === 'cartao credito' || key === 'cartao de credito') return 'crédito';
    return key || '-';
  };
  const fmtPagamento = (lista: { valor: number; forma_pagamento: string; nome_quem_pagou?: string | null }[]) =>
    lista.length ? lista.map((x) => `${x.forma_pagamento} R$ ${x.valor.toFixed(2)}${x.nome_quem_pagou ? ` (${x.nome_quem_pagou})` : ''}`).join(', ') : null;
  for (const row of resultado) {
    if (row.comanda_id && pagamentosByComanda[row.comanda_id]?.length) {
      row.forma_pagamento = fmtPagamento(pagamentosByComanda[row.comanda_id]) ?? row.forma_pagamento;
    }
    if (row.origem === 'online' && row.id && pagamentosByPedido[row.id]?.length) {
      row.forma_pagamento = fmtPagamento(pagamentosByPedido[row.id]) ?? row.forma_pagamento;
    }
    const list = row.comanda_id ? pagamentosByComanda[row.comanda_id] : row.origem === 'online' ? pagamentosByPedido[row.id] : null;
    if (list && list.length) {
      const rowTotal = Number(row.total ?? 0);
      const sumPagamentos = list.reduce((s, x) => s + x.valor, 0);
      if (sumPagamentos > 0) {
        for (const x of list) {
          const forma = normalizarForma(x.forma_pagamento);
          const proporcao = x.valor / sumPagamentos;
          totalPorFormaPagamento[forma] = (totalPorFormaPagamento[forma] ?? 0) + proporcao * rowTotal;
        }
      } else {
        const forma = normalizarForma(list[0].forma_pagamento);
        totalPorFormaPagamento[forma] = (totalPorFormaPagamento[forma] ?? 0) + rowTotal;
      }
    } else {
      // Dados legados: não há registros na tabela pagamentos, apenas o campo forma_pagamento na linha.
      const fpRaw = String(row.forma_pagamento ?? '').trim();
      const total = Number(row.total ?? 0);
      if (!fpRaw) {
        totalPorFormaPagamento['-'] = (totalPorFormaPagamento['-'] ?? 0) + total;
        continue;
      }
      const partes = fpRaw.split(',');
      let teveValorFracionado = false;
      for (const parteRaw of partes) {
        const parte = parteRaw.trim();
        if (!parte) continue;
        const m = parte.match(/R\$\s*([\d.,]+)/);
        if (!m) continue;
        const valor = Number(m[1].replace(',', '.'));
        if (!Number.isFinite(valor)) continue;
        teveValorFracionado = true;
        const idx = parte.toLowerCase().indexOf('r$');
        const formaTexto = idx > 0 ? parte.slice(0, idx).trim() : parte;
        const forma = normalizarForma(formaTexto);
        totalPorFormaPagamento[forma] = (totalPorFormaPagamento[forma] ?? 0) + valor;
      }
      if (!teveValorFracionado) {
        // Somente nome da forma, sem valores R$: considera o total inteiro.
        const forma = normalizarForma(fpRaw);
        totalPorFormaPagamento[forma] = (totalPorFormaPagamento[forma] ?? 0) + total;
      }
    }
  }
  return {
    pedidos: resultado,
    totalGeral,
    totalPorFormaPagamento,
    entregasPorEntregador: somarEntregasPorEntregador(linhas),
  };
}

export type ProdutividadeProduto = {
  produtoId: string;
  nome: string;
  quantidade: number;
  online: number;
  naCasa: number;
};

export type ProdutividadePorCategoria = {
  categoriaId: string;
  categoriaNome: string;
  ordem: number;
  produtos: ProdutividadeProduto[];
};

function emptyProdutividadePorCategoria(c: { id: string; nome: string; ordem: number }): ProdutividadePorCategoria {
  return {
    categoriaId: c.id,
    categoriaNome: c.nome,
    ordem: c.ordem,
    produtos: [],
  };
}

export async function getProdutividade(desde: string, ate: string): Promise<{
  totalPedidos: number;
  porCategoria: ProdutividadePorCategoria[];
}> {
  const { data: categoriasData } = await supabase.from('categorias').select('id, nome, ordem').order('ordem');
  const categorias = (categoriasData ?? []) as { id: string; nome: string; ordem: number }[];

  const pedidos = await fetchAllPaged<{ id: string; origem: string }>((from, to) =>
    supabase
      .from('pedidos')
      .select('id, origem')
      .eq('status', 'finalizado')
      .gte('encerrado_em', desde)
      .lte('encerrado_em', ate)
      .order('encerrado_em', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  const totalPedidos = pedidos.length;
  if (!pedidos.length) {
    return {
      totalPedidos: 0,
      porCategoria: categorias.map(emptyProdutividadePorCategoria),
    };
  }

  const pedidoOrigem = new Map(pedidos.map((p) => [p.id, p.origem]));
  const pedidoIds = pedidos.map((p) => p.id);
  const itens = await fetchInIdChunks<{ pedido_id: string; produto_id: string; quantidade: number }>(pedidoIds, (chunk) =>
    supabase.from('pedido_itens').select('pedido_id, produto_id, quantidade').in('pedido_id', chunk),
  );

  const qtdOnline: Record<string, number> = {};
  const qtdNaCasa: Record<string, number> = {};
  for (const i of itens) {
    const origem = pedidoOrigem.get(i.pedido_id);
    const qtd = Number(i.quantidade);
    if (origem === 'online') {
      qtdOnline[i.produto_id] = (qtdOnline[i.produto_id] ?? 0) + qtd;
    } else if (origem === 'presencial' || origem === 'viagem') {
      qtdNaCasa[i.produto_id] = (qtdNaCasa[i.produto_id] ?? 0) + qtd;
    }
  }

  const { data: produtosData } = await supabase
    .from('produtos')
    .select('id, nome, descricao, categoria_id, produto_categorias(categoria_id)');
  const produtos = (produtosData ?? []) as any[];
  const produtoPorId: Record<string, { nome: string; categoriaIds: string[] }> = {};
  for (const p of produtos) {
    const cats = p.produto_categorias ?? [];
    let categoriaIds = cats.map((c: any) => c.categoria_id).filter(Boolean);
    if (categoriaIds.length === 0 && p.categoria_id) categoriaIds = [p.categoria_id];
    produtoPorId[p.id] = { nome: p.nome ?? p.descricao ?? '-', categoriaIds };
  }

  const porCategoria: ProdutividadePorCategoria[] = categorias.map((c) => {
    const produtos: ProdutividadeProduto[] = [];
    for (const [produtoId, info] of Object.entries(produtoPorId)) {
      if (!info.categoriaIds.includes(c.id)) continue;
      const online = qtdOnline[produtoId] ?? 0;
      const naCasa = qtdNaCasa[produtoId] ?? 0;
      const quantidade = online + naCasa;
      if (quantidade > 0) {
        produtos.push({ produtoId, nome: info.nome, quantidade, online, naCasa });
      }
    }
    produtos.sort((a, b) => b.quantidade - a.quantidade);
    return {
      categoriaId: c.id,
      categoriaNome: c.nome,
      ordem: c.ordem,
      produtos,
    };
  });
  return { totalPedidos, porCategoria };
}

/** Aplica desconto nos pedidos da comanda (cupom and/or manual). cupomId pode ser null para só desconto manual. */
export async function applyDescontoComanda(comandaId: string, cupomId: string | null, valorDescontoTotal: number) {
  const { data } = await supabase.from('pedidos').select('id, cupom_id').eq('comanda_id', comandaId).neq('status', 'cancelado');
  const pedidos = (data ?? []) as { id: string; cupom_id: string | null }[];
  if (!pedidos.length) return;
  if (cupomId != null) {
    const jaTinhaEsteCupom = pedidos.every((p) => p.cupom_id === cupomId);
    if (!jaTinhaEsteCupom) {
      const { data: cupomData } = await supabase.from('cupons').select('usos_restantes').eq('id', cupomId).single();
      const atual = Number((cupomData as { usos_restantes: number } | null)?.usos_restantes ?? 0);
      await (supabase as any).from('cupons').update({ usos_restantes: Math.max(0, atual - 1) }).eq('id', cupomId);
    }
  }
  const valorPorPedido = valorDescontoTotal / pedidos.length;
  for (const p of pedidos) {
    await (supabase as any).from('pedidos').update({
      desconto: valorPorPedido,
      cupom_id: cupomId,
      updated_at: new Date().toISOString(),
    }).eq('id', p.id);
  }
}

/** Remove o desconto dos pedidos da comanda. Chamado ao imprimir conta sem cupom. */
export async function clearDescontoComanda(comandaId: string) {
  const { data } = await supabase.from('pedidos').select('id').eq('comanda_id', comandaId).neq('status', 'cancelado');
  const pedidos = (data ?? []) as { id: string }[];
  for (const p of pedidos) {
    await (supabase as any).from('pedidos').update({
      desconto: 0,
      cupom_id: null,
      updated_at: new Date().toISOString(),
    }).eq('id', p.id);
  }
}

/** Aplica desconto em pedido online (cupom e/ou manual). Persiste para que o encerramento use o total correto. */
export async function applyDescontoPedidoOnline(pedidoId: string, cupomId: string | null, valorDesconto: number) {
  if (cupomId != null) {
    const { data: pedidoAtual } = await supabase.from('pedidos').select('cupom_id').eq('id', pedidoId).single();
    const jaTinhaEsteCupom = (pedidoAtual as { cupom_id: string | null } | null)?.cupom_id === cupomId;
    if (!jaTinhaEsteCupom) {
      const { data: cupomData } = await supabase.from('cupons').select('usos_restantes').eq('id', cupomId).single();
      const atual = Number((cupomData as { usos_restantes: number } | null)?.usos_restantes ?? 0);
      await (supabase as any).from('cupons').update({ usos_restantes: Math.max(0, atual - 1) }).eq('id', cupomId);
    }
  }
  await (supabase as any).from('pedidos').update({
    desconto: valorDesconto,
    cupom_id: cupomId,
    updated_at: new Date().toISOString(),
  }).eq('id', pedidoId);
}

/** Remove o desconto do pedido online. */
export async function clearDescontoPedidoOnline(pedidoId: string) {
  await (supabase as any).from('pedidos').update({
    desconto: 0,
    cupom_id: null,
    updated_at: new Date().toISOString(),
  }).eq('id', pedidoId);
}

export async function getRelatorioCancelamentos(desde: string, ate: string) {
  const pedidos = await fetchAllPaged<any>((from, to) =>
    supabase
      .from('pedidos')
      .select('id, numero, origem, motivo_cancelamento, cancelado_por, cancelado_em, created_at, cliente_nome, comanda_id, comandas(atendente_id)')
      .eq('status', 'cancelado')
      .gte('cancelado_em', desde)
      .lte('cancelado_em', ate)
      .order('cancelado_em', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (pedidos.length === 0) return { itens: [], total: 0 };
  const idsCancelado = [...new Set(pedidos.map((p) => p.cancelado_por).filter(Boolean))] as string[];
  const idsAtendente = [...new Set(pedidos.map((p: any) => {
    const c = p.comandas;
    return c && (Array.isArray(c) ? c[0]?.atendente_id : c.atendente_id);
  }).filter(Boolean))] as string[];
  const todosIds = [...new Set([...idsCancelado, ...idsAtendente])];
  const { data: profiles } = todosIds.length ? await supabase.from('profiles').select('id, nome').in('id', todosIds) : { data: [] };
  const nomes: Record<string, string> = {};
  (profiles ?? []).forEach((r: any) => { nomes[r.id] = r.nome; });
  const itens = pedidos.map((p: any) => {
    const comanda = p.comandas;
    const atendenteId = comanda && (Array.isArray(comanda) ? comanda[0]?.atendente_id : comanda.atendente_id);
    return {
      ...p,
      cancelado_por_nome: p.cancelado_por ? nomes[p.cancelado_por] ?? p.cancelado_por : '-',
      atendente_nome: atendenteId ? (nomes[atendenteId] ?? '-') : '-',
    };
  });
  return { itens, total: itens.length };
}

/** Marca notificação como vista. */
export async function marcarNotificacaoComoVista(notificacaoId: string) {
  await (supabase as any).from('notificacoes').update({ visto: true }).eq('id', notificacaoId);
}

/** Busca notificações não vistas do atendente. */
export async function getNotificacoesNaoVistas(atendenteId: string) {
  const { data, error } = await supabase
    .from('notificacoes')
    .select('id, mensagem, pedido_numero')
    .eq('atendente_id', atendenteId)
    .eq('visto', false)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as { id: string; mensagem: string; pedido_numero: number }[];
}

/** Inscreve nas notificações do atendente (Realtime apenas). Um fetch inicial preenche ids existentes sem disparar onNotificacao; novos INSERTs vêm pelo Realtime. */
export function subscribeToNotificacoesAtendente(
  atendenteId: string,
  onNotificacao: (notificacao: { id: string; mensagem: string; pedido_numero: number }) => void
) {
  const idsVistos = new Set<string>();
  (async () => {
    const list = await getNotificacoesNaoVistas(atendenteId);
    for (const n of list) idsVistos.add(n.id);
  })();
  const channel = supabase
    .channel('notificacoes-atendente')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notificacoes',
        filter: `atendente_id=eq.${atendenteId}`,
      },
      (payload) => {
        const n = payload.new as { id: string; mensagem: string; pedido_numero: number };
        if (!idsVistos.has(n.id)) {
          idsVistos.add(n.id);
          onNotificacao(n);
        }
      }
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

export {
  getInsumos,
  saveInsumo,
  deleteInsumo,
  getFichaTecnicaProduto,
  saveFichaTecnicaProduto,
  calcularCustoFicha,
  getRelatorioCmv,
  margemTeoricaProduto,
} from './cmv';
export type {
  InsumoRow,
  FichaTecnicaLinha,
  CmvPorProduto,
  CmvPorCategoria,
  CmvPorOrigem,
  RelatorioCmv,
} from './cmv';

export {
  getCaixaCategorias,
  saveCaixaCategoria,
  deleteCaixaCategoria,
  getCaixaSaidas,
  saveCaixaSaida,
  deleteCaixaSaida,
  getRelatorioFluxoCaixa,
  calcularEntradasVendas,
  utcRangeToBrDateBounds,
  FORMAS_PAGAMENTO_SAIDA,
  labelFormaPagamentoSaida,
} from './caixa';
export { buildBrPeriodUtcRange, datetimeLocalBrToUtcIso } from './reportDatePresets';
export type { CaixaCategoriaRow, CaixaSaidaRow, FluxoPorCategoria, RelatorioFluxoCaixa, FormaPagamentoSaida } from './caixa';
