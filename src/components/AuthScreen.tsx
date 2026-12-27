import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, KeyRound, Lock, Mail, RefreshCw, User } from 'lucide-react';
import { apiRequest, setStoredToken } from '../lib/api';
import { signInWithGoogleDrive } from '../lib/googleDrive';
import type { UserProfile } from '../types';
import { WavoraDrawnLogo, YumeWordmark } from './BrandMark';
import { OfflineIndicator, PWAInstallButton } from './PWAControls';

type AuthMode = 'login' | 'signup' | 'forgot';

interface OtpChallengeState {
  purpose: 'register' | 'forgot-password';
  challengeToken: string;
  maskedEmail: string;
}

export function AuthScreen({
  onAuthenticated,
  onOpenAppDownload,
}: {
  onAuthenticated: (user: UserProfile) => void;
  onOpenAppDownload?: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [stageName, setStageName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Forgot-password new password fields
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Shared Email OTP state (used ONLY for Signup / New Application and Forgot Password)
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  function clearOtpState() {
    setOtpChallenge(null);
    setOtpCode('');
    setResendCooldown(0);
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    clearOtpState();
    setError('');
    setNotice('');
    if (next !== 'forgot') {
      setNewPassword('');
      setConfirmNewPassword('');
    }
  }

  async function handleResendOtp() {
    if (!otpChallenge || resendCooldown > 0 || resendingOtp) return;
    setError('');
    setNotice('');
    setResendingOtp(true);
    try {
      const endpoint =
        otpChallenge.purpose === 'register'
          ? '/api/auth/register/resend-otp'
          : '/api/auth/forgot-password/resend-otp';
      const res = await apiRequest<{
        otpRequired: boolean;
        challengeToken: string;
        maskedEmail: string;
        resendCooldownSeconds?: number;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ challengeToken: otpChallenge.challengeToken }),
      });
      setOtpChallenge({
        purpose: otpChallenge.purpose,
        challengeToken: res.challengeToken,
        maskedEmail: res.maskedEmail,
      });
      setOtpCode('');
      setResendCooldown(res.resendCooldownSeconds ?? 30);
      setNotice(`A fresh 6-digit OTP has been sent to ${res.maskedEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend OTP.');
    } finally {
      setResendingOtp(false);
    }
  }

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
        return;
      }

      if (mode === 'signup') {
        if (otpChallenge?.purpose === 'register') {
          const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
          if (cleanOtp.length !== 6) {
            setError('Please enter the 6-digit verification OTP sent to your email.');
            return;
          }
          const res = await apiRequest<{
            pendingApproval?: boolean;
            message?: string;
          }>('/api/auth/register/verify-otp', {
            method: 'POST',
            body: JSON.stringify({
              challengeToken: otpChallenge.challengeToken,
              otp: cleanOtp,
            }),
          });
          setName('');
          setStageName('');
          setPassword('');
          clearOtpState();
          setMode('login');
          setNotice(
            res.message ||
              'Email verified & application submitted! You can sign in once an administrator approves your account.',
          );
          return;
        }

        const res = await apiRequest<{
          otpRequired?: boolean;
          challengeToken?: string;
          maskedEmail?: string;
          resendCooldownSeconds?: number;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, stageName, email, password }),
        });
        if (res.otpRequired && res.challengeToken) {
          const masked = res.maskedEmail || email.trim();
          setOtpChallenge({
            purpose: 'register',
            challengeToken: res.challengeToken,
            maskedEmail: masked,
          });
          setOtpCode('');
          setResendCooldown(res.resendCooldownSeconds ?? 30);
          setNotice(`We sent a 6-digit verification OTP to ${masked}.`);
        }
        return;
      }

      // Forgot Password flow
      if (otpChallenge?.purpose === 'forgot-password') {
        const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
        if (cleanOtp.length !== 6) {
          setError('Please enter the 6-digit OTP sent to your email.');
          return;
        }
        if (newPassword.length < 6) {
          setError('New password must be at least 6 characters.');
          return;
        }
        if (newPassword !== confirmNewPassword) {
          setError('New password and confirmation do not match.');
          return;
        }

        const res = await apiRequest<{ ok: boolean; message?: string }>(
          '/api/auth/forgot-password/verify-reset',
          {
            method: 'POST',
            body: JSON.stringify({
              challengeToken: otpChallenge.challengeToken,
              otp: cleanOtp,
              newPassword,
            }),
          },
        );
        setPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        clearOtpState();
        setMode('login');
        setNotice(res.message || 'Password updated! You can now sign in with your new password.');
        return;
      }

      const res = await apiRequest<{
        otpRequired?: boolean;
        challengeToken?: string;
        maskedEmail?: string;
        resendCooldownSeconds?: number;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.otpRequired && res.challengeToken) {
        const masked = res.maskedEmail || email.trim();
        setOtpChallenge({
          purpose: 'forgot-password',
          challengeToken: res.challengeToken,
          maskedEmail: masked,
        });
        setOtpCode('');
        setNewPassword('');
        setConfirmNewPassword('');
        setResendCooldown(res.resendCooldownSeconds ?? 30);
        setNotice(`Password reset OTP sent to ${masked}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to your dashboard.');
    } finally {
      setLoading(false);
    }
  }

  const isOtpStep =
    (mode === 'signup' && otpChallenge?.purpose === 'register') ||
    (mode === 'forgot' && otpChallenge?.purpose === 'forgot-password');

  const cardHeading =
    mode === 'login'
      ? 'Welcome back'
      : mode === 'signup'
        ? isOtpStep
          ? 'Verify Application Email'
          : 'Apply for Free Tier'
        : isOtpStep
          ? 'Verify OTP & Reset Password'
          : 'Reset your password';

  const cardSubheading =
    mode === 'login'
      ? 'Sign in with your artist or administrator account.'
      : mode === 'signup'
        ? isOtpStep
          ? `Enter the 6-digit verification OTP sent to ${otpChallenge?.maskedEmail} to submit your application.`
          : 'Selective Free Program — ₹0 / forever, 70% royalties to artist, 10-day release time.'
        : isOtpStep
          ? `Enter the 6-digit code sent to ${otpChallenge?.maskedEmail} and set a new password.`
          : 'Enter your registered email address to receive a 6-digit password reset OTP.';

  const submitLabel = loading
    ? mode === 'login'
      ? 'Connecting Dashboard...'
      : mode === 'signup'
        ? isOtpStep
          ? 'Verifying & Submitting...'
          : 'Sending Verification OTP...'
        : isOtpStep
          ? 'Resetting Password...'
          : 'Sending Reset OTP...'
    : mode === 'login'
      ? 'Access Dashboard'
      : mode === 'signup'
        ? isOtpStep
          ? 'Verify OTP & Submit Application'
          : 'Send Verification OTP'
        : isOtpStep
          ? 'Verify OTP & Update Password'
          : 'Send Reset OTP';

  return (
    <div className="min-h-[100dvh] w-full flex flex-col justify-between p-3 sm:p-6 lg:p-8 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {/* Top pill header matching theme reference */}
      <header className="w-full max-w-[1360px] mx-auto yume-topbar rounded-[22px] sm:rounded-full px-4 sm:px-7 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <YumeWordmark />
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden sm:inline text-xs font-medium text-[#a198ac]">
            Free Artist Distribution Studio
          </span>
          <PWAInstallButton variant="auth" />
          <button
            type="button"
            onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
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
                onClick={() => switchMode('login')}
                className={`flex-1 min-h-[44px] py-2.5 text-sm font-semibold rounded-xl transition-all cursor-pointer ${
                  mode === 'login' || mode === 'forgot'
                    ? 'bg-[#cfa7b8] text-[#16141d] shadow-md'
                    : 'text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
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
              <h2 className="font-display text-2xl font-bold text-[#e4dfe9]">{cardHeading}</h2>
              <p className="mt-1 text-sm text-[#a198ac]">{cardSubheading}</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {isOtpStep ? (
                <div className="space-y-4">
                  <label className="block">
                    <span className="text-xs font-medium text-[#a198ac]">6-Digit Email OTP</span>
                    <div className="relative mt-1.5">
                      <KeyRound className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="one-time-code"
                        autoFocus
                        required
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-full yume-input rounded-2xl pl-10 pr-4 py-3.5 text-center font-mono text-xl font-bold tracking-[0.42em] text-[#e4dfe9]"
                      />
                    </div>
                  </label>

                  {mode === 'forgot' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block">
                        <span className="text-xs font-medium text-[#a198ac]">New Password</span>
                        <div className="relative mt-1.5">
                          <Lock className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Min 6 characters"
                            className="w-full yume-input rounded-2xl pl-10 pr-4 py-3 text-sm"
                          />
                        </div>
                      </label>
                      <label className="block">
                        <span className="text-xs font-medium text-[#a198ac]">Confirm Password</span>
                        <div className="relative mt-1.5">
                          <Lock className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            placeholder="Repeat password"
                            className="w-full yume-input rounded-2xl pl-10 pr-4 py-3 text-sm"
                          />
                        </div>
                      </label>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        clearOtpState();
                        setError('');
                        setNotice('');
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 text-[#a198ac] hover:text-[#e4dfe9] font-medium cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{mode === 'signup' ? 'Edit details' : 'Change email'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={resendCooldown > 0 || resendingOtp}
                      onClick={handleResendOtp}
                      className="min-h-[38px] inline-flex items-center gap-1.5 text-[#cfa7b8] hover:text-[#e4dfe9] font-semibold disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${resendingOtp ? 'animate-spin' : ''}`} />
                      <span>
                        {resendingOtp
                          ? 'Sending...'
                          : resendCooldown > 0
                            ? `Resend OTP in ${resendCooldown}s`
                            : 'Resend OTP'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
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

                  {mode !== 'forgot' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="auth-password-input" className="text-xs font-medium text-[#a198ac]">
                          Password
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => switchMode('forgot')}
                            className="text-xs font-semibold text-[#cfa7b8] hover:text-[#e4dfe9] transition-colors cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#a198ac]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="auth-password-input"
                          type="password"
                          required
                          minLength={mode === 'signup' ? 6 : 1}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                          className="w-full yume-input rounded-2xl pl-10 pr-4 py-3 text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {mode === 'forgot' && (
                    <div className="flex justify-start">
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-medium text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to Sign In</span>
                      </button>
                    </div>
                  )}
                </>
              )}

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
                <span>{submitLabel}</span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            <div className="mt-5 pt-5 border-t border-white/10 text-center">
              <button
                type="button"
                onClick={async () => {
                  setError('');
                  setLoading(true);
                  try {
                    const result = await signInWithGoogleDrive();
                    const googleEmail = result.user.email || 'artist@wavora.live';
                    const googleName = result.user.displayName || googleEmail.split('@')[0];
                    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/google', {
                      method: 'POST',
                      body: JSON.stringify({ email: googleEmail, name: googleName }),
                    });
                    setStoredToken(res.token);
                    onAuthenticated(res.user);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Google sign-in failed.');
                  } finally {
                    setLoading(false);
                  }
                }}
                className="w-full min-h-[46px] rounded-full bg-white hover:bg-[#f2efe9] text-[#16141d] font-semibold text-xs sm:text-sm flex items-center justify-center gap-3 transition-all cursor-pointer shadow-md"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.13 0-5.78-2.11-6.73-4.96H1.15v3.15C3.15 21.32 7.22 24 12 24z"/>
                  <path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.39-1.49-.39-2.24s.14-1.52.39-2.24V6.61H1.15C.42 8.09 0 9.77 0 12s.42 3.91 1.15 5.39l4.12-3.15z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.22 0 3.15 2.68 1.15 6.61l4.12 3.15c.95-2.85 3.6-4.96 6.73-4.96z"/>
                </svg>
                <span>Sign in with Google (Drive Cover Art Sync)</span>
              </button>
            </div>
          </div>
        </motion.div>
      </main>

      {/* Palette footer nod */}
      <footer className="w-full max-w-[1360px] mx-auto text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#a198ac]/75 py-2">
        <span>WAVORA LIVE · Free Plan (₹0 / Forever) · 70% Royalties</span>
        <div className="flex items-center gap-3">
          <a
            href="/app"
            onClick={(e) => {
              if (onOpenAppDownload) {
                e.preventDefault();
                onOpenAppDownload();
              }
            }}
            className="text-[#c4d1ca] hover:underline font-semibold"
          >
            Download App (/app)
          </a>
          <span>·</span>
          <span>10-Day Release Time · wavora.live</span>
        </div>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
