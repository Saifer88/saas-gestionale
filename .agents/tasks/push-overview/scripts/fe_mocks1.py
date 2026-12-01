import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/mocks/handlers/packages.ts', [(
    " * `LessonPackageResource` (list, detail, purchase) plus the GAP edit/delete of Swift\n * `PackageEditor`.",
    " * `LessonPackageResource` (list, detail, purchase, edit, delete: Swift `PackageEditor`).")])
sub('src/mocks/handlers/agenda.ts', [
    ("/** GAP endpoints of the Agenda (mocked even against the real backend). */\nexport const agendaGapHandlers = [\n  // GAP: session list",
     "/** `GET /agenda/sessions`. */\nexport const agendaSessionListHandlers = [\n  // Session list"),
    (" * GAP `GET /agenda/sessions` list. Rules", " * `GET /agenda/sessions` list. Rules"),
    ("; the client preference snapshot after a create is a GAP too.",
     "; the client preference snapshot after a create is stored like the backend does."),
])
sub('src/mocks/index.ts', [
    ("import { agendaGapHandlers, agendaHandlers }", "import { agendaHandlers, agendaSessionListHandlers }"),
    ("import { packageGapHandlers, packageHandlers }", "import { packageEditHandlers, packageHandlers }"),
    ("""/** Endpoints the backend does not have yet (BACKEND_GAPS.md): mocked even against the real backend in dev. */
export const gapHandlers = [
  ...notificationHandlers,
  ...pushHandlers,
  ...agendaGapHandlers,
  ...packageGapHandlers,
]
/** Every mocked endpoint: the backend contract (OpenAPI snapshot) plus the gaps. */""",
     """/**
 * Endpoints the backend does not have yet (BACKEND_GAPS.md): mocked even against the real
 * backend in `npm run dev:backend`. Empty today: every endpoint the frontend uses exists.
 */
export const gapHandlers: typeof handlers = []
/** Every mocked endpoint (`./dev.sh --mock`, tests, e2e): the backend contract (OpenAPI snapshot). */"""),
    ("""  ...agendaHandlers,
  ...packageHandlers,
  ...courseHandlers,
  ...gapHandlers,
]""", """  ...agendaHandlers,
  ...agendaSessionListHandlers,
  ...packageHandlers,
  ...packageEditHandlers,
  ...courseHandlers,
  ...notificationHandlers,
  ...pushHandlers,
  ...overviewHandlers,
  ...gapHandlers,
]"""),
    ("import { notificationHandlers } from './handlers/notifications'",
     "import { notificationHandlers } from './handlers/notifications'\nimport { overviewHandlers } from './handlers/overview'"),
])
sub('src/mocks/handlers/courses.ts', [
    ("""    serviceId: course.serviceId,
    active: course.active,
  }
}
function detail""", """    serviceId: course.serviceId,
    active: course.active,
    enrolledCount: activeEnrollments(db, course.id).length,
  }
}
function detail"""),
    ("function summary(course: MockCourse): CourseSummary {", "function summary(db: MockDb, course: MockCourse): CourseSummary {"),
    (" * `CourseService`. Two GAPs: an enrollment is propagated", " * `CourseService`. Two rules: an enrollment is propagated"),
    ("          // GAP: an enrollment", "          // An enrollment"),
    ("      // GAP: propagate", "      // Propagate"),
    ("      // GAP: remove", "      // Remove"),
])
sub('src/mocks/handlers/expenses.ts', [
    ("    // GAP: the real backend does not guard automatic fees yet (Swift `deleteExpense` does).\n",
     "    // Automatic fees are read-only (Swift `deleteExpense`).\n")])
sub('src/mocks/handlers/clients.ts', [
    ("`birthDate` with null (all GAPs on the real backend).", "`birthDate` with null (the backend does the same).")])
