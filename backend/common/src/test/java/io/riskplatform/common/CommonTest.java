package io.riskplatform.common;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CommonTest {

    @Test
    void germanFormats() {
        assertThat(De.eur(460_000)).isEqualTo("460.000 €");
        assertThat(De.eur(642_222.222)).isEqualTo("642.222,22 €");
        assertThat(De.pct(0.8)).isEqualTo("80 %");
        assertThat(De.pct(0.2143)).isEqualTo("21,43 %");
        assertThat(De.pct(0.4999)).isEqualTo("49,99 %");
        assertThat(De.plain(10_000_000_000d)).isEqualTo("10.000.000.000");
        assertThat(De.num(1.5, 2)).isEqualTo("1,50");
    }

    @Test
    void rounding() {
        assertThat(Num.round2(642_222.2222)).isEqualTo(642_222.22);
        assertThat(Num.round4(0.73105857)).isEqualTo(0.7311);
        assertThat(Num.round2OrNull(null)).isNull();
        assertThat(Num.median(List.of(3.0, 1.0, 2.0))).isEqualTo(2.0);
        assertThat(Num.median(List.of(4.0, 1.0, 3.0, 2.0))).isEqualTo(2.5);
    }

    @Test
    void validationRejectsOutOfRangeNaNAndLongText() {
        assertThat(Params.range("x", 5.0, 0, 10)).isEqualTo(5.0);
        assertThatThrownBy(() -> Params.range("x", -0.1, 0, 10))
                .isInstanceOf(ValidationException.class)
                .hasMessage("Parameter „x“ muss zwischen 0 und 10 liegen.");
        assertThatThrownBy(() -> Params.range("x", Double.NaN, 0, 10)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> Params.positive("x", 0, 10)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> Params.text("x", "  ")).isInstanceOf(ValidationException.class);
        assertThat(Params.text("x", "a".repeat(80))).hasSize(80);
        assertThatThrownBy(() -> Params.text("x", "a".repeat(81))).isInstanceOf(ValidationException.class);
        assertThat(Params.oneOf("r", " b ", List.of("A", "B"))).isEqualTo("B");
        assertThatThrownBy(() -> Params.oneOf("r", "D", List.of("A", "B"))).isInstanceOf(ValidationException.class);
    }
}
