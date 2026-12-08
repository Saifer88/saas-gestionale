package com.pirris.resource;

import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;

import com.pirris.support.Api;
import com.pirris.support.TestTokens;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.response.ValidatableResponse;

/**
 * Panoramica money figures on fixtures with hand-computed numbers (Swift
 * formulas): income split in neri/bianchi, expenses (one-time, recurring, week /
 * month / year-to-month / future), net profit, personal balance, best clients,
 * net hourly rate, period and time-zone boundaries and tenant isolation. Every
 * test runs in its own fresh studio, so figures never mix.
 *
 * <p>Calendar of the fixture: 2038-03-08 is a Monday; the reference day is
 * 2038-03-10 and the anchor is the same month unless a test says otherwise.</p>
 */
@QuarkusTest
class OverviewFinanceTest {

    private static String row(String clientId, long priceCents, boolean paid, boolean black, String packageId) {
        return """
                {"clientId":"%s","priceCents":%d,"packageId":%s,"paymentMethod":"CASH","paid":%s,"black":%s}"""
                .formatted(clientId, priceCents, packageId == null ? "null" : "\"" + packageId + "\"", paid, black);
    }

    private static String session(Api api, String service, String start, String status, int minutes,
            String... rows) {
        return api.json("""
                {"startDate":"%s","durationMinutes":%d,"serviceId":"%s","notes":"","status":"%s","participants":[%s]}"""
                .formatted(start, minutes, service, status, String.join(",", rows)))
                .when().post("/api/agenda/sessions").then().statusCode(201).extract().path("id");
    }

    private static String pack(Api api, String client, String service, long price, int capacity, String purchasedOn,
            boolean black) {
        return api.json("""
                {"clientId":"%s","serviceId":"%s","purchasedOn":"%s","priceCents":%d,"capacity":%d,
                 "paymentMethod":"CARD","kind":"LESSONS","black":%s}"""
                .formatted(client, service, purchasedOn, price, capacity, black))
                .when().post("/api/packages").then().statusCode(201).extract().path("id");
    }

    private static void expense(Api api, String date, long cents, String kind, String endDate, boolean personal) {
        api.json("""
                {"name":"Spesa","date":"%s","amountCents":%d,"kind":"%s","sourceKey":"","personal":%s,"endDate":%s}"""
                .formatted(date, cents, kind, personal, endDate == null ? "null" : "\"" + endDate + "\""))
                .when().post("/api/expenses").then().statusCode(201);
    }

    private static void taxPayment(Api api, String date, long cents) {
        api.json("""
                {"name":"Versamento tasse","date":"%s","amountCents":%d,"kind":"ONE_TIME",
                 "sourceKey":"","personal":false,"taxPayment":true}"""
                .formatted(date, cents))
                .when().post("/api/expenses").then().statusCode(201);
    }

    private static ValidatableResponse overview(Api api, String reference, String anchor) {
        var req = api.req().queryParam("reference", reference);
        if (anchor != null) {
            req = req.queryParam("anchor", anchor);
        }
        return req.when().get("/api/overview").then().statusCode(200);
    }

    @Test
    void monthlyNetAverageUsesInclusiveCalendarDaysFromFirstNonCancelledSession() {
        Api api = Api.newStudio();
        String client = api.client("Ada", "Media");
        String service = api.service("Lezione");
        session(api, service, "2024-01-01T10:00:00", "CANCELLED", 60, row(client, 0, false, true, null));
        session(api, service, "2024-02-28T10:00:00", "COMPLETED", 60, row(client, 30000, false, true, null));
        session(api, service, "2025-01-03T10:00:00", "COMPLETED", 60, row(client, 6000, false, true, null));

        overview(api, "2024-03-01", null).body("netMonthlyAverageCents", is(304400));
        overview(api, "2025-01-03", "2024-12-01").body("netMonthlyAverageCents", is(2965));
        overview(api, "2025-01-03", null).body("netMonthlyAverageCents", is(60880));
        overview(api, "2024-02-27", null).body("netMonthlyAverageCents", nullValue());
        overview(api, "2024-03-01", "2025-01-01").body("netMonthlyAverageCents", nullValue());
    }

    @Test
    void annualNetAndAverageUseTheSameElapsedPeriodRegardlessOfSelectedMonth() {
        Api api = Api.newStudio();
        String client = api.client("Ada", "Periodo");
        String service = api.service("Lezione");
        session(api, service, "2025-01-10T10:00:00", "COMPLETED", 60, row(client, 10000, false, true, null));
        session(api, service, "2025-03-16T10:00:00", "COMPLETED", 60, row(client, 20000, false, true, null));
        expense(api, "2025-03-15T23:59:00", 1000, "ONE_TIME", null, false);
        expense(api, "2025-03-16T00:00:00", 3000, "ONE_TIME", null, false);

        for (String anchor : new String[] { "2025-01-01", "2025-12-01" }) {
            overview(api, "2025-03-15", anchor)
                    .body("netProfit.year.blackCents", is(10000))
                    .body("netProfit.year.expensesCents", is(1000))
                    .body("netProfit.year.netCents", is(9000))
                    .body("netMonthlyAverageCents", is(4215));
        }
        overview(api, "2026-01-01", "2025-01-01")
                .body("netProfit.year.netCents", is(26000));
        overview(api, "2025-03-15", "2026-01-01")
                .body("netProfit.year.netCents", is(0))
                .body("netMonthlyAverageCents", nullValue());
    }

    /** The shared dataset described in the comments below; returns {Alfa, Beta, Gamma, Delta}. */
    private static String[] dataset(Api api) {
        String service = api.service("Overview");
        String alfa = api.client("Anna", "Alfa");
        String beta = api.client("Bruno", "Beta");
        String gamma = api.client("Carla", "Gamma");
        String delta = api.client("Dino", "Delta");

        // completed single lessons (white unless noted)
        session(api, service, "2038-03-08T10:00:00", "COMPLETED", 60, row(alfa, 4000, true, false, null));
        session(api, service, "2038-03-14T10:00:00", "COMPLETED", 60, row(beta, 1500, false, true, null)); // black
        session(api, service, "2038-03-20T10:00:00", "COMPLETED", 60, row(alfa, 2500, false, false, null));
        session(api, service, "2038-01-15T10:00:00", "COMPLETED", 60, row(alfa, 1000, true, false, null));
        session(api, service, "2038-02-10T10:00:00", "COMPLETED", 60, row(beta, 6000, true, true, null)); // black
        // period boundaries around March / week 03-08..03-14 / week 03-01..03-07 / year 2038
        session(api, service, "2038-04-01T00:00:00", "COMPLETED", 60, row(alfa, 700, false, false, null));
        session(api, service, "2038-02-28T23:59:00", "COMPLETED", 60, row(alfa, 300, false, false, null));
        session(api, service, "2038-03-15T00:00:00", "COMPLETED", 60, row(alfa, 111, false, false, null));
        session(api, service, "2038-03-07T23:59:00", "COMPLETED", 60, row(alfa, 222, false, false, null));
        session(api, service, "2037-12-31T23:59:00", "COMPLETED", 60, row(alfa, 999, false, false, null));
        session(api, service, "2039-01-01T00:00:00", "COMPLETED", 60, row(alfa, 888, false, false, null));
        // white package bought in the reference week
        String packageId = pack(api, gamma, service, 9000, 5, "2038-03-09T09:00:00", false);
        // covered by the package: no income
        session(api, service, "2038-03-09T10:00:00", "COMPLETED", 60, row(gamma, 0, false, false, packageId));
        // planned lessons: forecast after the reference day, best clients in March
        session(api, service, "2038-03-25T10:00:00", "PLANNED", 60, row(alfa, 1000, true, false, null));
        session(api, service, "2038-03-12T10:00:00", "PLANNED", 60, row(delta, 1500, false, false, null));
        // provisional and cancelled never count
        session(api, service, "2038-03-26T10:00:00", "PROVISIONAL", 60, row(beta, 9999, false, false, null));
        session(api, service, "2038-03-27T10:00:00", "CANCELLED", 60, row(beta, 8888, false, false, null));

        // business expenses
        expense(api, "2038-03-10T10:00:00", 5000, "ONE_TIME", null, false);
        expense(api, "2038-03-20T10:00:00", 2000, "ONE_TIME", null, false);
        expense(api, "2038-04-01T00:00:00", 700, "ONE_TIME", null, false);
        expense(api, "2038-03-01T00:00:00", 300, "ONE_TIME", null, false);
        expense(api, "2038-02-28T23:59:00", 100, "ONE_TIME", null, false);
        expense(api, "2038-12-15T10:00:00", 400, "ONE_TIME", null, false);
        expense(api, "2038-01-20T10:00:00", 1000, "RECURRING", null, false);
        expense(api, "2038-02-10T10:00:00", 2000, "RECURRING", "2038-03-31", false);
        // personal expenses
        expense(api, "2038-03-12T10:00:00", 800, "ONE_TIME", null, true);
        expense(api, "2038-01-05T10:00:00", 600, "RECURRING", null, true);
        expense(api, "2038-05-01T10:00:00", 50, "ONE_TIME", null, true);
        return new String[] { alfa, beta, gamma, delta };
    }

    @Test
    void packageFeeFollowsPaidStatePriceMethodAndPurchaseMonth() {
        Api api = Api.newStudio();
        String pkg = pack(api, api.client("Ada", "Carta"), api.service("Studio"),
                1250, 3, "2038-03-31T23:59:00", false);
        String draft = """
                {"priceCents":%d,"paymentMethod":"%s","paid":%s,"purchasedOn":"%s"}""";
        String march = "2038-03-31T23:59:00";
        String april = "2038-04-01T00:00:00";
        api.req().get("/api/expenses").then().body("size()", is(0));
        overview(api, "2038-03-10", null).body("income.monthCents", is(1250))
                .body("personal.month.receivableCents", is(1250))
                .body("personal.month.balanceCents", is(0));
        api.json(draft.formatted(1250, "CARD", true, march)).put("/api/packages/{id}", pkg).then().statusCode(200);
        overview(api, "2038-03-10", null).body("income.monthCents", is(1250))
                .body("personal.month.receivableCents", is(0))
                .body("personal.month.balanceCents", is(1222));
        String id = api.req().get("/api/expenses").then().body("size()", is(1))
                .body("[0].amountCents", is(28)).extract().path("[0].id");
        api.json(draft.formatted(3300, "STRIPE", true, april)).put("/api/packages/{id}", pkg).then().statusCode(200);
        overview(api, "2038-03-10", null).body("income.yearCents", is(3300))
                .body("personal.year.balanceCents", is(0));
        api.req().get("/api/expenses?to=2038-03-31").then().body("size()", is(0));
        api.req().get("/api/expenses?from=2038-04-01").then().body("size()", is(1))
                .body("[0].id", is(id)).body("[0].amountCents", is(75));
        api.json(draft.formatted(3300, "PAYPAL", true, april)).put("/api/packages/{id}", pkg).then().statusCode(200);
        api.req().get("/api/expenses/{id}", id).then().statusCode(404);
        api.json(draft.formatted(0, "CARD", true, april)).put("/api/packages/{id}", pkg).then().statusCode(200);
        api.req().get("/api/expenses").then().body("size()", is(0));
    }

    @Test
    void settlingASingleLessonCreatesOneReadOnlyFeeWithoutChangingGrossIncome() {
        Api api = Api.newStudio();
        String client = api.client("Ada", "Carta");
        String service = api.service("Lezione");
        String sessionId = session(api, service, "2038-03-08T10:00:00", "COMPLETED", 60,
                row(client, 3300, false, false, null).replace("CASH", "STRIPE"));
        String day = "/api/expenses?from=2038-03-08&to=2038-03-08";
        int before = overview(api, "2038-03-10", null).body("expenses.monthCents", is(0))
                .body("personal.month.balanceCents", is(0))
                .extract().path("netProfit.month.netCents");
        String participant = api.req().get("/api/payments/clients/{id}/unpaid", client)
                .then().statusCode(200).extract().path("[0].participantId");
        for (int i = 0; i < 2; i++) {
            api.json("{\"participantIds\":[\"" + participant + "\"]}")
                    .post("/api/payments/clients/{id}/settle", client).then().statusCode(200);
        }
        String fee = api.req().get(day).then().statusCode(200).body("size()", is(1))
                .body("[0].sourceKey", is("expense:fee:session:" + sessionId + ":" + client))
                .body("[0].kind", is("ONE_TIME")).body("[0].personal", is(false))
                .body("[0].amountCents", is(75)).extract().path("[0].id");
        api.req().get("/api/expenses/{id}", fee).then().statusCode(200);
        Api.newStudio().req().get("/api/expenses/{id}", fee).then().statusCode(404);
        api.req().delete("/api/expenses/{id}", fee).then().statusCode(409);
        overview(api, "2038-03-10", null).body("income.monthCents", is(3300))
                .body("personal.month.balanceCents", is(3225))
                .body("expenses.monthCents", is(75)).body("netProfit.month.netCents", is(before - 75));
        api.req().delete("/api/agenda/sessions/{id}", sessionId).then().statusCode(204);
        api.req().get("/api/expenses/{id}", fee).then().statusCode(404);
    }

    @Test
    void incomeExpensesNetProfitAndPersonalBalanceOnTheKnownDataset() {
        Api api = Api.newStudio();
        dataset(api);

        overview(api, "2038-03-10", null)
                .body("period.anchor", is("2038-03-10"))
                .body("period.weekStart", is("2038-03-08"))
                .body("period.monthStart", is("2038-03-01"))
                .body("period.yearStart", is("2038-01-01"))
                // week 03-08..14: 4000 + 1500 + package 9000
                .body("income.weekCents", is(14_500))
                // month: week + 2500 + 111 (03-15 00:00) + 222 (03-07 23:59)
                .body("income.monthCents", is(17_333))
                // year: month + 1000 + 6000 + 300 (02-28 23:59) + 700 (04-01 00:00); 2037 and 2039 excluded
                .body("income.yearCents", is(25_333))
                // planned from 2038-03-10: 1000 + 1500 (provisional excluded)
                .body("income.forecastCents", is(2_500))
                // business expenses
                .body("expenses.weekCents", is(5_000))
                .body("expenses.monthCents", is(10_300))
                .body("expenses.yearCents", is(14_400))
                .body("expenses.futureCents", is(10_100))
                // net profit of the month: black 1.500, white 15.833
                .body("netProfit.month.blackCents", is(1_500))
                .body("netProfit.month.whiteCents", is(15_833))
                .body("netProfit.month.rivalsaCents", is(633))
                .body("netProfit.month.inpsCents", is(3_091))
                .body("netProfit.month.taxCents", is(438))
                .body("netProfit.month.expensesCents", is(10_300))
                .body("netProfit.month.netCents", is(2_871))
                // year through 03-10: black 6.000, white 14.522
                .body("netProfit.year.blackCents", is(6_000))
                .body("netProfit.year.whiteCents", is(14_522))
                .body("netProfit.year.rivalsaCents", is(581))
                .body("netProfit.year.inpsCents", is(2_835))
                .body("netProfit.year.taxCents", is(402))
                .body("netProfit.year.expensesCents", is(12_400))
                .body("netProfit.year.netCents", is(4_304))
                // personal: month 800 + 600, year 800 + 3 × 600 (the May expense is outside)
                .body("personal.month.personalExpensesCents", is(1_400))
                .body("personal.month.balanceCents", is(-6_700))
                .body("personal.month.paidIncomeCents", is(5_000))
                .body("personal.year.paidIncomeCents", is(12_000))
                .body("personal.month.receivableCents", is(13_333))
                .body("personal.year.receivableCents", is(13_633))
                .body("personal.year.personalExpensesCents", is(2_600))
                .body("personal.year.balanceCents", is(-5_000));
    }

    @Test
    void actualTaxPaymentsReducePersonalCashBalanceWithoutChangingOperatingNet() {
        Api api = Api.newStudio();
        dataset(api);
        taxPayment(api, "2038-03-18T10:00:00", 1_100);

        overview(api, "2038-03-10", null)
                .body("expenses.monthCents", is(10_300))
                .body("netProfit.month.netCents", is(2_871))
                .body("personal.month.personalExpensesCents", is(1_400))
                .body("personal.month.taxPaymentsCents", is(1_100))
                .body("personal.month.balanceCents", is(-7_800));
    }

    @Test
    void previousMonthAnchorMovesPeriodFiguresButNotTheForecast() {
        Api api = Api.newStudio();
        dataset(api);

        overview(api, "2038-03-10", "2038-02-10")
                .body("period.anchor", is("2038-02-10"))
                .body("period.weekStart", is("2038-02-08"))
                .body("period.monthStart", is("2038-02-01"))
                // February: 6000 (black) + 300 (02-28 23:59)
                .body("income.monthCents", is(6_300))
                .body("income.forecastCents", is(2_500))
                // February expenses: 100 + recurring 1000 + 2000 on 02-01
                .body("expenses.monthCents", is(3_100))
                // year capped at the end of February: 100 + 2 × 1000 + 2000
                .body("expenses.yearCents", is(4_100))
                // from March: 5000 + 2000 + 700 + 300 + 400 one-time, 10 × 1000 and 1 × 2000 recurring
                .body("expenses.futureCents", is(20_400))
                // net: black 6.000, white 300 -> base 288, rivalsa 12, inps 59, tax 8
                .body("netProfit.month.blackCents", is(6_000))
                .body("netProfit.month.whiteCents", is(300))
                .body("netProfit.month.rivalsaCents", is(12))
                .body("netProfit.month.inpsCents", is(59))
                .body("netProfit.month.taxCents", is(8))
                .body("netProfit.month.netCents", is(3_121))
                // personal: only the recurring 600 of February
                .body("personal.month.personalExpensesCents", is(600))
                .body("personal.month.balanceCents", is(2_300));
    }

    @Test
    void weekContainingTheFirstOfTheMonthCountsRecurringExpensesAndEdgeEvents() {
        Api api = Api.newStudio();
        dataset(api);

        // week 03-01..03-07 (Mon..Sun): 300 on 03-01 00:00 + recurring 1000 + 2000 of the 1st;
        // the 02-28 23:59 expense belongs to the previous week
        overview(api, "2038-03-10", "2038-03-02")
                .body("period.weekStart", is("2038-03-01"))
                .body("expenses.weekCents", is(3_300))
                // income of that week: only 222 on 03-07 23:59
                .body("income.weekCents", is(222));
    }

    @Test
    void bestClientsOfMonthAndYearRankedWithNameTieBreak() {
        Api api = Api.newStudio();
        String[] c = dataset(api);

        overview(api, "2038-03-10", null)
                // March: Gamma package 9000, Alfa 4000+2500+111+222+1000 = 7833, then Beta 1500 and Delta 1500
                // tie -> by name (Beta < Delta), cut at three; provisional/cancelled/package lessons ignored
                .body("bestClients.month.size()", is(3))
                .body("bestClients.month[0].clientId", is(c[2]))
                .body("bestClients.month[0].totalCents", is(9_000))
                .body("bestClients.month[1].clientId", is(c[0]))
                .body("bestClients.month[1].totalCents", is(7_833))
                .body("bestClients.month[2].clientId", is(c[1]))
                .body("bestClients.month[2].totalCents", is(1_500))
                // year 2038: Alfa 7833 + 1000 + 300 + 700 = 9833, Gamma 9000, Beta 1500 + 6000 = 7500
                .body("bestClients.year.size()", is(3))
                .body("bestClients.year[0].clientId", is(c[0]))
                .body("bestClients.year[0].totalCents", is(9_833))
                .body("bestClients.year[1].clientId", is(c[2]))
                .body("bestClients.year[1].totalCents", is(9_000))
                .body("bestClients.year[2].clientId", is(c[1]))
                .body("bestClients.year[2].totalCents", is(7_500));
    }

    @Test
    void bestClientsExcludeZeroTotalsAndPackageLessons() {
        Api api = Api.newStudio();
        String service = api.service("Zero");
        String free = api.client("Zero", "Gratis");
        String paying = api.client("Paga", "Cliente");
        String packageId = pack(api, free, service, 0, 5, "2038-03-02T09:00:00", false);
        session(api, service, "2038-03-03T10:00:00", "COMPLETED", 60, row(free, 0, false, false, packageId));
        session(api, service, "2038-03-04T10:00:00", "COMPLETED", 60, row(paying, 4000, false, false, null));

        overview(api, "2038-03-10", null)
                .body("bestClients.month.size()", is(1))
                .body("bestClients.month[0].clientId", is(paying));
    }

    @Test
    void netHourlyRateOverAllCompletedSessions() {
        Api api = Api.newStudio();
        String service = api.service("Hourly");
        String a = api.client("Ora", "Alfa");
        String b = api.client("Ora", "Beta");
        // package worth 10000 / 4 lessons = 2500 per lesson
        String packageId = pack(api, b, service, 10_000, 4, "2038-01-02T09:00:00", false);
        session(api, service, "2038-01-10T10:00:00", "COMPLETED", 60, row(a, 5000, false, false, null)); // 5000 / 60'
        session(api, service, "2038-01-11T10:00:00", "COMPLETED", 30, row(a, 2000, false, false, null),
                row(b, 0, false, false, packageId)); // 4500 / 30'
        // sum 0: skipped, and its minutes do not count
        session(api, service, "2038-01-12T10:00:00", "COMPLETED", 60, row(a, 0, false, false, null));
        String timed = api.json("""
                {"clientId":"%s","serviceId":"%s","kind":"TIME","capacity":1,"priceCents":12000,
                 "paymentMethod":"CARD","purchasedOn":"2038-01-01T00:00:00","expiresOn":"2038-02-01T00:00:00"}"""
                .formatted(a, service)).post("/api/packages").then().statusCode(201).extract().path("id");
        session(api, service, "2038-01-14T10:00:00", "COMPLETED", 60, row(a, 0, false, false, timed));
        // not completed: ignored
        session(api, service, "2038-01-13T10:00:00", "PLANNED", 60, row(a, 7000, false, false, null));

        // (5000 + 4500) cents over 90 minutes = 9500 × 60 / 90 = 6333,33 -> 6333
        overview(api, "2038-03-10", null).body("netHourlyCents", is(6_333));
    }

    @Test
    void netHourlyRateRoundsHalfUpAndIsNullWithoutValidHours() {
        Api empty = Api.newStudio();
        overview(empty, "2038-03-10", null).body("netHourlyCents", nullValue());

        Api api = Api.newStudio();
        String service = api.service("Half");
        String a = api.client("Mezzo", "Alfa");
        // 5 cents in 40 minutes = 7,5 -> 8
        session(api, service, "2038-01-10T10:00:00", "COMPLETED", 40, row(a, 5, false, false, null));
        overview(api, "2038-03-10", null).body("netHourlyCents", is(8));
    }

    @Test
    void unpaidByClientIsSortedByTotalThenByName() {
        Api api = Api.newStudio();
        String service = api.service("Unpaid");
        String zeta = api.client("Zeta", "Zeta");
        String alfa = api.client("Alfa", "Alfa");
        String big = api.client("Grande", "Grande");
        session(api, service, "2038-01-10T10:00:00", "COMPLETED", 60, row(zeta, 1000, false, false, null));
        session(api, service, "2038-01-11T10:00:00", "COMPLETED", 60, row(alfa, 1000, false, false, null));
        session(api, service, "2038-01-12T10:00:00", "COMPLETED", 60, row(big, 3000, false, false, null));
        session(api, service, "2038-01-13T10:00:00", "COMPLETED", 60, row(big, 500, false, false, null));
        session(api, service, "2038-01-14T10:00:00", "COMPLETED", 60, row(zeta, 400, true, false, null));
        api.json("""
                {"clientId":"%s","serviceId":"%s","purchasedOn":"2038-01-01T10:00:00","priceCents":8099,
                 "capacity":5,"paymentMethod":"CARD","kind":"LESSONS","paid":false}""".formatted(big, service))
                .when().post("/api/packages").then().statusCode(201);
        api.json("""
                {"clientId":"%s","serviceId":"%s","purchasedOn":"2038-01-02T10:00:00","priceCents":2300,
                 "capacity":1,"paymentMethod":"CARD","kind":"LESSONS","paid":false}""".formatted(big, service))
                .when().post("/api/packages").then().statusCode(201);

        var unpaid = api.req().when().get("/api/overview/unpaid").then().statusCode(200)
                .body("size()", is(3))
                .body("[0].clientId", is(big))
                .body("[0].clientName", is("Grande Grande"))
                .body("[0].sessionCount", is(2))
                .body("[0].lessonCents", is(3_500))
                .body("[0].packageCount", is(2))
                .body("[0].packageCents", is(10_399))
                .body("[0].totalCents", is(13_899))
                .body("[1].clientId", is(alfa))
                .body("[2].clientId", is(zeta))
                .extract().jsonPath().getList("$");
        overview(api, "2038-03-10", null).body("unpaidByClient", is(unpaid));
        api.req().queryParam("includeUnpaid", false)
                .when().get("/api/overview").then().statusCode(200)
                .body("$", not(hasKey("unpaidByClient")));
        Api.newStudio().req().when().get("/api/overview/unpaid").then().statusCode(200)
                .body("$", empty());
    }

    @Test
    void conversionTableCarriesParametersAndFixedRows() {
        Api api = Api.newStudio();
        overview(api, "2038-03-10", null)
                .body("conversions.params.rivalsaBps", is(400))
                .body("conversions.params.coefficientBps", is(7_800))
                .body("conversions.params.inpsRateBps", is(2_607))
                .body("conversions.params.taxRateBps", is(500))
                .body("conversions.params.cardFeeBps", is(140))
                .body("conversions.params.cardFeeFixedCents", is(10))
                .body("conversions.params.stripeFeeBps", is(150))
                .body("conversions.params.stripeFeeFixedCents", is(25))
                .body("conversions.rows.size()", is(4))
                .body("conversions.rows[0].grossCents", is(60_000))
                .body("conversions.rows[0].cashCents", is(60_000))
                .body("conversions.rows[0].whiteCents", is(44_226))
                .body("conversions.rows[0].cardCents", is(43_376))
                .body("conversions.rows[0].stripeCents", is(43_301))
                .body("conversions.rows[1].whiteCents", is(33_169))
                .body("conversions.rows[2].cardCents", is(4_329))
                .body("conversions.rows[3].stripeCents", is(2_863));
    }

    @Test
    void studioWithoutDataHasZeroFigures() {
        Api api = Api.newStudio();
        overview(api, "2038-03-10", null)
                .body("income.yearCents", is(0))
                .body("expenses.futureCents", is(0))
                .body("netProfit.year.netCents", is(0))
                .body("personal.year.balanceCents", is(0))
                .body("bestClients.month", empty())
                .body("unpaidByClient", empty());
    }

    @Test
    void otherStudiosDataNeverLeaksIn() {
        Api owner = Api.newStudio();
        dataset(owner);
        Api other = Api.newStudio();

        overview(other, "2038-03-10", null)
                .body("income.weekCents", is(0))
                .body("income.monthCents", is(0))
                .body("income.yearCents", is(0))
                .body("income.forecastCents", is(0))
                .body("expenses.yearCents", is(0))
                .body("expenses.futureCents", is(0))
                .body("netProfit.month.netCents", is(0))
                .body("personal.year.personalExpensesCents", is(0))
                .body("bestClients.year", empty())
                .body("unpaidByClient", empty())
                .body("netHourlyCents", nullValue());
        // and the owner still sees its own
        overview(owner, "2038-03-10", null).body("income.yearCents", is(25_333));
    }

    @Test
    void referenceDefaultsToTodayInTheStudioTimeZone() {
        ZoneId ahead = ZoneId.of("Pacific/Kiritimati"); // UTC+14
        ZoneId behind = ZoneId.of("Pacific/Pago_Pago"); // UTC-11
        Api east = new Api(TestTokens.newAccount(TestTokens.newStudio(ahead.getId())));
        Api west = new Api(TestTokens.newAccount(TestTokens.newStudio(behind.getId())));

        LocalDate eastBefore = LocalDate.now(ahead);
        LocalDate westBefore = LocalDate.now(behind);
        String eastAnchor = east.req().when().get("/api/overview").then().statusCode(200)
                .extract().path("period.anchor");
        String westAnchor = west.req().when().get("/api/overview").then().statusCode(200)
                .extract().path("period.anchor");
        LocalDate eastAfter = LocalDate.now(ahead);
        LocalDate westAfter = LocalDate.now(behind);

        assertTrue(eastAnchor.equals(eastBefore.toString()) || eastAnchor.equals(eastAfter.toString()),
                "east anchor " + eastAnchor);
        assertTrue(westAnchor.equals(westBefore.toString()) || westAnchor.equals(westAfter.toString()),
                "west anchor " + westAnchor);
        // 25 hours apart: the two studios are never on the same calendar day
        assertNotEquals(eastAnchor, westAnchor);
        assertTrue(LocalDate.parse(eastAnchor).isAfter(LocalDate.parse(westAnchor)));
    }

    @Test
    void anchorDefaultsToTheReferenceDay() {
        Api api = Api.newStudio();
        overview(api, "2038-03-10", null)
                .body("period.anchor", is("2038-03-10"))
                .body("period.weekStart", not("2038-03-09"));
    }
}
