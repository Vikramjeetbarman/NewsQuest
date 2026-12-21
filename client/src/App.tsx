import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ScreenShield } from './components/ScreenShield';
import { ensureDefaultStudyReminder } from './lib/reminders';
import { HomePage } from './pages/Home';

const ArenaPage = lazy(() => import('./pages/Arena').then((m) => ({ default: m.ArenaPage })));
const ArticlePage = lazy(() => import('./pages/Article').then((m) => ({ default: m.ArticlePage })));
const AuthPage = lazy(() => import('./pages/Auth').then((m) => ({ default: m.AuthPage })));
const NewsPage = lazy(() => import('./pages/News').then((m) => ({ default: m.NewsPage })));
const NotFoundPage = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFoundPage })));
const PlayPage = lazy(() => import('./pages/Play').then((m) => ({ default: m.PlayPage })));
const PrivacyPage = lazy(() => import('./pages/Privacy').then((m) => ({ default: m.PrivacyPage })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const SourcesPage = lazy(() => import('./pages/Sources').then((m) => ({ default: m.SourcesPage })));
const VaultPage = lazy(() => import('./pages/Vault').then((m) => ({ default: m.VaultPage })));

export default function App() {
  const nav = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void ensureDefaultStudyReminder();
    const handle = CapApp.addListener('backButton', ({ canGoBack }) => {
      if (pathname !== '/' && (canGoBack || window.history.length > 1)) {
        nav(-1);
      } else {
        void CapApp.exitApp();
      }
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }, [nav, pathname]);

  return (
    <>
      <ScreenShield />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="news" element={<NewsPage />} />
          <Route path="news/:section" element={<NewsPage />} />
          <Route path="article/:id" element={<ArticlePage />} />
          <Route path="arena" element={<ArenaPage />} />
          <Route path="play/:sid" element={<PlayPage />} />
          <Route path="vault" element={<VaultPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="sources" element={<SourcesPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="login" element={<AuthPage />} />
          <Route path="register" element={<Navigate to="/login?mode=register" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  );
}
