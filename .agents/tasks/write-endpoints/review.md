# Write endpoints for Expenses, Services, Courses, Packages and Agenda (pass 2)

The change fills in the service bodies behind every write endpoint in scope. Each service resolves the target and every referenced id through the tenant-aware repositories (404 when unknown or foreign), applies the draft through a MapStruct `apply*Draft` method, and persists inside `@Transactional`. Enum JSON uses Java names, deleting a session physically removes its participants, and the Payments and Overview stubs answer 501. This pass checks the fixes for the seven pass-1 findings. All seven are resolved and covered by tests, and `./mvnw test` is green locally with 56 tests and 0 failures.

Watch for: re-enrolling without `notes` keeps the notes of the old enrollment (**confirmed**, minor). Enrollment is accepted on a deactivated course (**confirmed**, minor). Neither one blocks.

**Verdict**: APPROVED

## High-level view

The enrollment lifecycle now matches the `(course_id, client_id)` unique key. `enroll` looks up an existing row for that course and client. It answers 409 when the row is active and reactivates it when the row is inactive. It counts capacity only after both checks pass. The course row is read with `PESSIMISTIC_WRITE` in both `enroll` and `update`, so concurrent enrollments cannot exceed capacity and an update cannot shrink capacity below an enrollment that commits at the same moment. `update` rejects a `maxCapacity` below the active count.

Package ownership is now checked inside the tenant as well. A session participant or an enrollment whose `packageId` belongs to another client of the same studio answers 400. Phase 3 credit derivation therefore starts from data where a package and its client always match.

Business rules (course full, capacity below enrollments, package of another client, unavailability end not after start) throw `BusinessRuleException`. Its mapper returns an `ApiError` with status 400, or 409 for the duplicate enrollment. The restore POSTs declare `@Consumes(WILDCARD)`, and the tests now call them without a Content-Type. `TokenResponse.role` still returns the raw value, and PLAN.md records this as an explicit exception to the Java-name rule.

<details>
<summary>Issues (2)</summary>

1. **Re-enroll keeps stale notes** (confirmed): `applyEnrollmentDraft` ignores a null `notes`, so a reactivated enrollment keeps the notes of the previous one, while `packageId` and `joinedOn` are refreshed. Add `SET_TO_NULL` for `notes` on that mapping if a re-enrollment should start clean.
2. **Enrollment on a deactivated course** (confirmed): `enroll` does not check `course.active`, so clients can be enrolled in a course hidden from the default list. Reject with a `BusinessRuleException`, or accept it as intended.

</details>

<details><summary>Details</summary>

### Enrollment reactivation and its edges

```
POST /courses/{id}/participants
  findByIdForTenantForUpdate(courseId)    404, row locked
  requireClient / requirePackage          404; package.clientId != client → 400
  findByCourseAndClient                   active → 409
  countActiveByCourse >= maxCapacity      400 "Corso al completo."
  new row or reactivate existing          active = true, joinedOn = draft or now
```

Doing the 409 check before the capacity check matters: a duplicate enroll on a full course answers 409 instead of a misleading "full". A reactivated row goes through the same mapper as a new one. `packageId` is mapped with `SET_TO_NULL`, so it is cleared correctly, but `notes` falls under the class-level `IGNORE` strategy and keeps its old value when the draft omits it. `enroll` never reads `course.active`, so a deactivated course still accepts enrollments. `CourseWriteTest` covers reactivation, the 409, re-enrolling into a full course, capacity below active enrollments, and a package that belongs to another client.

### Test coverage

The suites cover the happy path of every write endpoint, Bean Validation 400s, `ApiError` bodies for business-rule 400/409, 404 for unknown, mismatched and foreign-studio ids with checks that nothing was written, the session delete cascade, Java-name enum output with raw-value input, bodiless restore POSTs, and 501 for the Payments and Overview stubs.

Not tested: the concurrent-enrollment lock (only reasoned about, since H2 single-request tests cannot exercise it), re-enrollment notes, and enrollment on a deactivated course.

</details>

<details>
<summary>File map</summary>

- `service/ExpenseService.java`: create, update, physical delete.
- `service/ServiceCatalogService.java`: service and rate create/update/archive/restore; a rate is checked against the service in the path.
- `service/CourseService.java`: course CRUD with locked capacity check, enrollment with reactivation/409, package-owner check, soft unenroll.
- `service/LessonPackageService.java`: purchase with tenant-checked client and `purchasedOn` default.
- `service/AgendaService.java`: session CRUD with reference checks, participant replace and delete cascade, participant CRUD with package-owner check, unavailability CRUD with a strict range check.
- `repository/CourseRepository.java`: `findByIdForTenantForUpdate` (pessimistic lock).
- `repository/CourseParticipantRepository.java`: `countActiveByCourse`, `findByCourseAndClient`.
- `repository/SessionParticipantRepository.java`: tenant-scoped `deleteBySession`.
- `resource/CourseResource.java`, `resource/ServiceCatalogResource.java`: `@Consumes(WILDCARD)` on the restore POSTs.
- `resource/error/BusinessRuleException*.java`: new rule exception and its `ApiError` mapper.
- `mapper/*Mapper.java`: `apply*Draft` methods.
- `model/enums/*.java`: `@JsonValue` removed, so output uses Java names.
- `PLAN.md`: write bullets ticked, decisions resolved, role exception and deferred Phase 3 bullets recorded.
- `src/test/.../*WriteTest.java`, `NotImplementedStubTest.java`: 40 new integration tests.

Full diff: `git -C /Users/pirrima001/coding/personal/saas-gestionale diff` plus the untracked files.

</details>
