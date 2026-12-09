import { useState } from 'react';
import { AlertCircle, LogIn, ShieldCheck, Truck } from 'lucide-react';
import { data, DEMO_ADMIN_EMAIL, DEMO_DRIVER_PHONE, DEMO_PASSWORD } from '@/lib/data';
import { Button, Input } from '@/components/ui';
import type { Role } from '@/lib/types';

export function AuthScreen() {
  const [role, setRole] = useState<Role>('admin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState(DEMO_ADMIN_EMAIL);
  const [phone, setPhone] = useState(DEMO_DRIVER_PHONE);
  const [password, setPassword] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const emailForLogin = role === 'admin' ? email : `${phone}@driver.local`;
      const { error: signInError } = await data.auth.signInWithPassword({ email: emailForLogin, password });
      if (signInError) throw signInError;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <img src="/kingdomride.jpg" alt="Kingdomride" className="mx-auto mb-3 h-16 w-64 object-contain" />
          <h1 className="text-2xl font-bold text-slate-900">Kingdomride</h1>
          <p className="mt-1 text-sm text-slate-500">Driver management & live tracking</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <RoleTab active={role === 'admin'} onClick={() => setRole('admin')} icon={<ShieldCheck size={16} />} label="Admin" />
            <RoleTab active={role === 'driver'} onClick={() => setRole('driver')} icon={<Truck size={16} />} label="Driver" />
          </div>

          <h2 className="mb-4 text-lg font-semibold text-slate-900">Sign in</h2>
          <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500">
            Demo {role} access: {role === 'admin' ? DEMO_ADMIN_EMAIL : DEMO_DRIVER_PHONE} / {DEMO_PASSWORD}. Data is saved only in this browser.
          </p>
          <form onSubmit={submit} className="space-y-3.5">
            {role === 'admin' ? (
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="admin@company.com" />
            ) : (
              <Input label="Phone number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder="+15550100" />
            )}
            <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="Your password" />

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              <LogIn size={17} />{loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-5 border-t border-slate-100 pt-4 text-center text-sm text-slate-500">
            Drivers can start a trip directly from the unique link sent with their booking.
          </p>
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">Local demo only · Not secure · Data stays in this browser</p>
      </div>
    </div>
  );
}

function RoleTab({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-all ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
      {icon}{label}
    </button>
  );
}
