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
  return <><h2>Academias</h2><ul>{list.map((t) => <li key={t.id}>{t.name}</li>)}</ul>
    <Form button="Criar academia" fields={[['name', 'Nome da academia'], ['adminEmail', 'E-mail do administrador', 'email'], ['adminPassword', 'Senha (12 ou mais caracteres)', 'password']]}
      send={async (v) => { await api('/platform/academias', v); await load(); }} /></>;
}
function Academia() {
  const [plans, setPlans] = useState<any[]>([]); const [list, setList] = useState<any[]>([]);
  const [plan, setPlan] = useState(''); const [erro, setErro] = useState('');
  const load = async () => { setPlans(await api('/planos')); setList(await api('/contatos')); };
  const act = (p: () => Promise<unknown>) => { setErro(''); p().then(load).catch((x) => setErro(x.message)); };
  useEffect(() => { act(async () => {}); }, []);
  const planId = plan || plans[0]?.id;
  return <><h2>Planos</h2>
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
      {(c.situacao === 'ATIVO' || c.situacao === 'INATIVO') && <button onClick={() => act(() => api(`/contatos/${c.id}/cancelar`, {}))}>Cancelar matrícula</button>}</li>)}</ul></>;
}
function App() {
  const [me, setMe] = useState<any>();
  if (!me) return <main><h1>GymConnect AI</h1><Form button="Entrar" fields={[['email', 'E-mail', 'email'], ['password', 'Senha', 'password']]}
    send={async (v) => { token = (await api('/auth/login', v)).accessToken; setMe(await api('/me')); }} /></main>;
  return <main className="painel"><h1>{me.tenant.name}</h1><p>{me.email} <button onClick={async () => { await api('/auth/logout', {}); token = ''; setMe(undefined); }}>Sair</button></p>
    {me.role === 'SUPER_ADMIN' ? <Plataforma /> : <Academia />}</main>;
}
createRoot(document.getElementById('root')!).render(<App />);
