import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Me = { email: string; tenant: { name: string } };
function App() {
  const [me, setMe] = useState<Me>(); const [erro, setErro] = useState(''); const [busy, setBusy] = useState(false);
  async function entrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErro('');
    try {
      const body = JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)));
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const d = await r.json(); if (!r.ok) throw new Error(d.erro);
      const m = await fetch('/api/me', { headers: { Authorization: `Bearer ${d.accessToken}` } });
      if (!m.ok) throw new Error('Não foi possível carregar sua conta');
      setMe(await m.json());
    } catch (x) { setErro(x instanceof Error ? x.message : 'Falha de conexão'); } finally { setBusy(false); }
  }
  async function sair() { await fetch('/api/auth/logout', { method: 'POST' }); setMe(undefined); }
  if (me) return <main><h1>{me.tenant.name}</h1><p>Conectado como {me.email}</p><button onClick={sair}>Sair</button></main>;
  return <main><h1>GymConnect AI</h1><p>Entre para gerenciar sua academia.</p>
    <form onSubmit={entrar}>
      <label>E-mail<input name="email" type="email" required autoComplete="username" /></label>
      <label>Senha<input name="password" type="password" required autoComplete="current-password" /></label>
      {erro && <p role="alert">{erro}</p>}
      <button disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
    </form></main>;
}
createRoot(document.getElementById('root')!).render(<App />);
