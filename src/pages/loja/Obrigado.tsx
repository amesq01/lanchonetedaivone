import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { confirmarPagamentoInfinitePay } from '../../lib/api';

type Estado = 'estatico' | 'confirmando' | 'pago' | 'pendente' | 'erro';

export default function LojaObrigado() {
  const [params] = useSearchParams();
  const orderNsu = params.get('order_nsu') ?? '';
  const slug = params.get('slug') ?? '';
  const transactionNsu = params.get('transaction_nsu') ?? '';
  const capture = params.get('capture_method');
  const temRetornoInfinitePay = Boolean(orderNsu && slug && transactionNsu);

  const [estado, setEstado] = useState<Estado>(temRetornoInfinitePay ? 'confirmando' : 'estatico');
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!temRetornoInfinitePay) return;
    let cancel = false;
    (async () => {
      try {
        const res = await confirmarPagamentoInfinitePay({
          order_nsu: orderNsu,
          slug,
          transaction_nsu: transactionNsu,
        });
        if (cancel) return;
        setEstado(res.paid ? 'pago' : 'pendente');
      } catch (e) {
        if (cancel) return;
        setErro(e instanceof Error ? e.message : 'Não foi possível confirmar o pagamento.');
        setEstado('erro');
      }
    })();
    return () => {
      cancel = true;
    };
  }, [temRetornoInfinitePay, orderNsu, slug, transactionNsu]);

  const titulo =
    estado === 'confirmando' ? 'Confirmando pagamento...'
    : estado === 'pago' ? 'Pagamento confirmado!'
    : estado === 'pendente' ? 'Pedido recebido'
    : estado === 'erro' ? 'Não confirmamos o pagamento'
    : 'Pedido recebido!';

  const texto =
    estado === 'confirmando' ? 'Aguarde um instante enquanto validamos com a InfinitePay.'
    : estado === 'pago' ? `Seu pedido já foi para a cozinha${capture === 'pix' ? ' (Pix)' : capture === 'credit_card' ? ' (cartão)' : ''}. Em breve falamos no WhatsApp.`
    : estado === 'pendente' ? 'Ainda não recebemos a confirmação do pagamento. Se você já pagou, aguarde alguns segundos ou fale conosco no WhatsApp.'
    : estado === 'erro' ? (erro || 'Tente novamente ou fale conosco no WhatsApp.')
    : 'Em breve entraremos em contato pelo WhatsApp para confirmar.';

  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <h1 className="text-2xl font-bold text-stone-800 mb-2">{titulo}</h1>
        <p className="text-stone-600 mb-6">{texto}</p>
        <Link to="/" className="inline-block rounded-lg bg-amber-600 px-6 py-2 text-white hover:bg-amber-700">
          Voltar ao cardápio
        </Link>
      </div>
    </div>
  );
}
