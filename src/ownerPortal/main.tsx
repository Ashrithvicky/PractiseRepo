import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Building2, ChevronDown, LogOut, ShieldCheck, Users } from 'lucide-react';
import '../index.css';

interface Organization {
  id: number;
  name: string;
  superadmins: { id: number; name: string }[];
  admins: { id: number; name: string; clientCount: number }[];
}

const apiBase = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { ...init, cache: 'no-store' });
  if (!response.ok) {
    const body: { error?: string } = await response.json();
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function OwnerPortal() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    let issuedToken: string | null = null;
    try {
      const session = await request<{ token: string; user: { role: string } }>('/auth/sign-in', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      issuedToken = session.token;
      if (session.user.role !== 'platformowner') throw new Error('This portal requires a product-owner account.');
      const data = await request<Organization[]>('/platform/organizations', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      setOrganizations(data);
      setToken(session.token);
      setPassword('');
    } catch (caught) {
      let message = caught instanceof Error ? caught.message : 'Unable to sign in.';
      if (issuedToken) {
        try {
          await request<void>('/auth/sign-out', { method: 'POST', headers: { Authorization: `Bearer ${issuedToken}` } });
        } catch {
          message += ' The issued session could not be revoked; contact an administrator.';
        }
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      await request<void>('/auth/sign-out', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    } catch {
      setError('Sign-out could not revoke the server session. Contact an administrator.');
    } finally {
      setToken(null);
      setOrganizations([]);
      setBusy(false);
    }
  }

  return (
    <div className="staydesk-night min-h-screen min-h-[100svh] px-4 py-8 text-slate-100 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">StayDesk</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">Product owner</h1>
          </div>
          {token && <button type="button" onClick={signOut} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"><LogOut size={16} /> Sign out</button>}
        </header>
        {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/40 bg-rose-950/50 p-4 text-sm text-rose-100">{error}</p>}
        {!token ? (
          <main className="staydesk-glass mx-auto mt-8 max-w-md rounded-3xl p-6 shadow-2xl sm:mt-12">
            <ShieldCheck className="text-sky-300" size={30} aria-hidden="true" />
            <h2 className="mt-4 text-xl font-bold">Sign in to your workspace</h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">This separate workspace is for the StayDesk product owner.</p>
            <form onSubmit={signIn} className="mt-6 grid gap-4">
              <label className="grid gap-2 text-sm font-semibold">Email
                <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-12 rounded-xl border border-white/20 bg-slate-900 px-4 text-base text-white focus:outline focus:outline-2 focus:outline-sky-300" />
              </label>
              <label className="grid gap-2 text-sm font-semibold">Password
                <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-12 rounded-xl border border-white/20 bg-slate-900 px-4 text-base text-white focus:outline focus:outline-2 focus:outline-sky-300" />
              </label>
              <button disabled={busy} className="min-h-12 rounded-xl bg-brand-600 px-4 font-bold text-white hover:bg-brand-700 disabled:opacity-50">{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
          </main>
        ) : (
          <main className="mt-8 space-y-6">
            <div className="staydesk-panel rounded-3xl p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">Overview</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">Your PG organizations</h2>
              <p className="mt-2 text-sm text-slate-300">View organization teams and active resident-record counts. Client details are not shown here.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Summary label="Organizations" value={organizations.length} />
              <Summary label="Super admins" value={organizations.reduce((n, o) => n + o.superadmins.length, 0)} />
              <Summary label="Admins" value={organizations.reduce((n, o) => n + o.admins.length, 0)} />
            </div>
            <p className="rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">Subscription prices, offers, payment status and per-PG infrastructure costs are not available yet. Organization deletion is not implemented.</p>
            {organizations.length === 0 && <p className="rounded-2xl border border-white/10 p-5 text-slate-300">No organizations have been assigned yet.</p>}
            <div className="space-y-3">
              {organizations.map((org) => (
                <details key={org.id} className="staydesk-glass group rounded-2xl p-5">
                  <summary className="flex cursor-pointer list-none items-center gap-3 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">
                    <Building2 className="text-sky-300" size={20} aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words">{org.name}</span>
                    <span className="text-sm font-normal text-slate-300">{org.admins.length} admins</span>
                    <ChevronDown className="transition group-open:rotate-180" size={18} aria-hidden="true" />
                  </summary>
                  <div className="mt-5 space-y-4 border-l border-white/15 pl-5">
                    <div><h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Super admins</h3>
                      {org.superadmins.length ? org.superadmins.map((person) => <p key={person.id} className="mt-2 text-sm">{person.name}</p>) : <p className="mt-2 text-sm text-slate-400">None assigned</p>}</div>
                    <div><h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Admins</h3>
                      {org.admins.length ? org.admins.map((admin) => <div key={admin.id} className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-slate-900/70 p-3 text-sm"><span>{admin.name}</span><span className="inline-flex items-center gap-1 text-slate-300"><Users size={15} aria-hidden="true" /> {admin.clientCount} active residents</span></div>) : <p className="mt-2 text-sm text-slate-400">None assigned</p>}</div>
                  </div>
                </details>
              ))}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="staydesk-glass rounded-2xl p-5"><p className="text-sm text-slate-300">{label}</p><p className="mt-2 text-3xl font-bold tabular-nums text-teal-100">{value}</p></div>;
}

createRoot(document.getElementById('root')!).render(<OwnerPortal />);
