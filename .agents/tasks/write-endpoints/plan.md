# Implementation Plan — write endpoints (Phase 2)

Repo: `/Users/pirrima001/coding/personal/saas-gestionale` (no worktree, work in place).
**Never run `git add`, `git commit`, `git push` or any staging/commit command.**

Baseline (verified): `./mvnw test` → EXIT 0, 16 tests green
(SchemaMappingTest 2, AuthFlowTest 4, ResourceRegistrationSmokeTest 6,
ResourceTenantIsolationTest 2, TenantIsolationTest 2).

## What already exists (do not rebuild)

- Resource interfaces and `*ResourceImpl` for every endpoint in scope are complete:
  they delegate to the service and return 201 (POST create) / 204 (DELETE, restore).
  Only the **service bodies** (plus mapper/repository helpers) are missing.
- `NotImplementedExceptionMapper` already maps `UnsupportedOperationException` → 501
  with `ApiError` ("Not Implemented"). Payment/Overview stubs already throw it, so they
  answer 501 today; only a test is missing.
- `ValidationExceptionMapper` maps `ConstraintViolationException` → 400 `ApiError`
  ("Validation Failed"); `@Valid` is already on every draft parameter.
- DB: `session_participant.session_id` FK has `onDelete=CASCADE`; it is the only table
  referencing `training_session`. No schema change is needed for this task.

## Decisions taken in this plan (implementer must not re-decide)

1. **Enum JSON = Java names**: remove `@JsonValue` from `raw()` in all six enums in
   `model/enums/` (AccountRole, ExpenseKind, InvoiceStatus, PackageKind, PaymentMethod,
   SessionStatus). Keep the `@JsonCreator fromJson` factories unchanged: they already
   accept both the Java name and the raw value case-insensitively, so existing clients
   sending raw values keep working while output becomes `COMPLETED`, `CARD`, ...
   Converters (`*_raw` columns) and `AccountRole.raw()` in the JWT stay unchanged
   (`RegisterAccountRequest.role` / `TokenResponse.role` are `String`, unaffected).
2. **Draft → entity mapping** via new MapStruct `applyDraft`-style methods following
   `ClientMapper.applyDraft`: `@BeanMapping(nullValuePropertyMappingStrategy = IGNORE)`
   (a null optional draft field keeps the entity default on create / current value on
   update), explicit `ignore = true` for `id`, `studioId`, `createdAt`, `updatedAt` and
   for state flags owned by archive/restore (`archived`, `active`). Nullable reference
   and date fields that a PUT must be able to clear use per-field
   `@Mapping(target = ..., nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.SET_TO_NULL)`:
   session `serviceId`, `courseId`, `invoiceDate`; course `serviceId`;
   session participant `packageId`; course participant `packageId`.
3. **Referenced ids**: every non-null referenced id in a draft is resolved with the
   owning repository's `findByIdForTenant` → `NotFoundException.of("<Entity>", id)` (404).
   Child ids in paths (rateId, participantId) must also belong to the parent in the path
   (`rate.serviceId.equals(serviceId)` etc.), else 404. Follow the existing private
   `requireX` helper pattern inside each service (no new shared class).
4. **Session update participants**: `SessionDraftDto.participants == null` → participants
   untouched; non-null → replace all (bulk-delete existing, insert the new list). The draft
   carries no participant ids, so per-item matching is impossible; per-participant edits
   use the `/participants/{participantId}` endpoints.
5. **Session delete**: require the session (404), bulk-delete its participants via the
   tenant repository, then delete the session entity. Physical delete, not CANCELLED.
6. **Business rules added only where the code's TODOs call for them**: course enroll
   rejects with 400 (`jakarta.ws.rs.BadRequestException`, as `AuthService` does) when active
   enrollments ≥ `maxCapacity`; unavailability create/update rejects with 400 when
   `endDate` is before `startDate`. Nothing else (no overlap checks, no duplicate checks).
7. **Deferred, documented in PLAN.md, not implemented**: client preference snapshot on
   session save, `preferredPackageId` update on purchase, overlap validation — Phase 3.
8. **Writes** are `@Transactional` (`jakarta.transaction.Transactional`) on the service
   methods, as in `ClientService`.

## Test conventions (for every new test class)

`@QuarkusTest` in `src/test/java/com/pirris/resource/`, RestAssured with
`ContentType.JSON`, `@TestSecurity(user=..., roles="user")` +
`@JwtSecurity(claims = @Claim(key = "studio_id", value = STUDIO))`, a studio UUID unique to
the class (not `aaaa…`, `bbbb…`, `cccc…`, `dddd…`, `eeee…` already used). Foreign-tenant
fixtures: insert inside `QuarkusTransaction.requiringNew().run(...)` by setting
`entity.studioId = UUID.fromString(OTHER_STUDIO)` and calling `entity.persist()` (test-only;
production code always goes through `TenantRepository`). Tests commit (no
`@TestTransaction`), as the existing isolation tests do.

---

- [ ] 1. Enum JSON as Java names + 501 test for remaining stubs.
      Remove `@JsonValue` (and its import) from `raw()` in the six enums; update the
      Javadoc on `fromJson` to say input accepts name or raw, output is the Java name.
      Add `NotImplementedStubTest`: authenticated GET on `/api/payments/balances`,
      `/api/payments/clients/{uuid}/balance`, `/unpaid`, `/statement`, `/api/overview`
      → 501 with `error == "Not Implemented"`.
      Files: `src/main/java/com/pirris/model/enums/{AccountRole,ExpenseKind,InvoiceStatus,PackageKind,PaymentMethod,SessionStatus}.java`,
      `src/test/java/com/pirris/resource/NotImplementedStubTest.java`
      Verify: `./mvnw test` — all 16 baseline tests + the new test pass.

- [ ] 2. Expenses write CRUD.
      `ExpenseMapper.applyDraft(@MappingTarget ExpenseModel, ExpenseDraftDto)`;
      `ExpenseService.create` (new model, applyDraft, `expenses.persistForTenant`, toDto),
      `update` (requireExpense, applyDraft), `delete` (`if (!expenses.deleteByIdForTenant(id)) throw NotFoundException.of("Expense", id)`).
      Test `ExpenseWriteTest`: POST 201 with `kind == "RECURRING"` (Java name) and input
      `"kind":"recurring"` also accepted; POST `{}` → 400; PUT changes fields; PUT/DELETE
      unknown id → 404; PUT/DELETE of a foreign-studio expense → 404 and the row is unchanged
      (re-read via repository/`findById` in a transaction); DELETE 204 then GET 404.
      Files: `mapper/ExpenseMapper.java`, `service/ExpenseService.java`,
      `src/test/java/com/pirris/resource/ExpenseWriteTest.java`
      Verify: `./mvnw test` — green.

- [ ] 3. Services and rates write CRUD.
      `ServiceCatalogMapper.applyServiceDraft(@MappingTarget TrainingServiceModel, TrainingServiceDraftDto)`
      and `applyRateDraft(@MappingTarget ServiceRateModel, ServiceRateDraftDto)` (ignore
      `serviceId`, `archived`). `ServiceCatalogService`: create/update return `detail(id)`-shaped
      DTO (service + all rates); archive/restore toggle `archived`; addRate (requireService,
      set `serviceId`, persistForTenant); updateRate/archiveRate/restoreRate via a new private
      `requireRate(serviceId, rateId)` (findByIdForTenant + `serviceId` match, else 404).
      Test `ServiceCatalogWriteTest`: create/update service, archive hides it from default
      list and restore brings it back; rate add/update/archive/restore (archived rate absent
      from `GET /services`, present with `archived=true` in `GET /services/{id}`); 400 on blank
      name; 404 for unknown service, unknown rate, rate of another service, foreign-studio
      service/rate.
      Files: `mapper/ServiceCatalogMapper.java`, `service/ServiceCatalogService.java`,
      `src/test/java/com/pirris/resource/ServiceCatalogWriteTest.java`
      Verify: `./mvnw test` — green.

- [ ] 4. Courses write CRUD + enrollments.
      `CourseMapper.applyDraft(@MappingTarget CourseModel, CourseDraftDto)` (ignore `active`;
      `serviceId` SET_TO_NULL) and `applyEnrollmentDraft(@MappingTarget CourseParticipantModel, CourseEnrollmentDraftDto)`
      (ignore `courseId`, `active`, `joinedOn`; `packageId` SET_TO_NULL).
      `CourseParticipantRepository.countActiveByCourse(UUID courseId)`.
      `CourseService` injects `TrainingServiceRepository`, `ClientRepository`,
      `LessonPackageRepository`: create/update (tenant-check `serviceId` when non-null) return
      `detail(id)`; deactivate/activate toggle `active`; enroll (requireCourse, require client,
      require package when non-null, capacity → 400, `joinedOn` default now, persistForTenant);
      unenroll (participant in tenant and `courseId` match else 404, `active = false`).
      Test `CourseWriteTest`: happy paths; deactivated course hidden from default list,
      restore re-shows it; unenroll removes it from detail participants; 400 for weekday 8 /
      blank name; 400 when capacity full (maxCapacity 1, second enroll); 404 for foreign-studio
      serviceId/clientId/packageId, unknown course, participant of another course.
      Files: `mapper/CourseMapper.java`, `repository/CourseParticipantRepository.java`,
      `service/CourseService.java`, `src/test/java/com/pirris/resource/CourseWriteTest.java`
      Verify: `./mvnw test` — green.

- [ ] 5. Package purchase.
      `LessonPackageMapper.applyPurchaseDraft(@MappingTarget LessonPackageModel, PackagePurchaseDraftDto)`
      (maps `clientId` and the other fields; ignores `purchasedOn`, which the service sets).
      `LessonPackageService.purchase`: requireClient(draft.clientId()), new model, applyDraft,
      `purchasedOn` default now, `packages.persistForTenant`, `mapper.toDto`. `@Transactional`.
      Test `LessonPackageWriteTest`: POST 201 with `paymentMethod == "CARD"`, `kind == "TIME"`,
      package then listed under `GET /packages?clientId=`; 400 when `paymentMethod`/`kind`
      missing; 404 for unknown and foreign-studio clientId.
      Files: `mapper/LessonPackageMapper.java`, `service/LessonPackageService.java`,
      `src/test/java/com/pirris/resource/LessonPackageWriteTest.java`
      Verify: `./mvnw test` — green.

- [ ] 6. Agenda: sessions, participants, unavailabilities.
      `AgendaMapper`: `applySessionDraft(@MappingTarget TrainingSessionModel, SessionDraftDto)`
      (serviceId/courseId/invoiceDate SET_TO_NULL; `participants` is not a target property),
      `applyParticipantDraft(@MappingTarget SessionParticipantModel, SessionParticipantDraftDto)`
      (ignore `sessionId`; `packageId` SET_TO_NULL), `applyUnavailabilityDraft(@MappingTarget UnavailabilityModel, UnavailabilityDraftDto)`.
      `SessionParticipantRepository.deleteBySession(UUID sessionId)` → `long`, using
      `delete("studioId = :sid and sessionId = :sessionId", Map.of("sid", tenant.currentStudioId(), "sessionId", sessionId))`
      (`tenant` is a package-private field of `TenantRepository`, reachable from the same
      package). Name the session parameter `sessionId`: `sid` is reserved for the tenant.
      `AgendaService` injects `ClientRepository`, `TrainingServiceRepository`,
      `CourseRepository`, `LessonPackageRepository`: createSession (check serviceId/courseId,
      each participant clientId/packageId, persist session then participants with `sessionId`),
      updateSession (decision 4), deleteSession (decision 5), add/update/removeParticipant
      (requireSession, participant must belong to the session, tenant-check client/package),
      create/update unavailability (end before start → 400), deleteUnavailability via
      `deleteByIdForTenant` → 404 when false. All return the existing detail DTOs.
      Test `AgendaWriteTest`: create session with `"status":"COMPLETED"` and one participant
      `"paymentMethod":"CARD"` → 201, body `status == "COMPLETED"`, `participants[0].paymentMethod == "CARD"`;
      raw input `"completed"` accepted, output `COMPLETED`; update replaces participants;
      add/update/remove participant; DELETE session → 204, GET session 404, and its participant
      rows are gone (count via `SessionParticipantRepository.listBySession` inside
      `QuarkusTransaction`); 400 for missing startDate, participant without clientId,
      unavailability end before start; 404 for foreign-studio client/package/service/course
      ids, foreign-studio session (PUT/DELETE), participant of another session; unavailability
      CRUD happy path + DELETE unknown → 404.
      Files: `mapper/AgendaMapper.java`, `repository/SessionParticipantRepository.java`,
      `service/AgendaService.java`, `src/test/java/com/pirris/resource/AgendaWriteTest.java`
      Verify: `./mvnw test` — green.

- [ ] 7. Update `PLAN.md` and stale comments.
      Tick every implemented write bullet in Phase 2 (Spese, Servizi, Pacchetti `POST`,
      Corsi write bullets, Agenda write bullets) and the area headers whose bullets are all
      done except Phase 3 ones (leave `🚧` where Phase 3 bullets remain). Replace the
      "Decisioni aperte" bullet with a checked one listing the three resolved decisions
      (enum JSON = Java names; DELETE session = physical delete with participants; stubs → 501).
      Update the Phase 2 intro sentence "`UnsupportedOperationException` → oggi 500" to 501.
      Add unchecked Phase 3 bullets for the deferred items in decision 7. Remove the
      "writes are stubs" sentences from the class Javadoc of the five services.
      Files: `PLAN.md`, the five services' class Javadoc.
      Verify: `./mvnw test` — green (final full run).

## Digest

Build/test: `./mvnw clean compile`, `./mvnw test` (Quarkus + Liquibase on H2 in-memory,
port 8081). Baseline green: 16 tests, EXIT 0.

- `model/enums/*.java` (6 enums): each has `@JsonValue public String raw()` and
  `@JsonCreator public static X fromJson(String)` → `RawEnums.parse` (accepts name or raw).
  Converters call `raw()`/`fromRaw` — untouched. Covered by new tests asserting names.
- `service/ExpenseService.java`: stubs `create(ExpenseDraftDto)`, `update(UUID, ExpenseDraftDto)`,
  `delete(UUID)`; has `requireExpense(UUID)`. Fields `expenses`, `mapper`.
- `service/ServiceCatalogService.java`: stubs `create`, `update`, `archive`, `restore`, `addRate`,
  `updateRate`, `archiveRate`, `restoreRate`; has `requireService`, `detail(id)` returns service
  with all rates via `rates.listByServices(List.of(id), true)`.
- `service/CourseService.java`: stubs `create`, `update`, `deactivate`, `activate`, `enroll`,
  `unenroll`; has `requireCourse`; `detail(id)` uses `participants.listActiveByCourse`.
- `service/LessonPackageService.java`: stub `purchase(PackagePurchaseDraftDto)`; has `requireClient`,
  `requirePackage`; fields `packages`, `clients`, `mapper`.
- `service/AgendaService.java`: stubs `createSession`, `updateSession`, `deleteSession`,
  `addParticipant`, `updateParticipant`, `removeParticipant`, `createUnavailability`,
  `updateUnavailability`, `deleteUnavailability`; has `requireSession`, `requireUnavailability`,
  `sessionDetail(id)` = `mapper.toSessionDetail(session, mapper.toParticipantDtos(participants.listBySession(id)))`.
- `mapper/{Expense,ServiceCatalog,Course,LessonPackage,Agenda}Mapper.java`: CDI MapStruct
  interfaces with read methods only; pattern for writes is `ClientMapper.applyDraft`
  (`@BeanMapping(nullValuePropertyMappingStrategy = IGNORE)` + ignores). MapStruct 1.6.3,
  unmapped target policy default (WARN). Entities use public fields; DTOs are records.
- `repository/TenantRepository.java`: `findByIdForTenant`, `queryForTenant(hql, sort, params)`
  (reserves `:sid`), `persistForTenant`, `deleteByIdForTenant` → boolean; `@Inject TenantContext tenant` (package-private).
- `repository/SessionParticipantRepository.java`: `listBySessions`, `listBySession` (param named
  `sessionId` because `sid` is reserved). Add `deleteBySession`.
- `repository/CourseParticipantRepository.java`: `listActiveByCourse`. Add `countActiveByCourse`.
- Resource interfaces/impls: complete for all endpoints, no changes needed.
- Draft validation: `ExpenseDraftDto` (`@NotBlank name`, `@NotNull date`, `@NotNull kind`);
  `TrainingServiceDraftDto`/`ServiceRateDraftDto` (`@NotBlank name`); `CourseDraftDto`
  (`@NotBlank name`, `@NotNull @Min(1) @Max(7) weekday`, `@NotNull startTime`);
  `CourseEnrollmentDraftDto` (`@NotNull clientId`); `PackagePurchaseDraftDto` (`@NotNull clientId, paymentMethod, kind`);
  `SessionDraftDto` (`@NotNull startDate`, `List<@Valid SessionParticipantDraftDto>`);
  `SessionParticipantDraftDto` (`@NotNull clientId`); `UnavailabilityDraftDto` (`@NotNull startDate, endDate`).
- Tests to model after: `ResourceTenantIsolationTest` (ordered, `QuarkusTransaction`,
  `@JwtSecurity` studio claim), `ResourceRegistrationSmokeTest`.
