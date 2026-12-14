import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router'
import { ForcedPasswordPage } from '@/auth/ForcedPasswordPage'
import { LoginPage } from '@/auth/LoginPage'
import { FORCED_PASSWORD_PATH } from '@/auth/next'
import { RequireAdmin } from '@/auth/RequireAdmin'
import { RequireAuth } from '@/auth/RequireAuth'
import { ListSkeleton } from '@/components/app/ListSkeleton'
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
    HydrateFallback: ListSkeleton,
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to={DEFAULT_PATH} replace /> },
      {
        path: 'panoramica',
        lazy: async () => ({
          Component: (await import('@/features/overview/OverviewPage')).OverviewPage,
        }),
      },
      {
        path: 'panoramica/oggi',
        lazy: async () => ({
          Component: (await import('@/features/overview/TodayPage')).TodayPage,
        }),
      },
      {
        path: 'agenda',
        lazy: async () => ({
          Component: (await import('@/features/agenda/AgendaPage')).AgendaPage,
        }),
      },
      {
        path: 'clienti',
        lazy: async () => ({
          Component: (await import('@/features/clients/ClientsLayout')).ClientsLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/features/clients/ClientsLayout')).ClientsIndex,
            }),
          },
          {
            path: ':clientId',
            lazy: async () => ({
              Component: (await import('@/features/clients/ClientDetailPage')).ClientDetailPage,
            }),
          },
          {
            path: ':clientId/appuntamenti',
            lazy: async () => ({
              Component: (await import('@/features/clients/ClientSessionsPage')).ClientSessionsPage,
            }),
          },
        ],
      },
      {
        path: 'corsi',
        lazy: async () => ({
          Component: (await import('@/features/courses/CoursesLayout')).CoursesLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/features/courses/CoursesLayout')).CoursesIndex,
            }),
          },
          {
            path: ':courseId',
            lazy: async () => ({
              Component: (await import('@/features/courses/CourseDetailPage')).CourseDetailPage,
            }),
          },
        ],
      },
      {
        path: 'pacchetti',
        lazy: async () => ({
          Component: (await import('@/features/packages/PackagesLayout')).PackagesLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/features/packages/PackagesLayout')).PackagesIndex,
            }),
          },
          {
            path: ':packageId',
            lazy: async () => ({
              Component: (await import('@/features/packages/PackageDetailPage')).PackageDetailPage,
            }),
          },
        ],
      },
      {
        path: 'spese',
        lazy: async () => ({
          Component: (await import('@/features/expenses/ExpensesPage')).ExpensesPage,
        }),
      },
      {
        path: 'conversioni',
        lazy: async () => ({
          Component: (await import('@/features/overview/ConversionsPage')).ConversionsPage,
        }),
      },
      {
        path: 'servizi',
        lazy: async () => ({
          Component: (await import('@/features/services/ServicesPage')).ServicesPage,
        }),
      },
      {
        path: 'utenti',
        element: (
          <RequireAdmin>
            <Outlet />
          </RequireAdmin>
        ),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/features/admin/AdminUsersPage')).AdminUsersPage,
            }),
          },
        ],
      },
      {
        path: 'impostazioni',
        lazy: async () => ({
          Component: (await import('@/features/settings/SettingsPage')).SettingsLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/features/settings/SettingsPage')).SettingsIndex,
            }),
          },
          {
            path: ':section',
            lazy: async () => ({
              Component: (await import('@/features/settings/SettingsPage')).SettingsSectionPage,
            }),
          },
        ],
      },
      {
        path: 'condividi',
        lazy: async () => ({
          Component: (await import('@/features/clients/ShareContactPage')).ShareContactPage,
        }),
      },
      { path: 'altro', element: <MorePage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]

export function createAppRouter() {
  return createBrowserRouter(routes)
}
