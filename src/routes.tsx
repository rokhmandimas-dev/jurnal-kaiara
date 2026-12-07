import { lazy, Suspense, type ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Spinner } from './components/ui/Spinner';
import { RouteError } from './components/layout/RouteError';

const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'));
const ProfilePage = lazy(() => import('./features/profile/ProfilePage'));
const GrowthPage = lazy(() => import('./features/growth/GrowthPage'));
const MpasiPage = lazy(() => import('./features/mpasi/MpasiPage'));
const HealthPage = lazy(() => import('./features/health/HealthPage'));
const VaccinationPage = lazy(() => import('./features/vaccination/VaccinationPage'));
const MilestonesPage = lazy(() => import('./features/milestones/MilestonesPage'));
const DocumentationPage = lazy(() => import('./features/documentation/DocumentationPage'));
const MorePage = lazy(() => import('./features/more/MorePage'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'));
const SleepPage = lazy(() => import('./features/sleep/SleepPage'));
const StoolPage = lazy(() => import('./features/stool/StoolPage'));
const DiaperPage = lazy(() => import('./features/diaper/DiaperPage'));
const CloudPage = lazy(() => import('./features/cloud/CloudPage'));

const s = (el: ReactNode) => <Suspense fallback={<Spinner />}>{el}</Suspense>;

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: s(<DashboardPage />) },
      { path: 'profil', element: s(<ProfilePage />) },
      { path: 'pertumbuhan', element: s(<GrowthPage />) },
      { path: 'mpasi', element: s(<MpasiPage />) },
      { path: 'kesehatan', element: s(<HealthPage />) },
      { path: 'vaksinasi', element: s(<VaccinationPage />) },
      { path: 'milestone', element: s(<MilestonesPage />) },
      { path: 'dokumentasi', element: s(<DocumentationPage />) },
      { path: 'lainnya', element: s(<MorePage />) },
      { path: 'pengaturan', element: s(<SettingsPage />) },
      { path: 'tidur', element: s(<SleepPage />) },
      { path: 'bab', element: s(<StoolPage />) },
      { path: 'popok', element: s(<DiaperPage />) },
      { path: 'sinkron', element: s(<CloudPage />) },
      { path: '*', element: <RouteError notFound /> },
    ],
  },
];
