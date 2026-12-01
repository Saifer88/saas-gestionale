import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/features/overview/OverviewPage.tsx', [(
    'className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive tabular"',
    'className="text-sm text-muted-foreground tabular"')])
sub('../.agents/tasks/frontend-phase2/plan.md', [("- No invoices (Contabilità out of scope);",
    "- No invoices (Contabilità, fatture e report: rinviato su richiesta dell'utente);")])
sub('../.agents/tasks/frontend-phase2/final-report.md', [("- No invoices (Contabilità is out of scope)",
    "- No invoices (Contabilità, fatture e report: rinviato su richiesta dell'utente)")])
sub('README.md', [
    ("`notifications.types.<chiave>.{title,description,option}`.", "`notifications.types.<chiave>.{title,description,option,test}`."),
    ("4. Mock (`src/mocks/handlers/notifications.ts`) e `BACKEND_GAPS.md`: default e validazione del\n   nuovo campo; lato backend servono la preferenza e il job che invia la push.",
     "4. Mock (`src/mocks/handlers/notifications.ts`): default e validazione del nuovo campo; lato\n   backend servono il campo in `NotificationPreferencesDto` e il job che invia la push."),
])
