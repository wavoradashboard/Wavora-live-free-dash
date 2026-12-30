import React, { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Building2,
  Database,
  Disc3,
  ExternalLink,
  Home,
  IndianRupee,
  LifeBuoy,
  Lightbulb,
  Link2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Share2,
  Shield,
  UploadCloud,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { AdminSuiteView } from './components/AdminSuiteView';
import { AppDownloadView } from './components/AppDownloadView';
import { ArtistDBView, LabelDBView, MemberPoolView } from './components/AdminDirectoryViews';
import { AuthScreen } from './components/AuthScreen';
import { YumeWordmark } from './components/BrandMark';
import { CatalogueView } from './components/CatalogueView';
import { HomeView } from './components/HomeView';
import { LoginWelcomeAnimation } from './components/LoginWelcomeAnimation';
import { ManageArtistsView } from './components/ManageArtistsView';
import { ManageLabelsView } from './components/ManageLabelsView';
import { NewReleaseWizard } from './components/NewReleaseWizard';
import { PearChatWorkspace, PearMark, PearQuickDrawer } from './components/PearAssistant';
import { PosterGeneratorModal } from './components/PosterGeneratorModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { ProfileModal } from './components/ProfileModal';
import { RevenueDetailsModal, RevenueView } from './components/RevenueView';
import { SpotifyMappingView } from './components/SpotifyMappingView';
import { SupportView } from './components/SupportView';
import { Modal, ToastNotice } from './components/ui';
import {
  ApiError,
  apiRequest,
  clearCachedSnapshots,
  getCachedSnapshot,
  getCachedUser,
  getStoredToken,
  setCachedSnapshot,
  setCachedUser,
  setStoredToken,
} from './lib/api';
import {
  DAILY_MUSIC_FACTS,
  OFFICIAL_SMARTLINK_URL,
  formatDate,
  severityClasses,
} from './lib/format';
import type {
  AppViewId,
  DashboardSnapshot,
  ReleaseRecord,
  UserProfile,
} from './types';

const EMPTY_SNAPSHOT: DashboardSnapshot = {
  users: [],
  releases: [],
  artists: [],
  labels: [],
  statements: [],
  payouts: [],
  tickets: [],
  oacRequests: [],
  spotifyMappings: [],
  broadcasts: [],
};

const VIEW_TITLES: Record<AppViewId, string> = {
  home: 'Your Studio',
  'new-release': 'New Release',
  artists: 'Manage Artists',
  labels: 'Manage Labels',
  catalogue: 'Music Catalogue',
  revenue: 'Revenue Reports',
  'spotify-mapping': 'Spotify Profile Mapping',
  pear: 'Pear AI',
  support: 'Help & Support',
  'admin-suite': 'Administration Suite',
  'admin-spotify-mapping': 'Spotify Mapping Queue',
  'member-pool': 'Member Pool',
  'artist-db': 'Artist DB',
  'label-db': 'Label DB',
};

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; error: Error | null }> {
  state: { hasError: boolean; error: Error | null } = { hasError: false, error: null };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Wavora UI error boundary caught:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#16141d] text-[#e4dfe9]">
          <div className="max-w-md w-full yume-card rounded-3xl p-6 text-center space-y-4 border border-[#dfb0b3]/30">
            <div className="w-12 h-12 rounded-2xl bg-[#dfb0b3]/20 flex items-center justify-center mx-auto text-[#dfb0b3] font-bold text-xl">
              !
            </div>
            <h2 className="font-display text-xl font-bold">Something went wrong</h2>
            <p className="text-xs text-[#a198ac] leading-relaxed">
              {this.state.error?.message || 'An unexpected rendering error occurred in the studio interface.'}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.clear();
                    sessionStorage.clear();
                  } catch {}
                  window.location.href = '/';
                }}
                className="yume-cta rounded-full px-6 py-2.5 text-xs font-bold cursor-pointer inline-flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                Reload Studio
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AppWrapper() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

function App() {
  const [isAppDownloadRoute, setIsAppDownloadRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname.replace(/\/+$/, '') === '/app';
  });
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [welcomeUser, setWelcomeUser] = useState<UserProfile | null>(null);
  const [impersonatedUser, setImpersonatedUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<AppViewId>('home');
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>(EMPTY_SNAPSHOT);
  const [hasSnapshotData, setHasSnapshotData] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [revenueModalOpen, setRevenueModalOpen] = useState(false);
  const [factOpen, setFactOpen] = useState(false);
  const [pearOpen, setPearOpen] = useState(false);
  const [posterRelease, setPosterRelease] = useState<ReleaseRecord | null>(null);
  const [editingRelease, setEditingRelease] = useState<ReleaseRecord | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showNotice = useCallback((type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAppDownloadRoute(window.location.pathname.replace(/\/+$/, '') === '/app');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Prevent background scrolling and handle Escape key when mobile menu drawer is open
  useEffect(() => {
    if (mobileMenuOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setMobileMenuOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = originalOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [mobileMenuOpen]);

  // Safe session check on boot (supports localStorage, sessionStorage, and HttpOnly cookie fallback)
  useEffect(() => {
    let active = true;
    const ACTIVE_VIEW_KEY = 'wavora_active_view';

    function resolveInitialView(user: UserProfile): AppViewId {
      try {
        const saved = sessionStorage.getItem(ACTIVE_VIEW_KEY) as AppViewId | null;
        if (saved && saved in VIEW_TITLES) {
          const isAdminView =
            saved === 'admin-suite' ||
            saved === 'admin-spotify-mapping' ||
            saved === 'member-pool' ||
            saved === 'artist-db' ||
            saved === 'label-db';
          if (!isAdminView || user.role === 'admin') {
            return saved;
          }
        }
      } catch {
        // ignore
      }
      return user.role === 'admin' ? 'admin-suite' : 'home';
    }

    async function fetchMeWithRetry(): Promise<{ user: UserProfile | null; token?: string }> {
      try {
        return await apiRequest<{ user: UserProfile | null; token?: string }>('/api/auth/me');
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          throw err;
        }
        await new Promise((r) => window.setTimeout(r, 450));
        return await apiRequest<{ user: UserProfile | null; token?: string }>('/api/auth/me');
      }
    }

    async function restore() {
      const token = getStoredToken();
      const cached = getCachedUser();
      if (token && cached && active) {
        setCurrentUser(cached);
        setActiveView(resolveInitialView(cached));
        setAuthReady(true);
      }

      try {
        const res = await fetchMeWithRetry();
        if (!active) return;
        if (res.user) {
          if (res.token) setStoredToken(res.token);
          setCachedUser(res.user);
          setCurrentUser(res.user);
          setActiveView((prev) => (cached ? prev : resolveInitialView(res.user!)));
        } else {
          setStoredToken(null);
          setCurrentUser(null);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setStoredToken(null);
          setCurrentUser(null);
        } else if (!token || !cached) {
          // No cached session to fall back on
        }
      } finally {
        if (active) setAuthReady(true);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, []);

  const snapshotReqIdRef = useRef(0);
  const lastSyncAtRef = useRef(0);

  const snapshotScopeKey = currentUser
    ? impersonatedUser
      ? `${currentUser.id}:as:${impersonatedUser.id}`
      : `${currentUser.id}:${currentUser.role}`
    : '';

  const refreshSnapshot = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!currentUser) return;
      const reqId = ++snapshotReqIdRef.current;
      const silent = Boolean(opts?.silent);
      setSnapshotError(null);
      if (!silent) {
        setLoadingSnapshot(true);
      }
      try {
        const query = impersonatedUser
          ? `?asUserId=${encodeURIComponent(impersonatedUser.id)}`
          : '';
        const data = await apiRequest<DashboardSnapshot>(`/api/snapshot${query}`);
        if (reqId !== snapshotReqIdRef.current) return;
        lastSyncAtRef.current = Date.now();
        setSnapshot(data);
        setHasSnapshotData(true);
        setSnapshotError(null);
        setCachedSnapshot(snapshotScopeKey, data);
        // Keep active profile in sync
        if (impersonatedUser) {
          const refreshedTarget = data.users.find((u) => u.id === impersonatedUser.id);
          if (refreshedTarget) setImpersonatedUser(refreshedTarget);
        } else {
          const refreshedMe = data.users.find((u) => u.id === currentUser.id);
          if (refreshedMe) {
            setCurrentUser(refreshedMe);
            setCachedUser(refreshedMe);
          }
        }
      } catch (err) {
        if (reqId !== snapshotReqIdRef.current) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setStoredToken(null);
          clearCachedSnapshots();
          setCurrentUser(null);
          setImpersonatedUser(null);
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to sync studio data.';
        setSnapshotError(msg);
        if (!silent) {
          showNotice('error', msg);
        }
      } finally {
        if (!silent && reqId === snapshotReqIdRef.current) {
          setLoadingSnapshot(false);
        }
      }
    },
    [currentUser?.id, impersonatedUser?.id, snapshotScopeKey, showNotice],
  );

  useEffect(() => {
    if (!currentUser) {
      setHasSnapshotData(false);
      setSnapshotError(null);
      return;
    }
    const cachedSnap = getCachedSnapshot(snapshotScopeKey);
    if (cachedSnap) {
      setSnapshot(cachedSnap);
      setHasSnapshotData(true);
      setLoadingSnapshot(false);
      void refreshSnapshot({ silent: true });
    } else {
      setSnapshot(EMPTY_SNAPSHOT);
      setHasSnapshotData(false);
      void refreshSnapshot();
    }
  }, [currentUser?.id, impersonatedUser?.id, snapshotScopeKey, refreshSnapshot]);

  // Keep user & admin data automatically synced when returning to tab or reconnecting online
  useEffect(() => {
    if (!currentUser) return;
    const syncIfStale = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastSyncAtRef.current < 8000) return;
      void refreshSnapshot({ silent: true });
    };
    window.addEventListener('focus', syncIfStale);
    window.addEventListener('online', syncIfStale);
    document.addEventListener('visibilitychange', syncIfStale);
    return () => {
      window.removeEventListener('focus', syncIfStale);
      window.removeEventListener('online', syncIfStale);
      document.removeEventListener('visibilitychange', syncIfStale);
    };
  }, [currentUser?.id, refreshSnapshot]);

  const effectiveUser = impersonatedUser || currentUser;

  const artistNav = useMemo(
    () => [
      { id: 'home' as AppViewId, label: 'Home Feed', icon: Home },
      { id: 'new-release' as AppViewId, label: 'New Release', icon: UploadCloud },
      { id: 'artists' as AppViewId, label: 'Manage Artists', icon: Users },
      { id: 'labels' as AppViewId, label: 'Manage Labels', icon: Building2 },
      { id: 'catalogue' as AppViewId, label: 'Music Catalogue', icon: Disc3 },
      { id: 'revenue' as AppViewId, label: 'Revenue Reports', icon: IndianRupee },
      { id: 'spotify-mapping' as AppViewId, label: 'Spotify Mapping', icon: Link2 },
      { id: 'support' as AppViewId, label: 'Help & Support', icon: LifeBuoy },
    ],
    [],
  );

  const adminNav = useMemo(
    () => [
      { id: 'admin-suite' as AppViewId, label: 'Administration Suite', icon: Shield },
      { id: 'admin-spotify-mapping' as AppViewId, label: 'Spotify Mappings', icon: Link2 },
      { id: 'member-pool' as AppViewId, label: 'Member Pool', icon: Users },
      { id: 'artist-db' as AppViewId, label: 'Artist DB', icon: Database },
      { id: 'label-db' as AppViewId, label: 'Label DB', icon: Building2 },
    ],
    [],
  );

  const dailyFact = useMemo(() => {
    const dayIndex = new Date().getDate() % DAILY_MUSIC_FACTS.length;
    return DAILY_MUSIC_FACTS[dayIndex];
  }, []);

  function navigateTo(view: AppViewId) {
    if (view !== 'new-release') {
      setEditingRelease(null);
    }
    setActiveView(view);
    setMobileMenuOpen(false);
    try {
      sessionStorage.setItem('wavora_active_view', view);
    } catch {
      // ignore
    }
    if (view !== 'new-release' && currentUser && Date.now() - lastSyncAtRef.current >= 4000) {
      void refreshSnapshot({ silent: true });
    }
  }

  function handleEditRejectedRelease(release: ReleaseRecord) {
    setEditingRelease(release);
    setActiveView('new-release');
    setMobileMenuOpen(false);
    try {
      sessionStorage.setItem('wavora_active_view', 'new-release');
    } catch {
      // ignore
    }
  }

  function handleImpersonate(user: UserProfile) {
    setImpersonatedUser(user);
    setActiveView('home');
    setMobileMenuOpen(false);
    showNotice('success', `Viewing dashboard as ${user.stageName}.`);
  }

  function handleBackToAdmin() {
    setImpersonatedUser(null);
    setActiveView('admin-suite');
    showNotice('success', 'Returned to Admin Console.');
  }

  function handleLogout() {
    void apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setStoredToken(null);
    setCachedUser(null);
    clearCachedSnapshots();
    try {
      sessionStorage.removeItem('wavora_active_view');
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setImpersonatedUser(null);
    setSnapshot(EMPTY_SNAPSHOT);
    setHasSnapshotData(false);
    setSnapshotError(null);
    setActiveView('home');
  }

  if (isAppDownloadRoute) {
    return (
      <AppDownloadView
        onOpenStudio={() => {
          if (typeof window !== 'undefined') {
            window.history.pushState({}, '', '/');
          }
          setIsAppDownloadRoute(false);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <YumeWordmark />
          <p className="text-sm text-[#a198ac]">Connecting Dashboard...</p>
        </div>
      </div>
    );
  }

  if (!currentUser || !effectiveUser) {
    return (
      <AuthScreen
        onOpenAppDownload={() => {
          if (typeof window !== 'undefined') {
            window.history.pushState({}, '', '/app');
          }
          setIsAppDownloadRoute(true);
        }}
        onAuthenticated={(user) => {
          setCachedUser(user);
          setCurrentUser(user);
          setWelcomeUser(user);
          const nextView: AppViewId = user.role === 'admin' ? 'admin-suite' : 'home';
          setActiveView(nextView);
          try {
            sessionStorage.setItem('wavora_active_view', nextView);
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  const showAdminLinks = currentUser.role === 'admin' && !impersonatedUser;

  const sidebarContent = (collapsed: boolean) => (
    <div className="h-full flex flex-col justify-between gap-4 p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2 px-1">
          {!collapsed ? <YumeWordmark /> : <span className="font-display font-extrabold text-xl text-[#cfa7b8] mx-auto">W</span>}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 items-center justify-center text-[#a198ac] cursor-pointer shrink-0"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="space-y-1.5" aria-label="Primary navigation">
          {!collapsed && (
            <p className="px-3 text-[11px] font-semibold text-[#a198ac]/70 pb-1">
              Artist Studio
            </p>
          )}
          {artistNav.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'new-release') setEditingRelease(null);
                  navigateTo(item.id);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#cfa7b8] text-[#16141d] shadow-lg shadow-[#cfa7b8]/20'
                    : 'text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

          <a
            href={OFFICIAL_SMARTLINK_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileMenuOpen(false)}
            title={collapsed ? 'Smartlink Maker' : 'Official Smartlink Maker (wavora.live/smartlink)'}
            className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'justify-between px-4'} py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6`}
          >
            <span className="flex items-center min-w-0">
              <Share2 className={`w-4 h-4 shrink-0 text-[#c4d1ca] ${collapsed ? '' : 'mr-3'}`} />
              {!collapsed && <span className="truncate">Smartlink Maker</span>}
            </span>
            {!collapsed && <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />}
          </a>

          {/* Dedicated Pear AI Section (Visible to both Artists & Admins) */}
          <div className="pt-4 mt-2 border-t border-white/8 space-y-1.5">
            {!collapsed && (
              <p className="px-3 text-[11px] font-semibold text-[#c4d1ca]/90 pb-1">
                Pear AI
              </p>
            )}
            <button
              type="button"
              onClick={() => navigateTo('pear')}
              title={collapsed ? 'Pear AI Chat' : 'Pear AI — Music & Distribution Assistant'}
              className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                activeView === 'pear'
                  ? 'bg-[#c4d1ca] text-[#16141d] border-[#c4d1ca] shadow-lg shadow-[#c4d1ca]/25 font-bold'
                  : 'bg-[#c4d1ca]/10 text-[#d8e3dd] border-[#c4d1ca]/25 hover:bg-[#c4d1ca]/18 hover:border-[#c4d1ca]/45'
              }`}
            >
              <PearMark className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
              {!collapsed && <span className="truncate">Pear AI Chat</span>}
            </button>
          </div>

          {showAdminLinks && (
            <div className="pt-5 space-y-1.5">
              {!collapsed && (
                <p className="px-3 text-[11px] font-semibold text-[#c4d1ca]/80 pb-1">
                  Administration
                </p>
              )}
              {adminNav.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#c4d1ca] text-[#16141d] shadow-lg shadow-[#c4d1ca]/20'
                        : 'text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      {/* Bottom Settings / Logout */}
      <div className="space-y-1.5 pt-4 border-t border-white/10 pb-[env(safe-area-inset-bottom)]">
        <PWAInstallButton
          variant="sidebar"
          collapsed={collapsed}
          onAfterAction={() => setMobileMenuOpen(false)}
        />
        <button
          type="button"
          onClick={() => {
            setFactOpen(true);
            setMobileMenuOpen(false);
          }}
          className={`lg:hidden w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} min-h-[44px] py-2.5 rounded-2xl text-xs font-semibold text-[#c4d1ca] hover:bg-white/6 cursor-pointer`}
        >
          <Lightbulb className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
          {!collapsed && <span>Daily Music Fact</span>}
        </button>
        <button
          type="button"
          onClick={() => {
            setProfileOpen(true);
            setMobileMenuOpen(false);
          }}
          className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} min-h-[44px] py-2.5 rounded-2xl text-xs font-semibold text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6 cursor-pointer`}
        >
          <UserCircle2 className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
          {!collapsed && <span>Profile & Payouts</span>}
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} min-h-[44px] py-2.5 rounded-2xl text-xs font-semibold text-[#a198ac] hover:text-[#dfb0b3] hover:bg-white/6 cursor-pointer`}
        >
          <LogOut className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  const mobileBottomTabs = showAdminLinks
    ? [
        { id: 'admin-suite' as AppViewId, label: 'Queue', icon: Shield, accent: false },
        { id: 'member-pool' as AppViewId, label: 'Members', icon: Users, accent: false },
        { id: 'artist-db' as AppViewId, label: 'Artists', icon: Database, accent: false },
        { id: 'label-db' as AppViewId, label: 'Labels', icon: Building2, accent: false },
      ]
    : [
        { id: 'home' as AppViewId, label: 'Home', icon: Home, accent: false },
        { id: 'catalogue' as AppViewId, label: 'Catalogue', icon: Disc3, accent: false },
        { id: 'new-release' as AppViewId, label: 'Release', icon: UploadCloud, accent: true },
        { id: 'revenue' as AppViewId, label: 'Revenue', icon: IndianRupee, accent: false },
      ];

  return (
    <>
      <AnimatePresence>
        {welcomeUser && (
          <LoginWelcomeAnimation
            user={welcomeUser}
            onComplete={() => setWelcomeUser(null)}
          />
        )}
      </AnimatePresence>

      <div className="min-h-[100dvh] w-full flex p-2.5 sm:p-5 lg:p-6 gap-4 sm:gap-5 lg:gap-6">
      {/* Desktop Floating Collapsible Sidebar (matches Main_3ce34f19.png) */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[84px]' : 'w-[258px]'
        }`}
      >
        <div className="sticky top-6 h-[calc(100vh-48px)] yume-panel rounded-[34px] overflow-y-auto yume-scroll">
          {sidebarContent(sidebarCollapsed)}
        </div>
      </aside>

      {/* Mobile Fixed Native Slide-Out Drawer (Rock-solid, no floating/dragging) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            {/* Backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#07050d]/80 backdrop-blur-md"
              aria-hidden="true"
            />

            {/* Mobile Sheet Panel */}
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="relative z-10 w-[295px] max-w-[85vw] h-[100dvh] bg-[#14101e] border-r border-white/10 shadow-2xl flex flex-col justify-between"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation drawer"
            >
              {/* Header: Brand + Close button (Never scrolls away) */}
              <div className="shrink-0 flex items-center justify-between px-4 py-3.5 border-b border-white/8 bg-[#171223]">
                <div className="pl-1">
                  <YumeWordmark />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-10 h-10 rounded-full bg-white/8 hover:bg-white/15 active:bg-white/20 flex items-center justify-center text-[#e4dfe9] cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Navigation Body */}
              <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4 yume-scroll">
                <nav className="space-y-1" aria-label="Mobile navigation">
                  <p className="px-3 text-[10px] font-bold text-[#a198ac]/70 uppercase tracking-wider pb-1">
                    Artist Studio
                  </p>
                  {artistNav.map((item) => {
                    const Icon = item.icon;
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.id === 'new-release') setEditingRelease(null);
                          navigateTo(item.id);
                        }}
                        className={`w-full flex items-center px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer min-h-[46px] ${
                          active
                            ? 'bg-[#cfa7b8] text-[#16141d] shadow-md shadow-[#cfa7b8]/20 font-bold'
                            : 'text-[#c8c2d2] hover:text-[#e4dfe9] hover:bg-white/6 active:bg-white/10'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0 mr-3" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}

                  <a
                    href={OFFICIAL_SMARTLINK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6 active:bg-white/10 min-h-[46px]"
                  >
                    <span className="flex items-center min-w-0">
                      <Share2 className="w-4 h-4 shrink-0 text-[#c4d1ca] mr-3" />
                      <span className="truncate">Smartlink Maker</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  </a>

                  {/* Dedicated Pear AI Section (Mobile Drawer) */}
                  <div className="pt-3 space-y-1 border-t border-white/8 mt-3">
                    <p className="px-3 text-[10px] font-bold text-[#c4d1ca]/90 uppercase tracking-wider pb-1">
                      Pear AI
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo('pear')}
                      className={`w-full flex items-center px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer min-h-[46px] border ${
                        activeView === 'pear'
                          ? 'bg-[#c4d1ca] text-[#16141d] border-[#c4d1ca] shadow-md shadow-[#c4d1ca]/20 font-bold'
                          : 'bg-[#c4d1ca]/10 text-[#d8e3dd] border-[#c4d1ca]/25 hover:bg-[#c4d1ca]/18 active:bg-[#c4d1ca]/24'
                      }`}
                    >
                      <PearMark className="w-4 h-4 shrink-0 mr-3" />
                      <span className="truncate">Pear AI Chat</span>
                    </button>
                  </div>

                  {showAdminLinks && (
                    <div className="pt-3 space-y-1 border-t border-white/6 mt-3">
                      <p className="px-3 text-[10px] font-bold text-[#c4d1ca]/80 uppercase tracking-wider pb-1">
                        Administration
                      </p>
                      {adminNav.map((item) => {
                        const Icon = item.icon;
                        const active = activeView === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => navigateTo(item.id)}
                            className={`w-full flex items-center px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer min-h-[46px] ${
                              active
                                ? 'bg-[#c4d1ca] text-[#16141d] shadow-md shadow-[#c4d1ca]/20 font-bold'
                                : 'text-[#c8c2d2] hover:text-[#e4dfe9] hover:bg-white/6 active:bg-white/10'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0 mr-3" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </nav>
              </div>

              {/* Pinned Bottom Actions Bar with Safe Area Inset */}
              <div className="shrink-0 p-3 pt-2.5 border-t border-white/8 space-y-1 bg-[#14101e] pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <PWAInstallButton
                  variant="sidebar"
                  collapsed={false}
                  onAfterAction={() => setMobileMenuOpen(false)}
                />
                <button
                  type="button"
                  onClick={() => {
                    setFactOpen(true);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center px-3.5 min-h-[42px] py-2 rounded-2xl text-xs font-semibold text-[#c4d1ca] hover:bg-white/6 active:bg-white/10 cursor-pointer"
                >
                  <Lightbulb className="w-4 h-4 shrink-0 mr-3" />
                  <span>Daily Music Fact</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(true);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center px-3.5 min-h-[42px] py-2 rounded-2xl text-xs font-semibold text-[#a198ac] hover:text-[#e4dfe9] hover:bg-white/6 active:bg-white/10 cursor-pointer"
                >
                  <UserCircle2 className="w-4 h-4 shrink-0 mr-3" />
                  <span>Profile & Payouts</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center px-3.5 min-h-[42px] py-2 rounded-2xl text-xs font-semibold text-[#a198ac] hover:text-[#dfb0b3] hover:bg-white/6 active:bg-white/10 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0 mr-3" />
                  <span>Sign Out</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col gap-4 sm:gap-5">
        {/* Impersonation Banner */}
        {impersonatedUser && (
          <div className="rounded-2xl sm:rounded-full bg-[#c4d1ca] text-[#16141d] px-4 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-bold shadow-lg">
            <span className="leading-snug">
              Impersonation Mode — Viewing {impersonatedUser.plan === 'Pro' ? 'Pro' : 'Free'} Artist workspace for {impersonatedUser.stageName} ({impersonatedUser.email})
            </span>
            <button
              type="button"
              onClick={handleBackToAdmin}
              className="rounded-full bg-[#16141d] text-[#e4dfe9] px-4 min-h-[44px] sm:min-h-0 sm:py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Admin</span>
            </button>
          </div>
        )}

        {/* Pill-shaped frosted Top Bar matching reference image */}
        <header className="yume-topbar rounded-[22px] sm:rounded-full px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-11 h-11 rounded-full bg-white/10 hover:bg-white/16 flex items-center justify-center text-[#e4dfe9] shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-display font-bold text-sm sm:text-base text-[#e4dfe9] truncate">
              {VIEW_TITLES[activeView]}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="topbar" />
            <button
              type="button"
              disabled={loadingSnapshot}
              onClick={() => void refreshSnapshot()}
              title="Sync Database"
              aria-label="Sync Database"
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-white/8 hover:bg-white/16 border border-white/10 flex items-center justify-center text-[#c4d1ca] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loadingSnapshot ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setPearOpen(true)}
              title="Ask Pear AI"
              aria-label="Ask Pear AI"
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-[#c4d1ca]/14 hover:bg-[#c4d1ca]/24 border border-[#c4d1ca]/35 flex items-center justify-center text-[#c4d1ca] transition-colors cursor-pointer"
            >
              <PearMark className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setFactOpen(true)}
              title="Daily Music Fact"
              aria-label="Daily Music Fact"
              className="hidden sm:flex w-9 h-9 rounded-full bg-white/8 hover:bg-white/16 border border-white/10 items-center justify-center text-[#c4d1ca] transition-colors cursor-pointer"
            >
              <Lightbulb className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              title="Notifications"
              aria-label="Notifications"
              className="relative w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-white/8 hover:bg-white/16 border border-white/10 flex items-center justify-center text-[#e4dfe9] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {snapshot.broadcasts.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#cfa7b8] absolute top-2.5 right-2.5 sm:top-1.5 sm:right-1.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title="Profile & Payouts"
              aria-label="Profile & Payouts"
              className="inline-flex items-center justify-center sm:gap-2 w-11 h-11 sm:w-auto sm:h-auto rounded-full bg-white/8 hover:bg-white/16 border border-white/10 sm:px-3 sm:py-1.5 text-xs font-semibold text-[#e4dfe9] transition-colors cursor-pointer"
            >
              <UserCircle2 className="w-4 h-4 text-[#cfa7b8]" />
              <span className="hidden sm:inline max-w-[110px] truncate">{effectiveUser.stageName}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingRelease(null);
                navigateTo('new-release');
              }}
              className="hidden sm:inline-flex yume-cta rounded-full px-5 py-2 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload a track
            </button>
          </div>
        </header>

        {/* Active View Surface */}
        <main className="flex-1 min-w-0 pb-24 lg:pb-10">
          {!hasSnapshotData && snapshotError && !loadingSnapshot ? (
            <div className="yume-card rounded-[28px] p-10 text-center space-y-4">
              <p className="text-sm text-[#dfb0b3]">{snapshotError}</p>
              <button
                type="button"
                onClick={() => void refreshSnapshot()}
                className="yume-cta rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Sync</span>
              </button>
            </div>
          ) : !hasSnapshotData ? (
            <div className="yume-card rounded-[28px] p-12 text-center space-y-2 text-sm text-[#a198ac]">
              <div className="inline-flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#cfa7b8]" />
                <span>Syncing your studio...</span>
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeView === 'home' && (
                  <HomeView
                    user={effectiveUser}
                    releases={snapshot.releases}
                    statements={snapshot.statements}
                    broadcasts={snapshot.broadcasts}
                    onNavigate={navigateTo}
                    onOpenRevenueModal={() => setRevenueModalOpen(true)}
                    onOpenPoster={(rel) => setPosterRelease(rel)}
                    onEditRejected={handleEditRejectedRelease}
                  />
                )}
                {activeView === 'new-release' && (
                  <NewReleaseWizard
                    key={editingRelease ? `edit-${editingRelease.id}` : 'new-release'}
                    user={effectiveUser}
                    labels={snapshot.labels}
                    artists={snapshot.artists}
                    impersonatingUserId={impersonatedUser?.id || null}
                    editingRelease={editingRelease}
                    onCreated={(created) => {
                      setSnapshot((prev) => ({
                        ...prev,
                        releases: prev.releases.some((r) => r.id === created.id)
                          ? prev.releases
                          : [created, ...prev.releases],
                      }));
                      void refreshSnapshot({ silent: true });
                    }}
                    onUpdated={(updated) => {
                      setSnapshot((prev) => ({
                        ...prev,
                        releases: [
                          updated,
                          ...prev.releases.filter((r) => r.id !== updated.id),
                        ],
                      }));
                      void refreshSnapshot({ silent: true });
                    }}
                    onCancelEdit={() => {
                      setEditingRelease(null);
                      navigateTo('catalogue');
                    }}
                    onArtistAdded={(artist) => {
                      setSnapshot((prev) => ({
                        ...prev,
                        artists: prev.artists.some((a) => a.id === artist.id)
                          ? prev.artists
                          : [artist, ...prev.artists],
                      }));
                      void refreshSnapshot();
                    }}
                    onOpenPoster={(rel) => setPosterRelease(rel)}
                    onGoCatalogue={() => {
                      setEditingRelease(null);
                      navigateTo('catalogue');
                    }}
                    onGoArtists={() => navigateTo('artists')}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'artists' && (
                  <ManageArtistsView
                    artists={snapshot.artists}
                    impersonatingUserId={impersonatedUser?.id || null}
                    onChanged={() => void refreshSnapshot()}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'labels' && (
                  <ManageLabelsView
                    labels={snapshot.labels}
                    impersonatingUserId={impersonatedUser?.id || null}
                    onChanged={() => void refreshSnapshot()}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'catalogue' && (
                  <CatalogueView
                    user={effectiveUser}
                    releases={snapshot.releases}
                    onOpenPoster={(rel) => setPosterRelease(rel)}
                    onEditRejected={handleEditRejectedRelease}
                    onGoNewRelease={() => {
                      setEditingRelease(null);
                      navigateTo('new-release');
                    }}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'revenue' && (
                  <RevenueView
                    user={effectiveUser}
                    statements={snapshot.statements}
                    payouts={snapshot.payouts}
                    impersonatingUserId={impersonatedUser?.id || null}
                    onChanged={() => void refreshSnapshot()}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'spotify-mapping' && (
                  <SpotifyMappingView
                    user={effectiveUser}
                    releases={snapshot.releases}
                    artists={snapshot.artists}
                    mappings={snapshot.spotifyMappings || []}
                    impersonatingUserId={impersonatedUser?.id || null}
                    onChanged={() => void refreshSnapshot()}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'pear' && (
                  <PearChatWorkspace
                    scopeKey={snapshotScopeKey}
                    isAdminFullView={showAdminLinks}
                    impersonatingUserId={impersonatedUser?.id || null}
                    user={effectiveUser}
                    snapshot={snapshot}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'support' && (
                  <SupportView
                    user={effectiveUser}
                    tickets={snapshot.tickets}
                    oacRequests={snapshot.oacRequests}
                    impersonatingUserId={impersonatedUser?.id || null}
                    onChanged={() => void refreshSnapshot()}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'admin-suite' && showAdminLinks && (
                  <AdminSuiteView
                    key="admin-suite"
                    snapshot={snapshot}
                    initialTab="releases"
                    onRefresh={refreshSnapshot}
                    onImpersonate={handleImpersonate}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'admin-spotify-mapping' && showAdminLinks && (
                  <AdminSuiteView
                    key="admin-spotify-mapping"
                    snapshot={snapshot}
                    initialTab="spotify-mapping"
                    onRefresh={refreshSnapshot}
                    onImpersonate={handleImpersonate}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'member-pool' && showAdminLinks && (
                  <MemberPoolView
                    snapshot={snapshot}
                    onImpersonate={handleImpersonate}
                    onRefresh={refreshSnapshot}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'artist-db' && showAdminLinks && (
                  <ArtistDBView
                    snapshot={snapshot}
                    onImpersonate={handleImpersonate}
                    onNotify={showNotice}
                  />
                )}
                {activeView === 'label-db' && showAdminLinks && (
                  <LabelDBView
                    snapshot={snapshot}
                    onRefresh={refreshSnapshot}
                    onNotify={showNotice}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        user={effectiveUser}
        impersonatingUserId={impersonatedUser?.id || null}
        onUpdated={(updated) => {
          if (impersonatedUser) {
            setImpersonatedUser(updated);
          } else {
            setCurrentUser(updated);
          }
          void refreshSnapshot();
        }}
        onNotify={showNotice}
      />

      <RevenueDetailsModal
        open={revenueModalOpen}
        onClose={() => setRevenueModalOpen(false)}
        statements={snapshot.statements}
      />

      <PosterGeneratorModal
        open={Boolean(posterRelease)}
        onClose={() => setPosterRelease(null)}
        release={posterRelease}
      />

      {/* Notifications Drawer Modal */}
      <Modal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        title="Studio Notifications"
        subtitle="Live announcements targeted to Everyone or your artist account."
        maxWidth="max-w-lg"
      >
        {snapshot.broadcasts.length === 0 ? (
          <p className="text-sm text-[#a198ac] py-6 text-center">You are all caught up.</p>
        ) : (
          <div className="space-y-3">
            {snapshot.broadcasts.map((b) => (
              <div key={b.id} className="yume-card rounded-2xl p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#e4dfe9]">{b.title}</p>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${severityClasses(b.severity)}`}>
                    {b.severity}
                  </span>
                </div>
                <p className="text-xs text-[#a198ac] leading-relaxed">{b.message}</p>
                <p className="text-[11px] text-[#a198ac]/70">
                  {b.targetName} · {formatDate(b.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Daily Music Fact Popup */}
      <Modal
        open={factOpen}
        onClose={() => setFactOpen(false)}
        title="Daily Music Fact"
        subtitle="A quick note from recording & distribution history."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="yume-card rounded-2xl p-5 space-y-2">
            <h3 className="font-display text-lg font-bold text-[#c4d1ca]">{dailyFact.title}</h3>
            <p className="text-sm text-[#e4dfe9]/90 leading-relaxed">{dailyFact.body}</p>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setFactOpen(false)}
              className="yume-cta rounded-full px-5 py-2 text-xs font-bold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      </Modal>

      <PearQuickDrawer
        open={pearOpen}
        onClose={() => setPearOpen(false)}
        onOpenFullView={() => navigateTo('pear')}
        scopeKey={snapshotScopeKey}
        isAdminFullView={showAdminLinks}
        impersonatingUserId={impersonatedUser?.id || null}
        user={effectiveUser}
        snapshot={snapshot}
        onNotify={showNotice}
      />

      {activeView !== 'pear' && !pearOpen && (
        <button
          type="button"
          onClick={() => setPearOpen(true)}
          aria-label="Open Pear AI assistant"
          className="hidden lg:inline-flex fixed bottom-6 right-6 z-40 items-center gap-2 rounded-full pl-3.5 pr-4 py-2.5 bg-[#1f2624]/95 hover:bg-[#27312e] border border-[#c4d1ca]/40 text-[#c4d1ca] shadow-xl shadow-black/40 backdrop-blur-md transition-colors cursor-pointer"
        >
          <PearMark className="w-5 h-5" />
          <span className="text-xs font-bold tracking-wide text-[#e4dfe9]">Ask Pear</span>
        </button>
      )}

      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />
      <OfflineIndicator />

      {/* Mobile Thumb-Zone Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 px-2 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] bg-[#191622]/95 border-t border-white/10 backdrop-blur-xl"
      >
        <div className="max-w-md mx-auto grid grid-cols-5 items-center gap-1">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTo(tab.id)}
                className={`min-h-[48px] px-1 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  tab.accent
                    ? active
                      ? 'bg-[#cfa7b8] text-[#16141d] shadow-md'
                      : 'bg-[#cfa7b8]/22 text-[#cfa7b8] border border-[#cfa7b8]/35'
                    : active
                      ? 'bg-white/10 text-[#e4dfe9]'
                      : 'text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-h-[48px] px-1 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
          >
            <Menu className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-semibold leading-none whitespace-nowrap">More</span>
          </button>
        </div>
      </nav>
    </div>
    </>
  );
}
