import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { data, type LocalSession } from '@/lib/data';
import type { Profile, Driver } from '@/lib/types';

interface AuthState {
  session: LocalSession | null;
  profile: Profile | null;
  driver: Driver | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ session: null, profile: null, driver: null, loading: true, refreshProfile: async () => {}, signOut: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<LocalSession | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [driver, setDriver] = useState<Driver | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) { setProfile(null); setDriver(null); return; }
    const { data: prof } = await data.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    setProfile(prof as Profile | null);
    if (prof?.role === 'driver') {
      const { data: drv } = await data.from('drivers').select('*').eq('user_id', session.user.id).maybeSingle();
      setDriver(drv as Driver | null);
    } else {
      setDriver(null);
    }
  }, [session]);

  useEffect(() => {
    data.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = data.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) { refreshProfile(); } else { setProfile(null); setDriver(null); }
  }, [session, refreshProfile]);

  const signOut = useCallback(async () => {
    await data.auth.signOut();
    setSession(null); setProfile(null); setDriver(null);
  }, []);

  return <Ctx.Provider value={{ session, profile, driver, loading, refreshProfile, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth() { return useContext(Ctx); }
