import { useState, type FormEvent, type ReactNode } from 'react';
import { Lock } from 'lucide-react';

// A light gate for a static site: it keeps casual visitors out, but it is not real security.
// The listings file and the code are still public. Default login is admin / admin; set the
// ADMIN_PASSWORD repository secret to change the password (only its hash goes into the site).
const DEFAULT_HASH = '553666bde069ea1372adc28bf1ad3a6e497bd536b0e66839dd9c61a8f4e729ba'; // sha256("eldf:admin:admin")
const ADMIN_HASH = ((import.meta.env.VITE_ADMIN_HASH as string | undefined) || DEFAULT_HASH).toLowerCase();
const KEY = 'eldf-auth';

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function isAuthed() {
  try { return localStorage.getItem(KEY) === ADMIN_HASH; } catch { return false; }
}

export function logout() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  location.reload();
}

export function LoginGate({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(isAuthed);
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  if (ok) return <>{children}</>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!crypto?.subtle) { setErr('This browser blocks secure login here. Open the site over https.'); return; }
    const h = await sha256(`eldf:${user.trim().toLowerCase()}:${pass}`);
    if (h === ADMIN_HASH) {
      try { localStorage.setItem(KEY, h); } catch { /* stays logged in for this tab only */ }
      setOk(true);
    } else setErr('Wrong username or password.');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal text-sm font-bold text-on-accent">ET</div>
          <div>
            <div className="font-semibold text-slate-900">Ethiopia Laptop Deal Hunter</div>
            <div className="text-xs text-slate-500">Sign in to continue</div>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="u">Username</label>
          <input id="u" className="input" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="p">Password</label>
          <input id="p" className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </div>
        {err && <div className="text-sm text-rose-600">{err}</div>}
        <button className="btn btn-primary w-full justify-center" type="submit"><Lock className="h-4 w-4" /> Sign in</button>
      </form>
    </div>
  );
}
