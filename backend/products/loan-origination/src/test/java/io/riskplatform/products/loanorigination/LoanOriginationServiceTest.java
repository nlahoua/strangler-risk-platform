package io.riskplatform.products.loanorigination;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Application;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Decision;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Pipeline;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.RatingBreakdown;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LoanOriginationServiceTest {

    private final LoanOriginationService service = new LoanOriginationService();

    @Test
    void decisionRules() {
        Decision approve = service.decide(250_000, "A", 0.8);
        assertThat(approve.result()).isEqualTo("APPROVE");
        assertThat(approve.ratingOk()).isTrue();
        assertThat(approve.collateralOk()).isTrue();
        assertThat(approve.trail()).hasSize(4);
        assertThat(approve.trail().get(0)).isEqualTo("Workflow gestartet: Antrag über 250.000 €");
        assertThat(approve.trail().get(2)).isEqualTo("Besicherungsquote 80 % → ok (Mindestquote 50 %)");
        assertThat(approve.trail().get(3)).isEqualTo("Entscheidung: Zusage (APPROVE)");

        assertThat(service.decide(500_000, "C", 0.3).result()).isEqualTo("DECLINE");
        assertThat(service.decide(60_000, "C", 0.9).result()).isEqualTo("DECLINE");
        assertThat(service.decide(150_000, "B", 0.4).result()).isEqualTo("REVIEW");
    }

    @Test
    void collateralBoundaryAndRatingCase() {
        assertThat(service.decide(100_000, "b", 0.5).result()).isEqualTo("APPROVE");
        assertThat(service.decide(100_000, "B", 0.4999).result()).isEqualTo("REVIEW");
        assertThat(service.decide(100_000, "b", 0.5).rating()).isEqualTo("B");
    }

    @Test
    void decisionTimeStaysBelowThreeSeconds() {
        assertThat(LoanOriginationService.seconds(250_000, "A", "APPROVE")).isEqualTo(1.16);
        assertThat(service.decide(100_000_000, "C", 0.0).seconds()).isLessThan(3.0);
        assertThat(service.pipeline().applications()).allSatisfy(a -> assertThat(a.seconds()).isLessThan(3.0));
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.decide(0, "A", 0.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.decide(1_000, "D", 0.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.decide(1_000, "A", 1.01)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.decide(1_000, "A", -0.01)).isInstanceOf(ValidationException.class);
    }

    @Test
    void pipeline() {
        Pipeline p = service.pipeline();
        assertThat(p.applications()).hasSize(14);
        assertThat(p.applications()).extracting(Application::product).containsOnly("Kredit", "Leasing", "Factoring");
        assertThat(p.kpis().applications()).isEqualTo(14);
        assertThat(p.kpis().stpRate()).isEqualTo(0.7143);
        assertThat(p.kpis().reviewRate()).isEqualTo(0.2857);
        assertThat(p.kpis().volumeApproved()).isEqualTo(4_770_000.0);
        assertThat(p.byRating()).extracting(RatingBreakdown::rating).containsExactly("A", "B", "C");
        RatingBreakdown c = p.byRating().get(2);
        assertThat(c.approve()).isZero();
        assertThat(c.review()).isZero();
        assertThat(c.decline()).isEqualTo(3);
        int sum = p.byRating().stream().mapToInt(r -> r.approve() + r.review() + r.decline()).sum();
        assertThat(sum).isEqualTo(14);
        assertThat(service.decisions()).hasSize(14);
    }
}
