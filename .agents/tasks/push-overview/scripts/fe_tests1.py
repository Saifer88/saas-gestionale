import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/features/agenda/domain/__tests__/draft.test.ts', [
    ("      priceCents: 5000,\n      durationMinutes: 60,\n      archived: false,\n",
     "      priceCents: 5000,\n      durationMinutes: 60,\n      sortOrder: 0,\n      archived: false,\n"),
    ("      priceCents: 4000,\n      durationMinutes: 45,\n      archived: false,\n",
     "      priceCents: 4000,\n      durationMinutes: 45,\n      sortOrder: 1,\n      archived: false,\n"),
])
sub('src/features/clients/domain/__tests__/draft.test.ts', [
    ("    joinedOn: '2024-05-06T00:00:00',\n    archived: false,\n    balanceCents: 0,\n    history: [],\n  } satisfies ClientDetail",
     "    joinedOn: '2024-05-06T00:00:00',\n    createdAt: '2024-05-06T09:00:00',\n    updatedAt: '2024-05-06T09:00:00',\n    archived: false,\n    balanceCents: 0,\n    history: [],\n  } satisfies ClientDetail"),
])
