import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, Lock, Mail, User } from 'lucide-react';
import { apiRequest, setStoredToken } from '../lib/api';
import type { UserProfile } from '../types';
import { WavoraDrawnLogo, YumeWordmark } from './BrandMark';

export function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [stageName, setStageName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiRequest<{
          pendingApproval?: boolean;
          message?: string;
          token?: string;
          user?: UserProfile;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, stageName, email, password }),
        });
        if (res.pendingApproval || !res.token || !res.user) {
          setName('');
          setStageName('');
          setPassword('');
          setMode('login');
          setNotice(
            res.message ||
              'Application submitted! You can sign in once an administrator approves your account.',
          );
          return;
        }
        setStoredToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to your dashboard.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full flex flex-col justify-between p-3 sm:p-6 lg:p-8 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {/* Top pill header matching theme reference */}
      <header className="w-full max-w-[1360px] mx-auto yume-topbar rounded-[22px] sm:rounded-full px-4 sm:px-7 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <YumeWordmark />
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-xs font-medium text-[#a198ac]">
            Free Artist Distribution Studio
          </span>
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError('');
            }}
            className="yume-cta rounded-full px-4 sm:px-5 min-h-[42px] sm:min-h-0 sm:py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {mode === 'login' ? 'Create Free Account' : 'Sign In'}
          </button>
        </div>
      </header>

      {/* Main split showcase matching reference composition */}
      <main className="w-full max-w-[1360px] mx-auto my-5 lg:my-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left editorial hero (below Sign In on mobile) */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="order-2 lg:order-1 lg:col-span-6 space-y-6"
        >
          <h1 className="font-display font-extrabold text-[clamp(2.5rem,5.2vw,4.6rem)] leading-[0.98] tracking-[-0.03em] text-[#e4dfe9] [text-wrap:balance]">
            Drop it like a secret everyone hears
          </h1>
          <p className="max-w-lg text-base sm:text-lg text-[#a198ac] leading-relaxed">
            Deliver your singles, EPs, and albums on the Free plan, track royalty statements in INR and USD, and manage your catalogue from one calm studio.
          </p>

          {/* Calm Free Plan overview card matching attached Wavora Live program card */}
          <div className="yume-card rounded-[28px] p-5 sm:p-6 max-w-md space-y-5">
            <div className="aspect-[16/7] w-full rounded-2xl bg-[#13111a]/80 border border-white/8 flex items-center justify-center overflow-hidden px-4">
              <WavoraDrawnLogo className="w-full h-full max-w-[320px]" />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#c4d1ca]">
                  Selective Free Program
                </span>
                <span className="text-xs font-mono font-semibold text-[#cfa7b8]">wavora.live</span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-display text-3xl font-extrabold text-[#c4d1ca] font-tabular">₹0</span>
                <span className="text-xs font-semibold tracking-wider text-[#a198ac]">/ FOREVER</span>
              </div>

              <ul className="space-y-2 text-xs sm:text-sm text-[#e4dfe9]/90">
                {[
                  '70% royalties to artist',
                  '10-day release time',
                  'No hidden setup fees',
                  'Spotify, Apple Music, YouTube & Amazon Music',
                  'Workspace Dashboard',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="mt-0.5 w-4 h-4 rounded-md bg-[#c4d1ca]/15 border border-[#c4d1ca]/30 flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5 text-[#c4d1ca]" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </motion.div>

        {/* Right glass auth card (at top on mobile) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="order-1 lg:order-2 lg:col-span-6 w-full max-w-lg mx-auto lg:ml-auto"
        >
          <div className="yume-panel rounded-[26px] sm:rounded-[32px] p-5 sm:p-8">
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#14121b]/70 border border-white/10 mb-5 sm:mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 min-h-[44px] py-2.5 text-sm font-semibold rounded-xl transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#cfa7b8] text-[#16141d] shadow-md'
                    : 'text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className={`flex-1 min-h-[44px] py-2.5 text-sm font-semibold rounded-xl transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[#cfa7b8] text-[#16141d] shadow-md'
                    : 'text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                Apply Free Tier
              </button>
            </div>

            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold text-[#e4dfe9]">
                {mode === 'login' ? 'Welcome back' : 'Apply for Free Tier'}
              </h2>
              <p className="mt-1 text-sm text-[#a198ac]">
                {mode === 'login'
                  ? 'Sign in with your artist or administrator account.'
                  : 'Selective Free Program — ₹0 / forever, 70% royalties to artist, 10-day release time.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">Full Legal Name</span>
                    <div className="relative mt-1.5">
                      <User className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Aarav Mehta"
                        className="w-full yume-input rounded-2xl pl-10 pr-4 py-3 text-sm"
                      />
                    </div>
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">Artist / Stage Name</span>
                    <input
                      type="text"
                      required
                      value={stageName}
                      onChange={(e) => setStageName(e.target.value)}
                      placeholder="Velvet Dusk"
                      className="mt-1.5 w-full yume-input rounded-2xl px-4 py-3 text-sm"
                    />
                  </label>
                </div>
              )}

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Email Address</span>
                <div className="relative mt-1.5">
                  <Mail className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={mode === 'login' ? 'text' : 'email'}
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.fm"
                    className="w-full yume-input rounded-2xl pl-10 pr-4 py-3 text-sm"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Password</span>
                <div className="relative mt-1.5">
                  <Lock className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={mode === 'signup' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                    className="w-full yume-input rounded-2xl pl-10 pr-4 py-3 text-sm"
                  />
                </div>
              </label>

              {notice && (
                <div className="rounded-2xl bg-[#c4d1ca]/14 border border-[#c4d1ca]/35 px-4 py-3 text-xs font-medium text-[#c4d1ca]">
                  {notice}
                </div>
              )}

              {error && (
                <div className="rounded-2xl bg-[#d49a9e]/14 border border-[#d49a9e]/35 px-4 py-3 text-xs font-medium text-[#dfb0b3]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full yume-cta rounded-full min-h-[48px] py-3.5 px-6 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-65 cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Connecting Dashboard...'
                    : mode === 'login'
                      ? 'Access Dashboard'
                      : 'Apply for Free Tier'}
                </span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </motion.div>
      </main>

      {/* Palette footer nod */}
      <footer className="w-full max-w-[1360px] mx-auto text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#a198ac]/75 py-2">
        <span>WAVORA LIVE · Free Plan (₹0 / Forever) · 70% Royalties</span>
        <span>10-Day Release Time · wavora.live</span>
      </footer>
    </div>
  );
}
