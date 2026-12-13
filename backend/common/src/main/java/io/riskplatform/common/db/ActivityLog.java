package io.riskplatform.common.db;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

/**
 * Event log of a product database (table {@code activity}). The simulation writes to it, the app shows the latest
 * entries as "Live-Aktivität". Limited to {@value #MAX_ROWS} rows and {@value #MAX_HOURS} hours.
 */
@Component
@ConditionalOnProperty(name = "platform.db.enabled", havingValue = "true")
public class ActivityLog {

    public static final int MAX_ROWS = 2_000;
    public static final int MAX_HOURS = 24;

    /** An entry to write: type (code), German title, severity INFO/WARN/CRIT. */
    public record Event(String kind, String title, String severity) {
        public static Event info(String kind, String title) {
            return new Event(kind, title, "INFO");
        }

        public static Event warn(String kind, String title) {
            return new Event(kind, title, "WARN");
        }

        public static Event crit(String kind, String title) {
            return new Event(kind, title, "CRIT");
        }
    }

    /** A stored entry. */
    public record Entry(long id, Instant at, String kind, String title, String severity) {}

    private final JdbcClient jdbc;

    public ActivityLog(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void append(List<Event> events, Instant at) {
        for (Event e : events) {
            jdbc.sql("insert into activity (occurred_at, kind, title, severity) values (?, ?, ?, ?)")
                    .params(Timestamp.from(at), e.kind(), e.title(), e.severity())
                    .update();
        }
    }

    public List<Entry> latest(int limit) {
        return jdbc.sql("select id, occurred_at, kind, title, severity from activity order by id desc limit ?")
                .param(limit)
                .query((rs, i) -> new Entry(rs.getLong(1), rs.getTimestamp(2).toInstant(), rs.getString(3),
                        rs.getString(4), rs.getString(5)))
                .list();
    }

    /** Retention: at most {@value #MAX_ROWS} rows and no older than {@value #MAX_HOURS} hours. */
    public void purge(Instant now) {
        jdbc.sql("delete from activity where occurred_at < ?")
                .param(Timestamp.from(now.minusSeconds(MAX_HOURS * 3600L)))
                .update();
        jdbc.sql("delete from activity where id <= (select max(id) from activity) - ?")
                .param(MAX_ROWS)
                .update();
    }
}
