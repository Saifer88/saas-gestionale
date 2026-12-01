import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { ForcedPasswordPage } from '@/auth/ForcedPasswordPage'
import { LoginPage } from '@/auth/LoginPage'
import { FORCED_PASSWORD_PATH } from '@/auth/next'
import { RequireAdmin } from '@/auth/RequireAdmin'
import { RequireAuth } from '@/auth/RequireAuth'
import { AdminUsersPage } from '@/features/admin/AdminUsersPage'
import { AgendaPage } from '@/features/agenda/AgendaPage'
import { ClientDetailPage } from '@/features/clients/ClientDetailPage'
import { ClientSessionsPage } from '@/features/clients/ClientSessionsPage'
import { ClientsIndex, ClientsLayout } from '@/features/clients/ClientsLayout'
import { CourseDetailPage } from '@/features/courses/CourseDetailPage'
import { CoursesIndex, CoursesLayout } from '@/features/courses/CoursesLayout'
import { ExpensesPage } from '@/features/expenses/ExpensesPage'
import { PackageDetailPage } from '@/features/packages/PackageDetailPage'
import { OverviewPage } from '@/features/overview/OverviewPage'
import { PackagesIndex, PackagesLayout } from '@/features/packages/PackagesLayout'
import { ServicesPage } from '@/features/services/ServicesPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { AppShell } from './AppShell'
import { MorePage } from './MorePage'
import { NotFound } from './NotFound'
import { RouteError } from './RouteError'
import { DEFAULT_PATH } from './sections'

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  {
    path: FORCED_PASSWORD_PATH,
    element: (
      <RequireAuth>
        <ForcedPasswordPage />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to={DEFAULT_PATH} replace /> },
      { path: 'panoramica', element: <OverviewPage /> },
      { path: 'agenda', element: <AgendaPage /> },
      {
        path: 'clienti',
        element: <ClientsLayout />,
        children: [
          { index: true, element: <ClientsIndex /> },
          { path: ':clientId', element: <ClientDetailPage /> },
          { path: ':clientId/appuntamenti', element: <ClientSessionsPage /> },
        ],
      },
      {
        path: 'corsi',
        element: <CoursesLayout />,
        children: [
          { index: true, element: <CoursesIndex /> },
          { path: ':courseId', element: <CourseDetailPage /> },
        ],
      },
      {
        path: 'pacchetti',
        element: <PackagesLayout />,
        children: [
          { index: true, element: <PackagesIndex /> },
          { path: ':packageId', element: <PackageDetailPage /> },
        ],
      },
      { path: 'spese', element: <ExpensesPage /> },
      { path: 'servizi', element: <ServicesPage /> },
      {
        path: 'utenti',
        element: (
          <RequireAdmin>
            <AdminUsersPage />
          </RequireAdmin>
        ),
      },
      { path: 'impostazioni', element: <SettingsPage /> },
      { path: 'altro', element: <MorePage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]

export function createAppRouter() {
  return createBrowserRouter(routes)
}
