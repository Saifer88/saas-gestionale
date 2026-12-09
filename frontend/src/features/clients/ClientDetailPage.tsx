import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  Layers,
  UserX,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { ClientDetail, LessonPackage, SessionDetail, SessionStatus } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { SessionEditor } from '@/features/agenda/SessionEditor'
import { ReminderPrompt, type ReminderRequest } from '@/features/agenda/Reminder'
import { APPOINTMENT_PARAM } from '@/features/agenda/useAgenda'
import { PackageEditor } from '@/features/packages/PackageEditor'
import { PACKAGE_PARAM } from '@/features/packages/usePackages'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { AnamnesisEditor } from './AnamnesisEditor'
import { ClientAvatar } from './ClientAvatar'
import { AnamnesisSection, BalanceSection, InfoSection, PersonalSection } from './ClientSections'
import { ClientSnapshot } from './ClientSnapshot'
import { QuickAction } from './QuickActions'
import { WhatsAppButton } from './WhatsApp'
import { parseAnamnesis, removeVersion, type AnamnesisVersion } from './domain/anamnesis'
import { fullName } from './domain/search'
import {
  useClient,
  useFilterSearch,
  useSaveAnamnesis,
  useServices,
  useSetArchived,
} from './useClients'

interface ListState {
  fromList?: boolean
}

/** Mobile "back to Clienti": pops when we came from the list, otherwise goes up to it. */
function BackToList() {
  const { t } = useTranslation('clients')
  const navigate = useNavigate()
  const location = useLocation()
  const filterSearch = useFilterSearch()
  return (
    <Button
      variant="ghost"
      className="-ml-1 gap-0.5 px-2 text-link"
      onClick={() => {
        if ((location.state as ListState | null)?.fromList) void navigate(-1)
        else void navigate(`/clienti${filterSearch}`, { replace: true })
      }}
    >
      <ChevronLeft className="size-6" aria-hidden="true" />
      {t('backToList')}
    </Button>
  )
}

function DetailSkeleton() {
  const { t } = useTranslation('common')
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-[1200px] px-4 pt-4 lg:px-8">
      <span className="sr-only">{t('status.loading')}</span>
      <div aria-hidden="true" className="flex items-center gap-4">
        <Skeleton className="size-16 rounded-[1.25rem]" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-7 w-2/3 rounded-full" />
          <Skeleton className="h-4 w-1/3 rounded-full" />
        </div>
      </div>
      <div aria-hidden="true" className="mt-8 grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-56 rounded-2xl" />
        ))}
      </div>
    </div>
  )
}

/** `/clienti/:clientId`: operational summary, quick actions and client records. */
export function ClientDetailPage() {
  const { t } = useTranslation(['clients', 'common'])
  const { clientId } = useParams()
  const isDesktop = useIsDesktop()
  const detail = useClient(clientId)
  const back = isDesktop ? undefined : <BackToList />

  if (detail.isPending) {
    return (
      <>
        <PageHeader title={t('title')} leading={back} />
        <DetailSkeleton />
      </>
    )
  }

  if (detail.isError) {
    const notFound = isApiRequestError(detail.error) && detail.error.status === 404
    return (
      <>
        <PageHeader title={t('title')} leading={back} />
        <EmptyState
          icon={notFound ? UserX : AlertTriangle}
          title={notFound ? t('common:errors.unavailable') : t('detail.loadError')}
          description={
            notFound
              ? t('detail.notFoundBody')
              : detail.error instanceof NetworkError
                ? t('common:errors.network')
                : t('common:errors.generic')
          }
          action={
            notFound ? undefined : (
              <Button variant="outline" onClick={() => void detail.refetch()}>
                {t('common:actions.retry')}
              </Button>
            )
          }
        />
      </>
    )
  }

  return <ClientDetailContent client={detail.data} back={back} />
}

function ClientDetailContent({ client, back }: { client: ClientDetail; back: ReactNode }) {
  const { t } = useTranslation(['clients', 'common'])
  const services = useServices(!!client.preferredServiceId)
  const navigate = useNavigate()
  const editor = useSearchParamSheet('editor')
  const anamnesisSheet = useSearchParamSheet('anamnesi')
  const appointmentSheet = useSearchParamSheet(APPOINTMENT_PARAM)
  const packageSheet = useSearchParamSheet(PACKAGE_PARAM)
  const setArchived = useSetArchived()
  const saveAnamnesis = useSaveAnamnesis()
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [reminder, setReminder] = useState<ReminderRequest | null>(null)
  const [deleting, setDeleting] = useState<{
    client: ClientDetail
    version: AnamnesisVersion
  } | null>(null)
  const versions = useMemo(() => parseAnamnesis(client.anamnesis), [client.anamnesis])
  const name = fullName(client)

  const toggleArchive = () => {
    const archived = !client.archived
    setArchived.mutate(
      { id: client.id, archived },
      {
        onSuccess: () => {
          toast.success(archived ? t('detail.archive.archived') : t('detail.archive.restored'))
        },
        onError: (error) => {
          toast.error(t('detail.archive.failedTitle'), {
            description:
              error instanceof NetworkError
                ? t('common:errors.network')
                : t('common:errors.generic'),
          })
        },
      },
    )
  }

  const deleteVersion = ({ client, version }: NonNullable<typeof deleting>) => {
    saveAnamnesis.mutate(
      { client, update: (current) => removeVersion(current, version.id) },
      {
        onSuccess: () => {
          toast.success(t('anamnesis.deleted'))
        },
        onError: (error) => {
          toast.error(t('anamnesis.saveFailedTitle'), {
            description:
              error instanceof NetworkError
                ? t('common:errors.network')
                : isApiRequestError(error) && error.code === 'STALE_CLIENT'
                  ? t('staleClient')
                  : t('common:errors.generic'),
          })
        },
      },
    )
  }

  const sessionSaved = (
    session: SessionDetail,
    previousStart?: string,
    previousStatus?: SessionStatus,
  ) => {
    if (!previousStatus || (previousStatus === 'PROVISIONAL' && session.status === 'PLANNED')) {
      setReminder({ kind: 'new', sessions: [session] })
    } else if (previousStart?.slice(0, 16) !== session.startDate.slice(0, 16)) {
      setReminder({ kind: 'moved', sessions: [session] })
    }
    const to = `/agenda?${new URLSearchParams({
      vista: 'giorno',
      data: session.startDate.slice(0, 10),
      sessione: session.id,
    }).toString()}`
    toast.success(t('detail.quickActions.sessionSaved'), {
      action: {
        label: t('detail.quickActions.openInAgenda'),
        onClick: () => void navigate(to),
      },
    })
  }

  const packageSaved = (pkg: LessonPackage) => {
    toast.success(t('detail.quickActions.packageSaved'), {
      action: {
        label: t('detail.quickActions.openPackage'),
        onClick: () => void navigate(`/pacchetti/${encodeURIComponent(pkg.id)}`),
      },
    })
  }

  const StatusIcon = client.archived ? Archive : CheckCircle2

  return (
    <article aria-labelledby="client-name">
      <PageHeader
        title={name}
        titleId="client-name"
        leading={back}
        media={
          <ClientAvatar
            firstName={client.firstName}
            lastName={client.lastName}
            archived={client.archived}
            size={64}
          />
        }
        subtitle={
          <span
            className={cn(
              'inline-flex items-center gap-1.5 font-medium',
              client.archived ? 'text-muted-foreground' : 'text-success',
            )}
            data-testid="client-status"
          >
            <StatusIcon className="size-4" aria-hidden="true" />
            {client.archived ? t('detail.statusArchived') : t('detail.statusActive')}
          </span>
        }
        actions={
          <Button
            variant="ghost"
            className="px-3 font-semibold text-link"
            onClick={() => {
              editor.open('edit')
            }}
          >
            {t('common:actions.edit')}
          </Button>
        }
      />
      <div className="@container mx-auto max-w-[1200px] px-4 lg:px-8">
        <ClientSnapshot client={client} />
        {!client.archived && (
          <div
            role="group"
            aria-label={t('detail.quickActions.label')}
            className="mt-4 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:gap-3"
            data-testid="client-quick-actions"
          >
            <QuickAction
              icon={CalendarPlus}
              label={t('detail.quickActions.newAppointment')}
              onClick={() => {
                appointmentSheet.open('new')
              }}
            />
            <QuickAction
              icon={Layers}
              label={t('detail.quickActions.newPackage')}
              variant="outline"
              onClick={() => {
                packageSheet.open('new')
              }}
            />
            <WhatsAppButton clientId={client.id} name={name} phone={client.phone} />
          </div>
        )}
        <div className="mt-6 grid gap-4 @min-[720px]:grid-cols-2">
          <PersonalSection
            client={client}
            onComplete={() => {
              editor.open('edit')
            }}
          />
          <InfoSection client={client} services={services} />
          <AnamnesisSection
            client={client}
            versions={versions}
            onOpen={(id) => {
              anamnesisSheet.open(id)
            }}
            onNew={() => {
              anamnesisSheet.open('new')
            }}
            onDelete={(version) => setDeleting({ client, version })}
          />
          <BalanceSection client={client} />
        </div>

        <div className="mt-8 mb-4 space-y-2">
          <Button
            variant="outline"
            disabled={setArchived.isPending}
            onClick={() => {
              setConfirmArchive(true)
            }}
          >
            {client.archived ? (
              <ArchiveRestore aria-hidden="true" />
            ) : (
              <Archive aria-hidden="true" />
            )}
            {client.archived ? t('detail.archive.restore') : t('detail.archive.archive')}
          </Button>
          <p className="max-w-prose text-sm text-muted-foreground">{t('detail.archive.caption')}</p>
        </div>
      </div>

      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={
          client.archived
            ? t('detail.archive.confirmRestoreTitle')
            : t('detail.archive.confirmArchiveTitle')
        }
        description={t('detail.archive.confirmBody')}
        confirmLabel={
          client.archived ? t('detail.archive.confirmRestore') : t('detail.archive.confirmArchive')
        }
        onConfirm={toggleArchive}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        title={t('anamnesis.deleteTitle')}
        description={t('anamnesis.deleteBodyList')}
        confirmLabel={t('common:actions.delete')}
        destructive
        onConfirm={() => {
          if (deleting) deleteVersion(deleting)
          setDeleting(null)
        }}
      />
      <AnamnesisEditor client={client} />
      {!client.archived && (
        <>
          <SessionEditor clientId={client.id} onSaved={sessionSaved} />
          <ReminderPrompt
            request={reminder}
            onClose={() => {
              setReminder(null)
            }}
          />
          <PackageEditor clientId={client.id} onSaved={packageSaved} />
        </>
      )}
    </article>
  )
}
