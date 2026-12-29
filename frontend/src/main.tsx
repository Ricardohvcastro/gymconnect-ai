import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

let token = '';
async function api(url: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 204) return;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 401 ? 'Sessão ou senha inválida. Entre novamente.' : d.erro ?? 'Falha na requisição');
  return d;
}
type Field = [name: string, label: string, type?: string];
function Form({ fields, button, send }: { fields: Field[]; button: string; send: (v: Record<string, string>) => Promise<unknown> }) {
  const [erro, setErro] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; setErro('');
    try { await send(Object.fromEntries(new FormData(form)) as Record<string, string>); form.reset(); } catch (x) { setErro((x as Error).message); }
  }
  return <form onSubmit={submit}>{fields.map(([n, l, t = 'text']) => <label key={n}>{l}<input name={n} type={t} step="any" required /></label>)}
    <button>{button}</button>{erro && <p role="alert">{erro}</p>}</form>;
}
function Plataforma() {
  const [list, setList] = useState<any[]>([]);
  const load = () => api('/platform/academias').then(setList);
  useEffect(() => { load(); }, []);
  return <><h2>Academias</h2><ul>{list.map((t) => <li key={t.id}>{t.name}<Form button="Salvar número" fields={[['phoneNumberId', 'ID do número no WhatsApp (Meta)']]} send={(v) => api(`/platform/academias/${t.id}/whatsapp`, v, 'PUT')} /></li>)}</ul>
    <Form button="Criar academia" fields={[['name', 'Nome da academia'], ['adminEmail', 'E-mail do administrador', 'email'], ['adminPassword', 'Senha (12 ou mais caracteres)', 'password']]}
      send={async (v) => { await api('/platform/academias', v); await load(); }} /></>;
}
function Agente() {
  const [c, setC] = useState<any>(); const [ok, setOk] = useState('');
  useEffect(() => { api('/agente').then(setC).catch(() => {}); }, []);
  if (!c) return null;
  const input = (k: string) => ({ value: c[k], onChange: (e: any) => { setOk(''); setC({ ...c, [k]: e.target.value }); } });
  return <><h2>Agente de IA</h2><label>Nome<input {...input('agentName')} /></label><label>Tom<input {...input('tone')} /></label>
    <label>Informações da academia (horários, modalidades, regras)<textarea rows={6} {...input('info')} /></label>
    <button onClick={() => api('/agente', { agentName: c.agentName, tone: c.tone, info: c.info }, 'PUT').then(() => setOk('Salvo'), (x) => setOk(x.message))}>Salvar agente</button> {ok}</>;
}
function Conversa({ id, name }: { id: string; name: string }) {
  const [chat, setChat] = useState<any>(); const [erro, setErro] = useState('');
  const url = `/conversas/${id}`;
  useEffect(() => { api(url).then(setChat).catch((x) => setErro(x.message)); }, [url]);
  const send = (author: string) => async (v: Record<string, string>) => setChat(await api(url + '/mensagens', { author, text: v.text }));
  if (!chat) return <p>{erro || 'Carregando…'}</p>;
  return <><h2>Conversa com {name}</h2><p>Atendimento: {chat.mode === 'IA' ? 'IA' : 'humano (IA pausada)'}{' '}
    <button onClick={() => api(url, { mode: chat.mode === 'IA' ? 'HUMANO' : 'IA' }, 'PATCH').then(setChat)}>{chat.mode === 'IA' ? 'Assumir' : 'Devolver para a IA'}</button></p>
    {chat.messages.map((m: any) => <p key={m.id} style={{ whiteSpace: 'pre-wrap' }}><b>{m.author.toLowerCase()}:</b> {m.text}{m.delivery ? ` (${m.delivery.toLowerCase()})` : ''}</p>)}
    <Form button="Enviar como cliente (simulação)" fields={[['text', 'Mensagem do cliente']]} send={send('CLIENTE')} />
    <Form button="Responder como equipe" fields={[['text', 'Resposta da equipe']]} send={send('EQUIPE')} /></>;
}
function Painel() {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const [de, setDe] = useState(hoje.slice(0, 4) + '-01-01'); const [ate, setAte] = useState(hoje);
  const [data, setData] = useState<any>(); const [erro, setErro] = useState('');
  const q = `de=${de}&ate=${ate}`;
  const load = () => { setErro(''); api('/indicadores?' + q).then(setData).catch((x) => setErro(x.message)); };
  useEffect(load, []);
  async function baixar(tipo: string, formato: string) {
    const r = await fetch(`/api/exportar/${tipo}?${q}&formato=${formato}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return setErro('Não foi possível exportar');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `${tipo}.${formato}`; a.click(); URL.revokeObjectURL(a.href);
  }
  return <><h2>Painel</h2><label>De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
    <label>Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label><button onClick={load}>Atualizar</button>
    {erro && <p role="alert">{erro}</p>}
    {data && <><div className="cards">{Object.entries(data.cards).map(([k, v]) => <div key={k}><b>{String(v)}</b>{k}</div>)}</div>
      {Object.entries(data.charts).map(([titulo, serie]: [string, any]) => <section key={titulo}><h3>{titulo}</h3>
        {!Object.keys(serie).length && <p>Sem dados no período.</p>}
        {Object.entries(serie).map(([k, v]: [string, any]) => <div key={k}>{k}: {v}<div className="bar" style={{ width: `${(v / Math.max(...Object.values<number>(serie))) * 100}%` }} /></div>)}</section>)}</>}
    <h3>Exportar</h3>{['leads', 'matriculas', 'cancelamentos', 'atendimento'].map((t) => <p key={t}>{t} <button onClick={() => baixar(t, 'csv')}>CSV</button> <button onClick={() => baixar(t, 'xlsx')}>Excel</button></p>)}</>;
}
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function Financeiro() {
  const hoje = new Date().toLocaleDateString('sv-SE');
  const [de, setDe] = useState(hoje.slice(0, 8) + '01'); const [ate, setAte] = useState(hoje);
  const [d, setD] = useState<any>(); const [erro, setErro] = useState('');
  const [tipo, setTipo] = useState('DESPESA'); const [cat, setCat] = useState('Operacional');
  const load = () => api(`/financeiro?de=${de}&ate=${ate}`).then((x) => { setD(x); setErro(''); }).catch((x) => setErro(x.message));
  useEffect(() => { load(); }, [de, ate]);
  const mudar = (id: string, status: string) => api(`/financeiro/${id}`, { status }, 'PATCH').then(load, (x) => setErro(x.message));
  return <><h2>Financeiro</h2><label>De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
    <label>Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label><button onClick={load}>Atualizar</button>
    {erro && <p role="alert">{erro}</p>}
    {d && <div className="cards">{Object.entries<number>(d.atual).map(([k, v]) => <div key={k}><b>{reais(v)}</b>{k}<br /><small>período anterior: {reais(d.anterior[k])}</small></div>)}</div>}
    <h3>Novo lançamento</h3><label>Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}>{['DESPESA', 'RECEITA', 'REEMBOLSO'].map((t) => <option key={t}>{t}</option>)}</select></label>
    <label>Categoria<select value={cat} onChange={(e) => setCat(e.target.value)}>{['Operacional', 'Matrícula', 'Renovação', 'IA', 'Atendimento', 'Aquisição de clientes', 'Outros'].map((t) => <option key={t}>{t}</option>)}</select></label>
    <Form button="Lançar" fields={[['description', 'Descrição'], ['amount', 'Valor (R$)', 'number'], ['competence', 'Data de competência', 'date']]}
      send={async (v) => { await api('/financeiro', { type: tipo, category: cat, description: v.description, amountCents: Math.round(Number(v.amount) * 100), competence: v.competence }); await load(); }} />
    <ul>{d?.lancamentos.map((t: any) => <li key={t.id}>{t.type.toLowerCase()} · {t.description} · {reais(t.amountCents)} · {t.status.toLowerCase()}{' '}
      {t.status === 'PENDENTE' && <><button onClick={() => mudar(t.id, 'PAGO')}>Marcar como pago</button> <button onClick={() => mudar(t.id, 'CANCELADO')}>Anular</button></>}</li>)}</ul></>;
}
function Privacidade({ contatos, reload }: { contatos: any[]; reload: () => void }) {
  const [d, setD] = useState<any>(); const [audit, setAudit] = useState<any[]>([]); const [msg, setMsg] = useState('');
  const [sel, setSel] = useState(''); const [type, setType] = useState('ACESSO'); const [confirma, setConfirma] = useState(false);
  const load = async () => { setD(await api('/privacidade')); setAudit(await api('/auditoria')); };
  useEffect(() => { load().catch(() => {}); }, []);
  const run = (p: () => Promise<unknown>) => { setMsg(''); p().then(async () => { await load(); reload(); setMsg('Feito'); }).catch((x) => setMsg(x.message)); };
  if (!d) return null;
  const id = sel || contatos[0]?.id; const base = `/privacidade/titular/${id}`;
  const nome = (c: string) => contatos.find((x) => x.id === c)?.name ?? c;
  const baixar = async () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await api(base), null, 2)], { type: 'application/json' })); a.download = 'dados-titular.json'; a.click();
  };
  return <><h2>Privacidade (LGPD)</h2><label>Titular<select value={id ?? ''} onChange={(e) => { setSel(e.target.value); setConfirma(false); }}>{contatos.map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone}</option>)}</select></label>
    <label>Tipo de solicitação<select value={type} onChange={(e) => setType(e.target.value)}>{['ACESSO', 'CONFIRMACAO', 'CORRECAO', 'ANONIMIZACAO', 'BLOQUEIO', 'ELIMINACAO', 'PORTABILIDADE', 'COMPARTILHAMENTO', 'REVOGACAO'].map((t) => <option key={t}>{t}</option>)}</select></label>
    <p><button disabled={!id} onClick={() => run(() => api(base + '/solicitacao', { type }))}>Registrar solicitação</button> <button disabled={!id} onClick={() => run(baixar)}>Baixar dados</button>{' '}
      <button disabled={!id} onClick={() => run(() => api(base + '/consentimento', { purpose: 'Promoções', granted: true }))}>Consentiu promoções</button> <button disabled={!id} onClick={() => run(() => api(base + '/consentimento', { purpose: 'Promoções', granted: false }))}>Revogou</button>{' '}
      <button disabled={!id} onClick={() => { if (!confirma) return setConfirma(true); setConfirma(false); run(() => api(base + '/anonimizar', {})); }}>{confirma ? 'Confirmar (não pode desfazer)' : 'Anonimizar'}</button></p>
    <p role="status">{msg}</p>
    <ul>{d.requests.map((r: any) => <li key={r.id}>{r.type} · {nome(r.customerId)} · {new Date(r.createdAt).toLocaleDateString('pt-BR')} · {r.status.toLowerCase()}{' '}
      {r.status === 'ABERTA' && <><button onClick={() => run(() => api(`/privacidade/solicitacoes/${r.id}`, { status: 'CONCLUIDA' }, 'PATCH'))}>Concluir</button> <button onClick={() => run(() => api(`/privacidade/solicitacoes/${r.id}`, { status: 'RECUSADA' }, 'PATCH'))}>Recusar</button></>}</li>)}</ul>
    <h3>Retenção de mensagens: {d.months ? `${d.months} meses` : 'não definida'}</h3>
    <Form button="Salvar prazo" fields={[['months', 'Meses', 'number']]} send={async (v) => { await api('/privacidade/retencao', { months: Number(v.months) }, 'PUT'); await load(); }} />
    <h3>Auditoria</h3><ul>{audit.slice(0, 20).map((l) => <li key={l.id}>{new Date(l.createdAt).toLocaleString('pt-BR')} · {l.action}</li>)}</ul></>;
}
function Academia() {
  const [open, setOpen] = useState<any>();
  const [plans, setPlans] = useState<any[]>([]); const [list, setList] = useState<any[]>([]);
  const [plan, setPlan] = useState(''); const [erro, setErro] = useState('');
  const load = async () => { setPlans(await api('/planos')); setList(await api('/contatos')); };
  const act = (p: () => Promise<unknown>) => { setErro(''); p().then(load).catch((x) => setErro(x.message)); };
  useEffect(() => { act(async () => {}); }, []);
  const planId = plan || plans[0]?.id;
  return <><Painel /><Financeiro /><Agente /><h2>Planos</h2>
    <ul>{plans.map((p) => <li key={p.id}>{p.name}: {(p.priceCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por {p.durationMonths} mês(es)</li>)}</ul>
    <Form button="Criar plano" fields={[['name', 'Nome do plano'], ['price', 'Preço (R$)', 'number'], ['months', 'Duração em meses', 'number']]}
      send={async (v) => { await api('/planos', { name: v.name, priceCents: Math.round(Number(v.price) * 100), durationMonths: Number(v.months) }); await load(); }} />
    <h2>Leads e alunos</h2>
    <Form button="Adicionar contato" fields={[['name', 'Nome'], ['phone', 'Telefone com DDD', 'tel']]} send={async (v) => { await api('/contatos', v); await load(); }} />
    <label>Plano usado para matricular<select value={planId} onChange={(e) => setPlan(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {erro && <p role="alert">{erro}</p>}
    {!list.length && <p>Nenhum contato ainda. Adicione o primeiro acima.</p>}
    <ul>{list.map((c) => <li key={c.id}><b>{c.name}</b> ({c.phone}): {c.situacao.replace('_', '-').toLowerCase()}{' '}
      <button disabled={!planId} onClick={() => act(() => api(`/contatos/${c.id}/matricula`, { planId }))}>{c.situacao === 'LEAD' ? 'Matricular' : 'Renovar'}</button>{' '}
      {(c.situacao === 'ATIVO' || c.situacao === 'INATIVO') && <button onClick={() => act(() => api(`/contatos/${c.id}/cancelar`, {}))}>Cancelar matrícula</button>} <button onClick={() => setOpen(c)}>Conversa</button></li>)}</ul>
    {open && <Conversa key={open.id} id={open.id} name={open.name} />}
    <Privacidade contatos={list} reload={() => act(async () => {})} /></>;
}
function App() {
  const [me, setMe] = useState<any>();
  if (!me) return <main><h1>GymConnect AI</h1><Form button="Entrar" fields={[['email', 'E-mail', 'email'], ['password', 'Senha', 'password']]}
    send={async (v) => { token = (await api('/auth/login', v)).accessToken; setMe(await api('/me')); }} /></main>;
  return <main className="painel"><h1>{me.tenant.name}</h1><p>{me.email} <button onClick={async () => { await api('/auth/logout', {}); token = ''; setMe(undefined); }}>Sair</button></p>
    {me.role === 'SUPER_ADMIN' ? <Plataforma /> : <Academia />}</main>;
}
createRoot(document.getElementById('root')!).render(<App />);
