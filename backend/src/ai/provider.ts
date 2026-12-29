export type Turn = { role: 'user' | 'assistant'; content: string };

/** Sem AI_API_KEY roda em modo de teste, identificado na própria resposta. */
export async function generate(system: string, turns: Turn[], demo: string): Promise<string> {
  const key = process.env.AI_API_KEY;
  if (!key) return `[MODO DE TESTE, sem IA] ${demo}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.AI_MODEL ?? 'claude-haiku-5-5', max_tokens: 1000, system, messages: turns }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`IA ${r.status}`);
  const d = (await r.json()) as { content: { type: string; text?: string }[] };
  return d.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

/** Todo valor em R$ da resposta precisa existir no cadastro. */
export function pricesAreKnown(reply: string, source: string) {
  const values = (t: string) => [...t.matchAll(/R\$\s*(\d[\d.]*(,\d{1,2})?)/g)].map((m) => Number(m[1]!.replace(/\.(?=\d{3})/g, '').replace(/\.$/, '').replace(',', '.')));
  const known = new Set(values(source));
  return values(reply).every((v) => known.has(v));
}
