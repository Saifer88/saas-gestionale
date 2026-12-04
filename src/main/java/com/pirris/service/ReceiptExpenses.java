package com.pirris.service;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import com.pirris.model.ExpenseModel;
import com.pirris.model.LessonPackageModel;
import com.pirris.model.SessionParticipantModel;
import com.pirris.model.enums.PaymentMethod;
import com.pirris.repository.ExpenseRepository;
import com.pirris.repository.LessonPackageRepository;
import com.pirris.repository.SessionParticipantRepository;
import com.pirris.repository.TrainingSessionRepository;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

/** One read model for the expense list and every expense-based report. Never persists fees. */
@ApplicationScoped
public class ReceiptExpenses {
    public static final String PREFIX = "expense:fee:";
    @Inject ExpenseRepository expenses;
    @Inject LessonPackageRepository packages;
    @Inject SessionParticipantRepository participants;
    @Inject TrainingSessionRepository sessions;
    @Inject OverviewTaxCalculator calculator;

    public static String packageKey(UUID id) {
        return PREFIX + "package:" + id;
    }

    public static String sessionKey(UUID session, UUID client) {
        return PREFIX + "session:" + session + ":" + client;
    }

    public List<ExpenseModel> list(LocalDateTime from, LocalDateTime to) {
        var paid = participants.listCompletedSingleLessons(null, true).stream()
                .filter(p -> p.priceCents > 0 && electronic(p.paymentMethod)).toList();
        var dates = sessions.listByIds(paid.stream().map(p -> p.sessionId).distinct().toList()).stream()
                .collect(Collectors.toMap(s -> s.id, s -> s.startDate));
        return project(from, to, packages.listAllSorted(), paid, dates);
    }

    List<ExpenseModel> project(LocalDateTime from, LocalDateTime to, List<LessonPackageModel> purchases,
            List<SessionParticipantModel> attendees, Map<UUID, LocalDateTime> completedDates) {
        var rows = new ArrayList<ExpenseModel>();
        var snapshots = new HashMap<String, UUID>();
        for (var expense : expenses.listForProjection(from, to)) {
            String key = expense.sourceKey.toLowerCase(Locale.ROOT);
            if (key.startsWith(PREFIX + "package:") || key.startsWith(PREFIX + "session:")) {
                snapshots.putIfAbsent(key, expense.id);
            } else if (within(expense.date, from, to)) {
                rows.add(expense);
            }
        }
        for (var p : purchases) {
            if (p.paid && within(p.purchasedOn, from, to)) {
                add(rows, snapshots, packageKey(p.id), p.paymentMethod, p.priceCents, p.purchasedOn, "pacchetto");
            }
        }
        for (var p : attendees) {
            var date = completedDates.get(p.sessionId);
            if (p.paid && p.packageId == null && date != null && within(date, from, to)) {
                add(rows, snapshots, sessionKey(p.sessionId, p.clientId), p.paymentMethod, p.priceCents, date, "lezione");
            }
        }
        rows.sort(Comparator.comparing((ExpenseModel e) -> e.date).reversed().thenComparing(e -> e.id));
        return rows;
    }

    private static boolean within(LocalDateTime date, LocalDateTime from, LocalDateTime to) {
        return (from == null || !date.isBefore(from)) && (to == null || date.isBefore(to));
    }

    private static boolean electronic(PaymentMethod method) {
        return method == PaymentMethod.CARD || method == PaymentMethod.STRIPE;
    }

    private void add(List<ExpenseModel> rows, Map<String, UUID> snapshots, String key, PaymentMethod method,
            long gross, LocalDateTime date, String origin) {
        if (gross <= 0 || !electronic(method)) return;
        var fee = new ExpenseModel();
        fee.id = snapshots.getOrDefault(key, UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)));
        fee.sourceKey = key;
        fee.name = "Commissione " + (method == PaymentMethod.CARD ? "Carta" : "Stripe") + " · " + origin;
        fee.amountCents = calculator.receiptFee(gross, method);
        fee.date = date;
        rows.add(fee);
    }
}
