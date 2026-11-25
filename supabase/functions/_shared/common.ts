import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

/** Where people come from: the website (and the admin portal on it), plus local development. */
const ORIGINS = ['https://exploredearborn.com', 'https://www.exploredearborn.com', 'http://localhost:4173', 'http://localhost:5173', 'http://127.0.0.1:8080'];

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
}

/** The service-role client: these functions are the only writers of promotions besides admins. */
export function serviceClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
}

export const SITE = () => Deno.env.get('SITE_URL') ?? 'https://exploredearborn.com';

/** YYYY-MM-DD in Dearborn. */
export const detroitDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** How many events of a kind can be promoted at the same time (Spotlight: one per position). */
export const CAPACITY: Record<string, number> = { featured: 3, boost: 6, spot: 1 };
