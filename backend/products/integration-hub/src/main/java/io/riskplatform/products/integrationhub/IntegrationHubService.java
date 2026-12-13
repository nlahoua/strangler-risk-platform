package io.riskplatform.products.integrationhub;

import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.AgencyAnswer;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Canonical;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Connector;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Customer;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.HourlyMessages;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Integration;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Kpis;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Thresholds;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Topology;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Transformation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Core Integration Hub - Core Integration Hub (ported from {@code products/integration-hub/integration.py}).
 * <p>
 * Transformation: SAP IDoc (debtor) → canonical Core Risk model → simulated credit bureau request.
 * The score is derived deterministically from the name: 40 + (sum of the character codes mod 56).
 * The connector status follows from error rate and P95 latency (see {@link #THRESHOLDS}).
 */
@Service
public class IntegrationHubService {

    public static final String OK = "OK";
    public static final String WARN = "WARN";
    public static final String CRIT = "CRIT";
    public static final Thresholds THRESHOLDS = new Thresholds(1_000, 2_000, 0.01, 0.03);
    public static final List<String> PROVIDERS = List.of("Creditreform", "Schufa", "Dun & Bradstreet");
    public static final String DEFAULT_PROVIDER = "Creditreform";
    public static final double MAX_AMOUNT = 1_000_000_000;

    /** Daily profile (weights per hour 0..23): nightly IDoc batch at 2 am, business hours 8 am to 5 pm. */
    private static final int[] HOURLY_WEIGHTS = {3, 2, 9, 4, 2, 2, 4, 7, 10, 11, 11, 10, 8, 9, 10, 10, 9, 7, 5, 4, 3, 3, 2, 2};
    private static final int PEAK_HOUR = 9;

    private final IntegrationHubStore store;

    /** With the seed data in memory (unit tests). */
    public IntegrationHubService() {
        this(new InMemoryIntegrationHubStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public IntegrationHubService(IntegrationHubStore store) {
        this.store = store;
    }

    /** Status from error rate and P95 latency. */
    public static String status(double errorRate, int p95Ms) {
        if (errorRate >= THRESHOLDS.critErrorRate() || p95Ms >= THRESHOLDS.critP95Ms()) {
            return CRIT;
        }
        if (errorRate >= THRESHOLDS.warnErrorRate() || p95Ms >= THRESHOLDS.warnP95Ms()) {
            return WARN;
        }
        return OK;
    }

    /** Read model built from the data set; public for simulation and tests. */
    public static Topology buildTopology(IntegrationHubStore.Data data) {
        List<Connector> connectors = data.connectors().stream().map(c -> new Connector(c.id(), c.name(), c.type(),
                c.protocol(), c.messagesPerDay(), c.errorRate(), c.p95Ms(), status(c.errorRate(), c.p95Ms()))).toList();
        long total = connectors.stream().mapToLong(Connector::messagesPerDay).sum();
        double errors = connectors.stream().mapToDouble(c -> c.messagesPerDay() * c.errorRate()).sum();
        int maxP95 = connectors.stream().mapToInt(Connector::p95Ms).max().orElse(0);
        Kpis kpis = new Kpis(connectors.size(), total, Num.round4(errors / total), maxP95);
        return new Topology(kpis, THRESHOLDS, connectors, hourly(total));
    }

    /** Distributes the daily volume according to the daily profile; the rounding remainder goes to the peak hour. */
    static List<HourlyMessages> hourly(long total) {
        int weightSum = 0;
        for (int w : HOURLY_WEIGHTS) {
            weightSum += w;
        }
        long[] values = new long[HOURLY_WEIGHTS.length];
        long assigned = 0;
        for (int h = 0; h < values.length; h++) {
            values[h] = total * HOURLY_WEIGHTS[h] / weightSum;
            assigned += values[h];
        }
        values[PEAK_HOUR] += total - assigned;
        List<HourlyMessages> list = new ArrayList<>();
        for (int h = 0; h < values.length; h++) {
            list.add(new HourlyMessages(h, values[h]));
        }
        return List.copyOf(list);
    }

    public Topology topology() {
        return buildTopology(store.load());
    }

    /** Simulated credit bureau score: 40 + (sum of the Unicode code points of the name mod 56), i.e. 40..95. */
    public static int agencyScore(String name) {
        int sum = name.codePoints().sum();
        return 40 + Math.floorMod(sum, 56);
    }

    public static String recommendation(int score) {
        if (score >= 70) {
            return "kreditwürdig";
        }
        return score >= 50 ? "eingeschränkt kreditwürdig" : "nicht kreditwürdig";
    }

    /** IDoc → canonical model → credit bureau response, with input validation. */
    public Transformation transform(String debtorNo, String name, double amount, String provider) {
        String no = Params.pattern("debtorNo", debtorNo, "[A-Za-z0-9-]{1,20}",
                "1–20 Zeichen: Buchstaben, Ziffern, Bindestrich");
        String n = Params.text("name", name);
        Params.range("amount", amount, 0, MAX_AMOUNT);
        String p = provider == null || provider.isBlank() ? DEFAULT_PROVIDER : Params.oneOf("provider", provider, PROVIDERS);
        return run(no, n, amount, p);
    }

    static Transformation run(String debtorNo, String name, double amount, String provider) {
        Canonical canonical = new Canonical(new Customer(debtorNo, name), Num.round2(amount), "SAP");
        int score = agencyScore(name);
        AgencyAnswer agency = new AgencyAnswer(provider, name, score, recommendation(score));
        return new Transformation(idoc(debtorNo, name, amount), canonical, agency);
    }

    /** Simplified SAP IDoc DEBMAS07 with the custom segment Z1CRDEXP for the exposure. */
    static String idoc(String debtorNo, String name, double amount) {
        return String.join("\n",
                "<DEBMAS07>",
                "  <IDOC BEGIN=\"1\">",
                "    <EDI_DC40 SEGMENT=\"1\">",
                "      <IDOCTYP>DEBMAS07</IDOCTYP>",
                "      <MESTYP>DEBMAS</MESTYP>",
                "    </EDI_DC40>",
                "    <E1KNA1M SEGMENT=\"1\">",
                "      <KUNNR>" + xml(debtorNo) + "</KUNNR>",
                "      <NAME1>" + xml(name) + "</NAME1>",
                "      <Z1CRDEXP SEGMENT=\"1\">",
                "        <OBLIGO>" + String.format(Locale.ROOT, "%.2f", amount) + "</OBLIGO>",
                "        <WAERS>EUR</WAERS>",
                "      </Z1CRDEXP>",
                "    </E1KNA1M>",
                "  </IDOC>",
                "</DEBMAS07>");
    }

    static String xml(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }

    /** Credit bureau requests from the customer ERP (two sample IDocs in the seed data). */
    public List<Integration> integrations() {
        return store.load().requests().stream().map(r -> integration(r.debtorNo(), r.name(), r.amount(), r.provider())).toList();
    }

    private static Integration integration(String debtorNo, String name, double amount, String provider) {
        Transformation t = run(debtorNo, name, amount, provider);
        return new Integration(debtorNo, name, t.canonical().exposure(), t.agency().provider(),
                t.agency().score(), t.agency().recommendation());
    }
}
