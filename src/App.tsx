import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { SubjectsPage } from './pages/SubjectsPage';
import { ChapterView } from './pages/ChapterView';
import { DashboardPage } from './pages/DashboardPage';
import { RevisionPage } from './pages/RevisionPage';
import { PlannerPage } from './pages/PlannerPage';
import { FocusPage } from './pages/FocusPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ExamRecordsPage } from './pages/ExamRecordsPage';
import { TimetablePage } from './pages/TimetablePage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedShell({ children }: { children: ReactNode }) {
  const { authReady, isAuthenticated } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-[var(--text-muted)] text-sm">
        Loading Hari Examination Tracker...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <AppShell>{children}</AppShell>;
}

function AppRoutes() {
  const { authReady, isAuthenticated, needsOnboarding } = useApp();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          authReady && isAuthenticated && !needsOnboarding ? <Navigate to="/" replace /> : <LoginPage />
        }
      />
      <Route
        path="/"
        element={
          <ProtectedShell>
            <HomePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/subjects"
        element={
          <ProtectedShell>
            <SubjectsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/subjects/:subjectId"
        element={
          <ProtectedShell>
            <SubjectsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/subjects/:subjectId/:chapterId"
        element={
          <ProtectedShell>
            <ChapterView />
          </ProtectedShell>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedShell>
            <DashboardPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/revision"
        element={
          <ProtectedShell>
            <RevisionPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/planner"
        element={
          <ProtectedShell>
            <PlannerPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/focus"
        element={
          <ProtectedShell>
            <FocusPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/analysis"
        element={
          <ProtectedShell>
            <AnalysisPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/records"
        element={
          <ProtectedShell>
            <ExamRecordsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/timetable"
        element={
          <ProtectedShell>
            <TimetablePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedShell>
            <SettingsPage />
          </ProtectedShell>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
