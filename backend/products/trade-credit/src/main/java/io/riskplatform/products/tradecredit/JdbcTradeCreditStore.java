package io.riskplatform.products.tradecredit;

import io.riskplatform.common.db.ActivityLog.Event;
import io.riskplatform.common.db.ProductSimulation;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.random.RandomGenerator;

/** Data set of Core Trade Credit in its own database (ADR-0006). Tables: {@code debtor}, {@code posting}. */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class JdbcTradeCreditStore implements TradeCreditStore, ProductSimulation {

    private final JdbcClient jdbc;

    public JdbcTradeCreditStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Data load() {
        List<DebtorInput> debtors = jdbc.sql("select customer, industry, revenue, score, days_overdue, exposure, seed "
                        + "from debtor order by position")
                .query((rs, i) -> new DebtorInput(rs.getString(1), rs.getString(2), rs.getDouble(3), rs.getInt(4),
                        rs.getInt(5), rs.getDouble(6), rs.getBoolean(7))).list();
        List<Posting> postings = jdbc.sql("select day, customer, kind, amount from posting order by id")
                .query((rs, i) -> new Posting(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getDouble(4))).list();
        return new Data(debtors, postings);
    }

    void save(Data data) {
        for (DebtorInput d : data.debtors()) {
            jdbc.sql("update debtor set score = ?, days_overdue = ?, exposure = ? where customer = ?")
                    .params(d.score(), d.daysOverdue(), d.exposure(), d.customer()).update();
        }
        jdbc.sql("delete from posting").update();
        for (Posting p : data.postings()) {
            jdbc.sql("insert into posting (day, customer, kind, amount) values (?, ?, ?, ?)")
                    .params(p.day(), p.customer(), p.kind(), p.amount()).update();
        }
    }

    @Override
    public String timeScale() {
        return "1 Takt = 1 Geschäftstag";
    }

    @Override
    public List<Event> tick(long tick, RandomGenerator random) {
        TradeCreditSimulation.Step step = TradeCreditSimulation.step(load(), tick, random);
        save(step.data());
        return step.events();
    }
}
