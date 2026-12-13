package io.riskplatform.products.partnercompliance;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Partner;
import io.riskplatform.products.partnercompliance.PartnerComplianceStore.Data;
import io.riskplatform.products.partnercompliance.PartnerComplianceStore.Entry;
import io.riskplatform.products.partnercompliance.PartnerComplianceStore.PartnerInput;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;

/**
 * Simulation of Partner Screening (ADR-0006) as a pure function: data set → new data set plus events. Testable without Spring and
 * without a database. Business events: new business partner with initial screening, list update (all partners are
 * screened again), clarification of a possible match by compliance, end of a business relationship.
 * The seed data is always preserved; simulated partners and list entries are capped.
 */
public final class PartnerComplianceSimulation {

    public static final int MAX_SIMULATED_PARTNERS = 28;
    public static final int MAX_SIMULATED_ENTRIES = 6;

    public record Step(Data data, List<Event> events) {}

    /** Fictitious business partners for onboarding; some resemble list entries. */
    static final List<PartnerInput> NEW_PARTNERS = List.of(
            new PartnerInput("Phantom Export Holding", "PA", "Rohstoffhandel", null, false),
            new PartnerInput("Musterreederei Atlantik", "DE", "Logistik", null, false),
            new PartnerInput("Hans Beispielman", "DE", "Beratung", null, false),
            new PartnerInput("Schattenbank Invest Holding", "CY", "Finanzdienstleistung", null, false),
            new PartnerInput("Silberfluss Trading Ltd", "AE", "Rohstoffhandel", null, false),
            new PartnerInput("Auental Getränke GmbH", "DE", "Lebensmittel", null, false),
            new PartnerInput("Nordwald Holzhandel GmbH", "DE", "Großhandel", null, false),
            new PartnerInput("Seehafen Logistik Bremen GmbH", "DE", "Logistik", null, false),
            new PartnerInput("Kupferberg Metallhandel AG", "DE", "Metallverarbeitung", null, false),
            new PartnerInput("Sonnenfeld Agrar eG", "DE", "Landwirtschaft", null, false),
            new PartnerInput("Weststrand Textil Ltd", "BD", "Textil", null, false),
            new PartnerInput("Morgentau Kosmetik GmbH", "FR", "Chemie/Pharma", null, false),
            new PartnerInput("Brückenkopf Bau AG", "PL", "Bau", null, false),
            new PartnerInput("Fjordlys Shipping AS", "NO", "Logistik", null, false),
            new PartnerInput("Talwerk Maschinen GmbH", "AT", "Maschinenbau", null, false),
            new PartnerInput("Lichtmess Elektronik GmbH", "DE", "Elektrotechnik", null, false),
            new PartnerInput("Graufalke Commodities", "HK", "Rohstoffhandel", null, false),
            new PartnerInput("Ostwind Finanzberatung GmbH", "DE", "Beratung", null, false)
    );

    /** Fictitious entries for list updates. */
    static final List<Entry> NEW_ENTRIES = List.of(
            new Entry("Silberfluss Trading Ltd", "SANCTIONS", false),
            new Entry("Graufalke Commodities LLC", "SANCTIONS", false),
            new Entry("Kupferberg Metallhandel", "WATCHLIST", false),
            new Entry("Morgentau Holding SA", "WATCHLIST", false),
            new Entry("Erich Mustermann", "PEP", false),
            new Entry("Ostwind Finanz AG", "WATCHLIST", false)
    );

    private static final String LIST_LABEL_SANCTIONS = "Sanktionsliste";

    private PartnerComplianceSimulation() {
    }

    private static String listLabel(String type) {
        return switch (type) {
            case "PEP" -> "PEP-Liste";
            case "SANCTIONS" -> LIST_LABEL_SANCTIONS;
            default -> "Beobachtungsliste";
        };
    }

    private static String resultLabel(String status) {
        return switch (status) {
            case PartnerComplianceService.HIT -> "Treffer";
            case PartnerComplianceService.POSSIBLE -> "möglicher Treffer";
            default -> "unauffällig";
        };
    }

    private static Partner partner(Data d, String name) {
        return PartnerComplianceService.buildMonitoring(d).partners().stream().filter(p -> p.name().equals(name)).findFirst().orElseThrow();
    }

    public static Step step(Data d, long tick, RandomGenerator random) {
        double roll = random.nextDouble();
        if (roll < 0.45) {
            return onboard(d, random);
        }
        if (roll < 0.60) {
            return listUpdate(d, random);
        }
        if (roll < 0.85) {
            return review(d, random);
        }
        return offboard(d, random);
    }

    private static Step onboard(Data d, RandomGenerator random) {
        Set<String> present = d.partners().stream().map(PartnerInput::name).collect(Collectors.toSet());
        List<PartnerInput> candidates = NEW_PARTNERS.stream().filter(p -> !present.contains(p.name())).toList();
        if (candidates.isEmpty()) {
            return offboard(d, random);
        }
        List<Event> events = new ArrayList<>();
        List<PartnerInput> partners = new ArrayList<>(d.partners());
        if (partners.stream().filter(p -> !p.seed()).count() >= MAX_SIMULATED_PARTNERS) {
            PartnerInput oldest = partners.stream().filter(p -> !p.seed()).findFirst().orElseThrow();
            partners.remove(oldest);
            events.add(Event.info("PARTNER_OFFBOARDED", "Geschäftsbeziehung beendet: " + oldest.name()));
        }
        PartnerInput next = candidates.get(random.nextInt(candidates.size()));
        partners.add(next);
        Data out = new Data(d.watchlist(), List.copyOf(partners));
        Partner checked = partner(out, next.name());
        String title = "Neuer Geschäftspartner: " + next.name() + " (" + next.country() + ") – Erstprüfung: "
                + resultLabel(checked.status());
        events.add(PartnerComplianceService.HIT.equals(checked.status()) ? Event.crit("PARTNER_ONBOARDED", title)
                : PartnerComplianceService.POSSIBLE.equals(checked.status()) ? Event.warn("PARTNER_ONBOARDED", title)
                : Event.info("PARTNER_ONBOARDED", title));
        return new Step(out, events);
    }

    private static Step listUpdate(Data d, RandomGenerator random) {
        Set<String> present = d.watchlist().stream().map(Entry::name).collect(Collectors.toSet());
        List<Entry> candidates = NEW_ENTRIES.stream().filter(e -> !present.contains(e.name())).toList();
        List<Event> events = new ArrayList<>();
        List<Entry> list = new ArrayList<>(d.watchlist());
        if (candidates.isEmpty() || list.stream().filter(e -> !e.seed()).count() >= MAX_SIMULATED_ENTRIES) {
            Entry oldest = list.stream().filter(e -> !e.seed()).findFirst().orElse(null);
            if (oldest == null) {
                return new Step(d, List.of());
            }
            list.remove(oldest);
            Data out = new Data(List.copyOf(list), d.partners());
            events.add(Event.info("LIST_ENTRY_REMOVED", "Listenaktualisierung: „" + oldest.name() + "“ von der "
                    + listLabel(oldest.listType()) + " gestrichen"));
            return new Step(out, events);
        }
        Entry added = candidates.get(random.nextInt(candidates.size()));
        list.add(added);
        Data out = new Data(List.copyOf(list), d.partners());
        long hitsBefore = PartnerComplianceService.buildMonitoring(d).kpis().hits();
        long hitsAfter = PartnerComplianceService.buildMonitoring(out).kpis().hits();
        long newHits = hitsAfter - hitsBefore;
        String title = "Listenaktualisierung: „" + added.name() + "“ neu auf der " + listLabel(added.listType())
                + " – alle Partner erneut geprüft" + (newHits > 0 ? ", " + newHits + " neuer Treffer" : ", kein neuer Treffer");
        events.add(newHits > 0 ? Event.crit("LIST_UPDATED", title) : Event.info("LIST_UPDATED", title));
        return new Step(out, events);
    }

    private static Step review(Data d, RandomGenerator random) {
        List<Partner> open = PartnerComplianceService.buildMonitoring(d).partners().stream()
                .filter(p -> PartnerComplianceService.POSSIBLE.equals(p.status())).toList();
        List<String> unreviewed = d.partners().stream().filter(p -> p.review() == null).map(PartnerInput::name).toList();
        List<Partner> candidates = open.stream().filter(p -> unreviewed.contains(p.name())).toList();
        if (candidates.isEmpty()) {
            return new Step(d, List.of());
        }
        Partner pick = candidates.get(random.nextInt(candidates.size()));
        boolean confirm = random.nextDouble() < 0.3;
        List<PartnerInput> partners = d.partners().stream()
                .map(p -> p.name().equals(pick.name())
                        ? new PartnerInput(p.name(), p.country(), p.sector(), confirm ? PartnerComplianceStore.CONFIRMED : PartnerComplianceStore.CLEARED, p.seed())
                        : p)
                .toList();
        String title = "Compliance-Klärung: " + pick.name() + " – möglicher Treffer "
                + (confirm ? "bestätigt (" + pick.closestEntry() + ")" : "als unbedenklich geklärt");
        return new Step(new Data(d.watchlist(), partners),
                List.of(confirm ? Event.warn("CASE_CONFIRMED", title) : Event.info("CASE_CLEARED", title)));
    }

    private static Step offboard(Data d, RandomGenerator random) {
        List<PartnerInput> simulated = d.partners().stream().filter(p -> !p.seed()).toList();
        if (simulated.isEmpty()) {
            return new Step(d, List.of());
        }
        PartnerInput leaving = simulated.get(random.nextInt(simulated.size()));
        List<PartnerInput> partners = d.partners().stream().filter(p -> p != leaving).toList();
        return new Step(new Data(d.watchlist(), partners),
                List.of(Event.info("PARTNER_OFFBOARDED", "Geschäftsbeziehung beendet: " + leaving.name())));
    }
}
