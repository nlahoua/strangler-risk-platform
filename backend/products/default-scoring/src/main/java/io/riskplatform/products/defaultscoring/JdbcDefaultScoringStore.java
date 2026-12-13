package io.riskplatform.products.defaultscoring;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Default Risk AI in its own database (ADR-0006). Tables: {@code company}, {@code payment_experience}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcDefaultScoringStore implements DefaultScoringStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcDefaultScoringStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<String> companies = jdbc.sql("select name from company order by position").query(String.class).list();
        List<WeekInput> weeks = jdbc.sql("select p.company, p.week, p.days_past_due, p.cancellations, p.late_ratio, p.seed "
                        + "from payment_experience p join company c on c.name = p.company order by c.position, p.week")
                .query((rs, i) -> new WeekInput(rs.getString(1), rs.getInt(2), rs.getDouble(3), rs.getInt(4), rs.getDouble(5),
                        rs.getBoolean(6))).list();
        return new Data(companies, weeks);
    }

    void save(Data data) {
        jdbc.sql("delete from payment_experience").update();
        for (WeekInput w : data.weeks()) {
            jdbc.sql("insert into payment_experience (company, week, days_past_due, cancellations, late_ratio, seed) "
                            + "values (?, ?, ?, ?, ?, ?)")
                    .params(w.company(), w.week(), w.daysPastDue(), w.cancellations(), w.lateRatio(), w.seed()).update();
        }
    }

    @Override
    public String timeScale() {
        return "6 Takte = 1 Woche (wöchentlicher Prognoselauf)";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        DefaultScoringSimulation.Step step = DefaultScoringSimulation.step(load(), tick, random);
        if (!step.events().isEmpty()) {
            save(step.data());
        }
        return step.events();
    }
}
