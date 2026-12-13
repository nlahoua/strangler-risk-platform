package io.riskplatform.products.syndicatedesk;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.AllocationResult;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Customer;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Insurer;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.InsurerShare;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.OptimizationResult;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.OptimizedInsurerShare;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Portfolio;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Share;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class SyndicateDeskServiceTest {

    private static final double[] FULL = {8_000_000, 3_500_000, 2_500_000};

    private final SyndicateDeskService service = new SyndicateDeskService();

    @Test
    void proportionalToFreeCapacityWhenNoCapBinds() {
        double[] equal = SyndicateDeskService.allocate(900_000, new double[] {3_000_000, 3_000_000, 3_000_000});
        assertThat(equal).containsExactly(300_000.0, 300_000.0, 300_000.0);
    }

    @Test
    void fiftyPercentCapIsRedistributed() {
        double[] shares = SyndicateDeskService.allocate(1_000_000, FULL);
        assertThat(shares).containsExactly(500_000.0, 291_666.67, 208_333.33);
    }

    @Test
    void neverAboveCapacityRestIsUncovered() {
        AllocationResult r = SyndicateDeskService.allocateAgainst(20_000_000, FULL);
        assertThat(r.shares()).extracting(InsurerShare::share).containsExactly(8_000_000.0, 3_500_000.0, 2_500_000.0);
        assertThat(r.covered()).isEqualTo(14_000_000.0);
        assertThat(r.uncovered()).isEqualTo(6_000_000.0);
        assertThat(r.shares()).allSatisfy(s -> assertThat(s.capacityLeft()).isEqualTo(0.0));

        AllocationResult capped = SyndicateDeskService.allocateAgainst(1_000_000, new double[] {5_000_000, 0, 0});
        assertThat(capped.covered()).isEqualTo(500_000.0);
        assertThat(capped.uncovered()).isEqualTo(500_000.0);
    }

    @Test
    void portfolioAllocatedInOrder() {
        Portfolio p = service.portfolio();
        assertThat(p.customers()).hasSize(6);
        assertThat(p.insurers()).extracting(Insurer::insurer).containsExactly("Allianz Trade", "Coface", "Atradius");
        for (Customer c : p.customers()) {
            double sum = c.shares().stream().mapToDouble(Share::share).sum();
            assertThat(sum).isCloseTo(c.covered(), within(0.005));
            assertThat(c.covered() + c.uncovered()).isCloseTo(c.requiredLimit(), within(0.005));
            for (Share s : c.shares()) {
                assertThat(s.share()).isLessThanOrEqualTo(c.requiredLimit() * SyndicateDeskService.MAX_SHARE + 0.005);
            }
        }
        for (Insurer i : p.insurers()) {
            assertThat(i.allocated()).isLessThanOrEqualTo(i.capacity());
        }
        Customer last = p.customers().get(5);
        assertThat(last.uncovered()).isEqualTo(550_000.0);
        assertThat(p.kpis().requiredLimit()).isEqualTo(13_100_000.0);
        assertThat(p.kpis().covered()).isEqualTo(12_550_000.0);
        assertThat(p.kpis().coverageRatio()).isEqualTo(0.958);
        assertThat(p.insurers().get(1).utilization()).isEqualTo(1.0);
        assertThat(service.allocations()).hasSize(6);
    }

    @Test
    void additionalLimitUsesRemainingCapacity() {
        AllocationResult r = service.allocateAdditional(1_000_000);
        assertThat(r.covered()).isEqualTo(500_000.0);
        assertThat(r.uncovered()).isEqualTo(500_000.0);
        assertThat(r.shares().get(0).share()).isEqualTo(500_000.0);
        assertThat(r.shares().get(0).capacityLeft()).isEqualTo(950_000.0);
        assertThatThrownBy(() -> service.allocateAdditional(0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.allocateAdditional(100_000_001)).isInstanceOf(ValidationException.class);
    }

    @Test
    void convexKktOptimizationAndParity() {
        OptimizationResult opt = SyndicateDeskService.optimizeAgainst(1_000_000, FULL, 50.0);
        assertThat(opt.covered()).isEqualTo(1_000_000.0);
        assertThat(opt.kktResidual()).isLessThan(1e-10);
        assertThat(opt.shares()).extracting(OptimizedInsurerShare::optimizedShare)
                .containsExactly(500_000.0, 437_500.0, 62_500.0);
        assertThat(opt.optimizedWeightedAvgBps()).isCloseTo(86.8125, within(1e-9));
        assertThat(opt.premiumSavingsBps()).isCloseTo(0.7291666500000105, within(1e-9));
        assertThat(opt.optimizedHhi()).isCloseTo(0.4453125, within(1e-9));
        assertThat(opt.optimizedEffectiveInsurers()).isCloseTo(1.0 / 0.4453125, within(1e-9));

        OptimizationResult storeOpt = service.optimize(1_000_000, 50.0);
        assertThat(storeOpt.covered()).isEqualTo(500_000.0);
        assertThat(storeOpt.kktResidual()).isLessThan(1e-10);

        assertThatThrownBy(() -> service.optimize(0, 50.0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.optimize(1_000_000, 0.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.optimize(1_000_000, 1001.0)).isInstanceOf(ValidationException.class);
    }
}
