#!/usr/bin/env python3
"""
Generate 5 publication-grade 300-DPI evaluation & benchmark charts in docs/assets/.

All values are read directly from:
  - analysis/output/benchmark_results.json
  - analysis/output/baseline_results.json
  - analysis/output/compliance_results.json
  - products/default-scoring/predict_default.py (via importlib.util)
  - products/syndicate-desk/multi_insurer.py (via importlib.util)

Opaque light canvas (#F8FAFC figure / #FFFFFF axes) ensures crisp readability on both
GitHub Light Mode and GitHub Dark Mode.
"""
from __future__ import annotations

import importlib.util
import json
import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ANALYSIS_DIR = ROOT / "analysis" / "output"
ASSETS_DIR = ROOT / "docs" / "assets"

# Palette & styling tokens
BG_FIG = "#F8FAFC"
BG_AX = "#FFFFFF"
NAVY = "#0B1F3A"
ROYAL = "#2563EB"
TEAL = "#0D9488"
AMBER = "#D97706"
CRIMSON = "#DC2626"
SLATE = "#64748B"
GRID_COLOR = "#E2E8F0"
SPINE_COLOR = "#CBD5E1"
SOFT_BLUE = "#DBEAFE"
SOFT_AMBER = "#FEF3C7"
SOFT_RED = "#FEE2E2"
SOFT_GREEN = "#CCFBF1"


def configure_matplotlib() -> None:
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": ["DejaVu Sans", "Arial", "Helvetica"],
        "font.size": 9.5,
        "axes.titlesize": 11.0,
        "axes.titleweight": "bold",
        "axes.titlecolor": NAVY,
        "axes.labelsize": 9.5,
        "axes.labelcolor": NAVY,
        "axes.facecolor": BG_AX,
        "figure.facecolor": BG_FIG,
        "axes.edgecolor": SPINE_COLOR,
        "axes.linewidth": 0.9,
        "xtick.color": "#334155",
        "ytick.color": "#334155",
        "xtick.labelsize": 8.6,
        "ytick.labelsize": 8.6,
        "legend.frameon": True,
        "legend.facecolor": BG_AX,
        "legend.edgecolor": GRID_COLOR,
        "legend.fontsize": 8.4,
        "savefig.dpi": 300,
        "savefig.facecolor": BG_FIG,
        "savefig.transparent": False,
    })


def style_axes(ax: plt.Axes, grid_axis: str = "both") -> None:
    ax.set_facecolor(BG_AX)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_color(SPINE_COLOR)
    ax.spines["bottom"].set_color(SPINE_COLOR)
    ax.grid(True, axis=grid_axis, color=GRID_COLOR, linewidth=0.75, alpha=0.9, zorder=0)
    ax.set_axisbelow(True)


def load_json(path: Path) -> Dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_product_module(slug: str, filename: str):
    path = ROOT / "products" / slug / filename
    spec = importlib.util.spec_from_file_location(f"eval_{path.stem}", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not load module spec from {path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def save_figure(fig: plt.Figure, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=300, facecolor=BG_FIG, transparent=False)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Figure 1: Systems Overview (3-panel hero chart)
# ---------------------------------------------------------------------------

def generate_systems_overview(bench: Dict[str, Any]) -> Path:
    fig, axes = plt.subplots(
        1, 3,
        figsize=(18, 5.6),
        gridspec_kw={"width_ratios": [1.18, 1.16, 0.96]},
        constrained_layout=True,
    )
    fig.set_constrained_layout_pads(w_pad=0.12, h_pad=0.14, wspace=0.06, hspace=0.04)

    sys_data = bench["systems"]

    # --- Panel A: API Latency Percentiles ---
    ax_a = axes[0]
    style_axes(ax_a, grid_axis="x")
    lat_rows = sys_data["http_latency"]

    short_labels = {
        "Nginx Gateway /healthz": "Nginx Gateway (/healthz)",
        "Monolith (JRE 17, In-Memory)": "JRE 17 Monolith (In-Mem)",
        "JRE 21 + Postgres On-Prem (Trade Credit)": "JRE 21 + PG On-Prem",
        "JRE 21 + Postgres Cloud-TLS (Partner Screening)": "JRE 21 + PG Cloud-TLS",
        "Concurrent JRE 21 + TLS (8 workers)": "Concurrent 8x JRE 21+TLS",
        "Engine: Vasicek + 10k Antithetic MC": "Engine: Vasicek 10k MC",
        "Engine: Hybrid AML + Kölner Phonetik": "Engine: Hybrid AML",
        "Engine: Altman Z'' + Counterfactual Solver": "Engine: Altman Z'' Solver",
        "Engine: KKT Convex Syndicate Optimizer": "Engine: KKT Optimizer",
    }

    # Plot top-to-bottom in dataset order
    n_rows = len(lat_rows)
    y_pos = np.arange(n_rows)[::-1]
    p50s = [r["p50_ms"] for r in lat_rows]
    p95s = [r["p95_ms"] for r in lat_rows]
    p99s = [r["p99_ms"] for r in lat_rows]
    rpss = [r["rps"] for r in lat_rows]
    names = [short_labels.get(r["name"], r["name"]) for r in lat_rows]

    # Subtle range bars from 0 -> P99 and P50 -> P99 connector
    for idx, (y, p50, p95, p99, rps, raw_name) in enumerate(
        zip(y_pos, p50s, p95s, p99s, rpss, [r["name"] for r in lat_rows])
    ):
        is_conc = "Concurrent" in raw_name
        bar_col = SOFT_BLUE if not is_conc else "#BFDBFE"
        ax_a.barh(y, p99, height=0.54, color=bar_col, edgecolor="none", zorder=1)
        ax_a.plot([p50, p99], [y, y], color=NAVY if is_conc else SLATE, linewidth=1.8, zorder=2)

        rps_txt = f"{rps:.1f} req/s"
        if is_conc:
            ax_a.text(
                p99 + 1.2, y, rps_txt,
                va="center", ha="left", fontsize=8.4, fontweight="bold", color=ROYAL,
                bbox=dict(boxstyle="round,pad=0.18", facecolor="#EFF6FF", edgecolor=ROYAL, linewidth=0.8),
            )
        else:
            ax_a.text(p99 + 1.2, y, rps_txt, va="center", ha="left", fontsize=8.0, color="#334155")

    ax_a.scatter(p50s, y_pos, color=ROYAL, s=48, zorder=4, label=r"$P_{50}$ (Median)")
    ax_a.scatter(p95s, y_pos, color=TEAL, marker="D", s=42, zorder=4, label=r"$P_{95}$")
    ax_a.scatter(p99s, y_pos, color=NAVY, marker="s", s=40, zorder=4, label=r"$P_{99}$")

    max_p99 = max(p99s)
    ax_a.set_yticks(y_pos)
    ax_a.set_yticklabels(names, fontsize=8.3)
    ax_a.set_xlim(0, 76)
    ax_a.set_ylim(-1.25, n_rows - 0.35)
    ax_a.set_xlabel("End-to-End HTTP Latency (ms)")
    ax_a.set_title("A. API Latency Percentiles & Throughput", loc="left", pad=8)
    ax_a.legend(loc="lower right", ncol=3, handletextpad=0.3, columnspacing=0.9, fontsize=8.0)

    # SLA callout badge (placed neatly in upper-right clear of bars)
    ax_a.text(
        0.98, 0.96,
        f"All 9 workloads $P_{{99}} \\leq {max_p99:.1f}$ ms\nvs. 200 ms SLA ({200.0 / max_p99:.1f}x headroom)",
        transform=ax_a.transAxes, ha="right", va="top", fontsize=8.0, fontweight="bold", color=TEAL,
        bbox=dict(boxstyle="round,pad=0.32", facecolor="#F0FDFA", edgecolor=TEAL, linewidth=0.9),
    )

    # --- Panel B: Live Strangler-Fig Failover & Cutback ---
    ax_b = axes[1]
    style_axes(ax_b, grid_axis="both")
    fail = sys_data["strangler_failover"]
    trace = fail["trace"]

    t_vals = np.array([pt["t_s"] for pt in trace])
    lat_vals = np.array([pt["latency_ms"] for pt in trace])
    deps = [pt["deployment"] for pt in trace]

    ax_b.plot(t_vals, lat_vals, color="#94A3B8", linewidth=0.95, alpha=0.65, zorder=2)

    svc_mask = np.array([d == "SERVICE" for d in deps])
    mono_mask = ~svc_mask

    ax_b.scatter(
        t_vals[svc_mask], lat_vals[svc_mask],
        color=ROYAL, s=26, zorder=4, edgecolors="white", linewidths=0.4,
        label=f"JRE 21 Service ({int(svc_mask.sum())} req)",
    )
    ax_b.scatter(
        t_vals[mono_mask], lat_vals[mono_mask],
        color=AMBER, s=26, zorder=4, edgecolors="white", linewidths=0.4,
        label=f"Monolith Fallback ({int(mono_mask.sum())} req)",
    )

    stop_t = fail["stop_cmd_at_s"]
    start_t = fail["start_cmd_at_s"]
    # First SERVICE point after start_cmd_at_s
    cutback_pts = [pt["t_s"] for pt in trace if pt["t_s"] > start_t and pt["deployment"] == "SERVICE"]
    cutback_t = cutback_pts[0] if cutback_pts else start_t + fail["cutback_to_java21_service_s"]

    ax_b.axvspan(stop_t, cutback_t, color="#FEF3C7", alpha=0.32, zorder=0)
    ax_b.axvline(stop_t, color=CRIMSON, linestyle="--", linewidth=1.3, zorder=3)
    ax_b.axvline(start_t, color=TEAL, linestyle="--", linewidth=1.3, zorder=3)
    ax_b.axvline(cutback_t, color=ROYAL, linestyle=":", linewidth=1.3, zorder=3)

    ax_b.axhline(250.0, color=CRIMSON, linestyle="-.", linewidth=1.1, alpha=0.8, zorder=3)
    ax_b.text(16.7, 254.0, "250 ms Nginx connect timeout", ha="right", va="bottom",
              fontsize=7.9, color=CRIMSON, fontweight="bold")

    ax_b.text(stop_t + 0.18, 232.0, f"Stop cmd\n{stop_t:.2f} s", ha="left", va="top",
              fontsize=7.8, color=CRIMSON, fontweight="bold")
    ax_b.text(start_t + 0.18, 232.0, f"Start cmd\n{start_t:.2f} s", ha="left", va="top",
              fontsize=7.8, color=TEAL, fontweight="bold")
    ax_b.text(cutback_t - 0.18, 152.0, f"Cutback\n{cutback_t:.2f} s", ha="right", va="top",
              fontsize=7.8, color=ROYAL, fontweight="bold")

    ax_b.text(
        0.54, 0.69,
        f"{fail['http_200']}/{fail['total_requests']} HTTP 200 ({fail['availability_pct']:.1f}% · {fail['http_errors']} errors)\n"
        f"$P_{{50}}$ = {fail['p50_ms']:.1f} ms  |  $P_{{95}}$ = {fail['p95_ms']:.1f} ms\n"
        f"Cutback recovery = {fail['cutback_to_java21_service_s']:.2f} s",
        transform=ax_b.transAxes, ha="center", va="top", fontsize=8.0, color=NAVY,
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#F8FAFC", edgecolor=SPINE_COLOR, linewidth=0.9),
    )

    ax_b.set_xlim(-0.3, 17.2)
    ax_b.set_ylim(0, 282)
    ax_b.set_xlabel("Elapsed Experiment Time (s · 100 ms Poll Interval)")
    ax_b.set_ylabel("Request Latency (ms)")
    ax_b.set_title("B. Live Strangler-Fig Failover & Cutback", loc="left", pad=8)
    ax_b.legend(loc="upper right", bbox_to_anchor=(0.99, 0.87), fontsize=7.9, handletextpad=0.3)

    # --- Panel C: 26-Container Runtime Memory Footprint ---
    ax_c = axes[2]
    style_axes(ax_c, grid_axis="x")
    fp = sys_data["container_footprint"]
    by_group = fp["by_group"]

    group_specs = [
        ("product", "10x JRE 21 Services", ROYAL),
        ("database", "10x Postgres 17 DBs", TEAL),
        ("monolith", "1x JRE 17 Monolith", AMBER),
        ("monitoring", "4x Monitoring + Airlock", SLATE),
        ("gateway", "1x Nginx Gateway", NAVY),
    ]

    gy = np.arange(len(group_specs))[::-1]
    totals = [by_group[k]["total_mib"] for k, _, _ in group_specs]
    labels_c = [lbl for _, lbl, _ in group_specs]
    colors_c = [col for _, _, col in group_specs]

    bars = ax_c.barh(gy, totals, height=0.56, color=colors_c, edgecolor="none", alpha=0.92, zorder=3)
    for y, (key, _, _), tot in zip(gy, group_specs, totals):
        g = by_group[key]
        if g["count"] > 1:
            detail = f"{tot:,.1f} MiB\n({g['min_mib']:.1f}–{g['max_mib']:.1f}/ct)"
        else:
            detail = f"{tot:,.1f} MiB"
        ax_c.text(tot + 42, y, detail, va="center", ha="left", fontsize=8.0, color=NAVY, fontweight="semibold")

    ax_c.set_yticks(gy)
    ax_c.set_yticklabels(labels_c, fontsize=8.4)
    ax_c.set_xlim(0, 2980)
    ax_c.set_xlabel("Resident Memory Usage (MiB)")
    ax_c.set_title(f"C. {fp['container_count']}-Container Memory ({fp['total_gib']:.2f} GiB Total)", loc="left", pad=8)

    pct_budget = 100.0 * fp["total_mib"] / 4096.0
    ax_c.text(
        0.97, 0.14,
        f"Total RSS: {fp['total_mib']:,.1f} MiB ({fp['total_gib']:.2f} GiB)\n"
        f"Host Budget: 4,096 MiB ({pct_budget:.1f}% utilized)\n"
        f"Headroom: {4096.0 - fp['total_mib']:,.1f} MiB free",
        transform=ax_c.transAxes, ha="right", va="bottom", fontsize=8.1, fontweight="bold", color=NAVY,
        bbox=dict(boxstyle="round,pad=0.38", facecolor="#EFF6FF", edgecolor=ROYAL, linewidth=0.9),
    )

    fig.suptitle(
        "Empirical Systems Evaluation: 26-Container Strangler-Fig Architecture",
        fontsize=13.5, fontweight="bold", color=NAVY,
    )

    out_path = ASSETS_DIR / "eval_systems_overview.png"
    save_figure(fig, out_path)
    return out_path


# ---------------------------------------------------------------------------
# Figure 2: Adversarial AML/KYC Entity Resolution
# ---------------------------------------------------------------------------

def generate_aml_screening(bench: Dict[str, Any]) -> Path:
    fig, (ax_a, ax_b) = plt.subplots(1, 2, figsize=(15, 5.4), constrained_layout=True)
    fig.set_constrained_layout_pads(w_pad=0.14, h_pad=0.14, wspace=0.07)

    aml = bench["algorithms"]["aml_screening"]
    strata = aml["per_stratum"]
    base = aml["baseline_levenshtein"]
    hyb = aml["hybrid_multi_metric_phonetic"]

    # --- Panel A: Detection Rate Across 6 Strata ---
    style_axes(ax_a, grid_axis="y")
    order = [
        ("legal_form", "Legal Forms"),
        ("typo", "Single-Edit\nTypos"),
        ("transposition", "Transpositions"),
        ("token_permutation", "Word-Order\nPermutations"),
        ("phonetic_alias", "Phonetic\nAliases"),
        ("clean_negative", "Clean\nNegatives"),
    ]
    x = np.arange(len(order))
    w = 0.36

    base_rates = [100.0 * strata[k]["baseline_detected"] / strata[k]["total"] for k, _ in order]
    hyb_rates = [100.0 * strata[k]["hybrid_detected"] / strata[k]["total"] for k, _ in order]
    base_cnts = [(strata[k]["baseline_detected"], strata[k]["total"]) for k, _ in order]
    hyb_cnts = [(strata[k]["hybrid_detected"], strata[k]["total"]) for k, _ in order]

    bars_b = ax_a.bar(x - w / 2, base_rates, width=w, color=SLATE, alpha=0.88,
                      label="Baseline Levenshtein", zorder=3)
    hyb_colors = [TEAL if k == "token_permutation" else ROYAL for k, _ in order]
    bars_h = ax_a.bar(x + w / 2, hyb_rates, width=w, color=hyb_colors, alpha=0.94,
                      label="Hybrid Multi-Metric + Kölner Phonetik", zorder=3)

    for rect, (det, tot) in zip(bars_b, base_cnts):
        h = rect.get_height()
        ax_a.text(rect.get_x() + rect.get_width() / 2, h + 1.8, f"{det}/{tot}",
                  ha="center", va="bottom", fontsize=7.8, color="#334155", fontweight="semibold")

    for rect, (det, tot) in zip(bars_h, hyb_cnts):
        h = rect.get_height()
        ax_a.text(rect.get_x() + rect.get_width() / 2, h + 1.8, f"{det}/{tot}",
                  ha="center", va="bottom", fontsize=7.8, color=NAVY, fontweight="bold")

    # Highlight 0% -> 100% jump on Word-Order Permutations
    perm_idx = 3
    ax_a.annotate(
        "0% -> 100%\n(+20/20 caught)",
        xy=(perm_idx + w / 2, 100.0),
        xytext=(perm_idx - 0.15, 58.0),
        ha="center", va="center", fontsize=8.2, fontweight="bold", color=TEAL,
        bbox=dict(boxstyle="round,pad=0.28", facecolor="#F0FDFA", edgecolor=TEAL, linewidth=0.9),
        arrowprops=dict(arrowstyle="->", color=TEAL, lw=1.4, connectionstyle="arc3,rad=-0.18"),
        zorder=5,
    )

    ax_a.set_xticks(x)
    ax_a.set_xticklabels([lbl for _, lbl in order], fontsize=8.5)
    ax_a.set_ylim(0, 118)
    ax_a.set_ylabel("Detection / Specificity Rate (%)")
    ax_a.set_title(f"A. Adversarial Detection Across 6 Strata (N = {aml['corpus_size']})", loc="left", pad=8)
    ax_a.legend(loc="lower left", fontsize=8.3)

    # --- Panel B: Aggregate Metrics & Latency Trade-off ---
    style_axes(ax_b, grid_axis="y")
    metric_keys = [
        ("precision", "Precision"),
        ("recall", "Recall"),
        ("f1", "F1-Score"),
        ("fnr", "False-Negative\nRate (FNR)"),
    ]
    xm = np.arange(len(metric_keys))
    wb = 0.35

    base_vals = [base[k] for k, _ in metric_keys]
    hyb_vals = [hyb[k] for k, _ in metric_keys]

    b1 = ax_b.bar(xm - wb / 2, base_vals, width=wb, color=SLATE, alpha=0.88,
                  label="Baseline Levenshtein", zorder=3)
    hyb_m_colors = [CRIMSON if k == "fnr" else ROYAL for k, _ in metric_keys]
    b2 = ax_b.bar(xm + wb / 2, hyb_vals, width=wb, color=hyb_m_colors, alpha=0.94,
                  label="Hybrid + Kölner Phonetik", zorder=3)

    for rect, val in zip(b1, base_vals):
        ax_b.text(rect.get_x() + rect.get_width() / 2, val + 0.02, f"{val:.4f}" if val < 1 else "1.000",
                  ha="center", va="bottom", fontsize=8.0, color="#334155", fontweight="semibold")

    for rect, val in zip(b2, hyb_vals):
        ax_b.text(rect.get_x() + rect.get_width() / 2, val + 0.02, f"{val:.4f}" if val < 1 else "1.000",
                  ha="center", va="bottom", fontsize=8.0, color=NAVY, fontweight="bold")

    # Callout for FNR reduction
    fnr_drop_pct = 100.0 * (base["fnr"] - hyb["fnr"]) / base["fnr"]
    ax_b.annotate(
        f"-{fnr_drop_pct:.0f}% FN miss rate\n({base['fn']} -> {hyb['fn']} misses)",
        xy=(3 + wb / 2, hyb["fnr"]),
        xytext=(2.68, 0.56),
        ha="center", va="center", fontsize=8.2, fontweight="bold", color=CRIMSON,
        bbox=dict(boxstyle="round,pad=0.28", facecolor="#FEF2F2", edgecolor=CRIMSON, linewidth=0.9),
        arrowprops=dict(arrowstyle="->", color=CRIMSON, lw=1.3),
        zorder=5,
    )

    # Measured latency badge from JSON
    b_mean_ms = base["mean_latency_us"] / 1000.0
    b_p95_ms = base["p95_latency_us"] / 1000.0
    h_mean_ms = hyb["mean_latency_us"] / 1000.0
    h_p95_ms = hyb["p95_latency_us"] / 1000.0
    ax_b.text(
        0.98, 0.97,
        f"In-Process Latency (Mean / $P_{{95}}$):\n"
        f"• Baseline: {b_mean_ms:.2f} ms / {b_p95_ms:.2f} ms\n"
        f"• Hybrid:   {h_mean_ms:.2f} ms / {h_p95_ms:.2f} ms",
        transform=ax_b.transAxes, ha="right", va="top", fontsize=8.0, color=NAVY,
        bbox=dict(boxstyle="round,pad=0.33", facecolor="#F8FAFC", edgecolor=SPINE_COLOR, linewidth=0.9),
    )

    ax_b.set_xticks(xm)
    ax_b.set_xticklabels([lbl for _, lbl in metric_keys], fontsize=8.7)
    ax_b.set_ylim(0, 1.32)
    ax_b.set_ylabel("Score / Rate (0 – 1)")
    ax_b.set_title("B. Aggregate Classification Metrics & Latency Trade-off", loc="left", pad=8)
    ax_b.legend(loc="upper left", fontsize=8.1)

    fig.suptitle(
        "Adversarial AML/KYC Sanctions Screening: Baseline Levenshtein vs. Hybrid + Kölner Phonetik",
        fontsize=13.2, fontweight="bold", color=NAVY,
    )

    out_path = ASSETS_DIR / "eval_aml_screening.png"
    save_figure(fig, out_path)
    return out_path


# ---------------------------------------------------------------------------
# Figure 3: Basel III IRB Vasicek & Antithetic Copula Monte Carlo
# ---------------------------------------------------------------------------

def simulate_antithetic_losses(pd_mod, scenarios: int = 50000, lgd: float = 0.45,
                               maturity_years: float = 2.5, confidence: float = 0.999) -> np.ndarray:
    """Reproduces exact 50,000-scenario antithetic loss vector using SplitMix64(MC_SEED)."""
    weeks = pd_mod.default_portfolio_weeks()
    by_company: Dict[str, List[Tuple[int, float]]] = {}
    company_order: List[str] = []
    for comp, wk, pd_val in weeks:
        if comp not in by_company:
            by_company[comp] = []
            company_order.append(comp)
        by_company[comp].append((wk, pd_val))

    thresholds: List[float] = []
    sqrt_rho: List[float] = []
    sqrt_one_m_rho: List[float] = []
    lgd_ead: List[float] = []

    for comp in company_order:
        pts = sorted(by_company[comp], key=lambda x: x[0])[-pd_mod.WEEKS:]
        curr_pd = pts[-1][1]
        ead = pd_mod.EXPOSURES_EUR.get(comp, pd_mod.DEFAULT_EAD)
        rho, _, _ = pd_mod.basel_irb_capital(curr_pd, confidence, lgd, maturity_years)
        thresholds.append(pd_mod.norm_inv(max(1e-6, min(1.0 - 1e-6, curr_pd))))
        sqrt_rho.append(math.sqrt(rho))
        sqrt_one_m_rho.append(math.sqrt(1.0 - rho))
        lgd_ead.append(ead * lgd)

    n_obs = len(thresholds)
    pairs = scenarios // 2
    anti_rng = pd_mod.SplitMix64(pd_mod.MC_SEED)
    losses = np.empty(scenarios, dtype=np.float64)
    idx = 0
    for _ in range(pairs):
        z = anti_rng.next_gaussian()
        loss_pos = 0.0
        loss_neg = 0.0
        for i in range(n_obs):
            eps = anti_rng.next_gaussian()
            sr = sqrt_rho[i]
            se = sqrt_one_m_rho[i]
            thr = thresholds[i]
            le = lgd_ead[i]
            if sr * z + se * eps <= thr:
                loss_pos += le
            if -sr * z - se * eps <= thr:
                loss_neg += le
        losses[idx] = loss_pos
        losses[idx + 1] = loss_neg
        idx += 2
    return losses


def generate_vasicek_montecarlo(bench: Dict[str, Any]) -> Path:
    pd_mod = load_product_module("default-scoring", "predict_default.py")
    losses_eur = simulate_antithetic_losses(pd_mod, scenarios=50000)
    losses_m = losses_eur / 1e6

    vas = bench["algorithms"]["vasicek_mc"]
    ana = vas["analytical_vasicek"]
    stab = vas["stability"]
    sweep = vas["convergence_sweep"]
    last_sw = sweep[-1]

    fig, (ax_a, ax_b) = plt.subplots(1, 2, figsize=(15, 5.4), constrained_layout=True)
    fig.set_constrained_layout_pads(w_pad=0.14, h_pad=0.14, wspace=0.07)

    # --- Panel A: Empirical Loss Distribution ---
    style_axes(ax_a, grid_axis="both")
    bins = np.linspace(0.0, 7.25, 30)  # 0.25 M€ bins
    weights = np.ones_like(losses_m) / len(losses_m)
    ax_a.hist(
        losses_m, bins=bins, weights=weights,
        color=ROYAL, edgecolor=NAVY, linewidth=0.55, alpha=0.80, zorder=3,
        label="Antithetic MC Empirical Probability (50k)",
    )
    ax_a.set_yscale("log")
    ax_a.set_ylim(1.5e-5, 1.4)
    ax_a.set_xlim(-0.15, 7.4)

    el_m = ana["portfolio_el"] / 1e6
    ul_m = ana["vasicek_ul_999"] / 1e6
    var99_m = last_sw["var99"] / 1e6
    var999_m = last_sw["var999"] / 1e6
    es999_m = last_sw["es999"] / 1e6

    markers = [
        (el_m, TEAL, "--", f"Portfolio EL ({el_m:.2f} M€)", (0.18, 0.72), "right"),
        (ul_m, NAVY, "-.", f"Vasicek UL 99.9% ({ul_m:.2f} M€)", (2.45, 0.72), "left"),
        (var99_m, AMBER, "--", f"VaR 99% ({var99_m:.2f} M€)", (3.78, 0.42), "center"),
        (var999_m, CRIMSON, "--", f"VaR 99.9% ({var999_m:.2f} M€)", (4.55, 0.16), "right"),
        (es999_m, CRIMSON, "-", f"ES 99.9% ({es999_m:.2f} M€)", (5.45, 0.055), "left"),
    ]

    for x_val, col, ls, lbl, xy_txt, ha_val in markers:
        ax_a.axvline(x_val, color=col, linestyle=ls, linewidth=1.6, zorder=4)

    # Clean staggered callout annotations (in data coordinates on log axis)
    ax_a.annotate(
        f"Portfolio EL\n{el_m:.2f} M€",
        xy=(el_m, 0.42), xytext=(0.95, 0.62),
        ha="center", va="center", fontsize=8.0, fontweight="bold", color=TEAL,
        bbox=dict(boxstyle="round,pad=0.22", facecolor="#F0FDFA", edgecolor=TEAL, lw=0.8),
        arrowprops=dict(arrowstyle="->", color=TEAL, lw=1.1),
        zorder=5,
    )
    ax_a.annotate(
        f"Vasicek UL 99.9%\n{ul_m:.2f} M€",
        xy=(ul_m, 0.20), xytext=(2.75, 0.34),
        ha="center", va="center", fontsize=8.0, fontweight="bold", color=NAVY,
        bbox=dict(boxstyle="round,pad=0.22", facecolor="#F1F5F9", edgecolor=NAVY, lw=0.8),
        arrowprops=dict(arrowstyle="->", color=NAVY, lw=1.1),
        zorder=5,
    )
    ax_a.annotate(
        f"VaR 99%\n{var99_m:.2f} M€",
        xy=(var99_m, 0.06), xytext=(3.78, 0.14),
        ha="center", va="center", fontsize=8.0, fontweight="bold", color=AMBER,
        bbox=dict(boxstyle="round,pad=0.22", facecolor="#FFFBEB", edgecolor=AMBER, lw=0.8),
        arrowprops=dict(arrowstyle="->", color=AMBER, lw=1.1),
        zorder=5,
    )
    ax_a.annotate(
        f"VaR 99.9%\n{var999_m:.2f} M€",
        xy=(var999_m, 0.014), xytext=(4.35, 0.036),
        ha="right", va="center", fontsize=8.0, fontweight="bold", color=CRIMSON,
        bbox=dict(boxstyle="round,pad=0.22", facecolor="#FEF2F2", edgecolor=CRIMSON, lw=0.8),
        arrowprops=dict(arrowstyle="->", color=CRIMSON, lw=1.1),
        zorder=5,
    )
    ax_a.annotate(
        f"ES 99.9%\n{es999_m:.2f} M€",
        xy=(es999_m, 0.004), xytext=(6.15, 0.015),
        ha="center", va="center", fontsize=8.0, fontweight="bold", color=CRIMSON,
        bbox=dict(boxstyle="round,pad=0.22", facecolor="#FEF2F2", edgecolor=CRIMSON, lw=0.8),
        arrowprops=dict(arrowstyle="->", color=CRIMSON, lw=1.1),
        zorder=5,
    )

    ax_a.set_xlabel("Simulated Portfolio Credit Loss (€ Millions)")
    ax_a.set_ylabel("Scenario Probability (Log Scale)")
    ax_a.set_title("A. Gaussian Copula Loss Distribution (N = 50,000 Antithetic)", loc="left", pad=8)

    # --- Panel B: Antithetic SE Convergence ---
    style_axes(ax_b, grid_axis="both")
    ns = np.array([row["scenarios"] for row in sweep], dtype=float)
    crude_se = np.array([row["crude_se"] for row in sweep], dtype=float) / 1000.0
    anti_se = np.array([row["antithetic_se"] for row in sweep], dtype=float) / 1000.0
    vrrs = [row["variance_reduction_ratio"] for row in sweep]

    # Theoretical O(N^-1/2) slope anchored at N=1000 crude SE
    n_grid = np.geomspace(850, 62000, 100)
    theo_se = crude_se[0] * np.sqrt(ns[0] / n_grid)
    ax_b.loglog(n_grid, theo_se, linestyle=":", color="#94A3B8", linewidth=1.4,
                label=r"Theoretical $O(N^{-1/2})$ Slope", zorder=2)

    ax_b.loglog(ns, crude_se, marker="o", markersize=6.5, linewidth=2.0, linestyle="--",
                color=SLATE, label="Crude Monte Carlo SE", zorder=3)
    ax_b.loglog(ns, anti_se, marker="s", markersize=6.5, linewidth=2.3, linestyle="-",
                color=ROYAL, label="Antithetic Variates MC SE", zorder=4)

    for n_val, c_val, a_val, vrr in zip(ns, crude_se, anti_se, vrrs):
        ax_b.text(n_val, c_val * 1.13, f"{c_val:.2f}k", ha="center", va="bottom",
                  fontsize=7.7, color="#334155")
        ax_b.text(n_val, a_val * 0.84, f"{a_val:.2f}k\n({vrr:.2f}x)", ha="center", va="top",
                  fontsize=7.7, color=ROYAL, fontweight="bold")

    vrr_min, vrr_max = min(vrrs), max(vrrs)
    ax_b.text(
        0.97, 0.96,
        f"Variance Reduction Ratio: {vrr_min:.2f}x – {vrr_max:.2f}x\n"
        f"EAD = {ana['total_ead']/1e6:.1f} M€  |  RWA = {ana['rwa']/1e6:.2f} M€\n"
        f"AUROC = {stab['auroc']:.4f}  |  KS = {stab['ks_statistic']:.4f}\n"
        f"PSI = {stab['psi']:.4f} ({stab['psi_status'].replace('_', ' ').title()})",
        transform=ax_b.transAxes, ha="right", va="top", fontsize=8.0, color=NAVY,
        bbox=dict(boxstyle="round,pad=0.38", facecolor="#EFF6FF", edgecolor=ROYAL, linewidth=0.9),
    )

    ax_b.set_xlim(750, 72000)
    ax_b.set_ylim(1.4, 42.0)
    ax_b.set_xlabel("Monte Carlo Scenarios N (Log Scale)")
    ax_b.set_ylabel("Expected-Loss Standard Error (k€, Log Scale)")
    ax_b.set_title("B. Antithetic Variates Standard-Error Convergence", loc="left", pad=8)
    ax_b.legend(loc="lower left", fontsize=8.2)

    fig.suptitle(
        "Basel III IRB Credit Risk Capital & Antithetic Gaussian Copula Tail Simulation",
        fontsize=13.2, fontweight="bold", color=NAVY,
    )

    out_path = ASSETS_DIR / "eval_vasicek_montecarlo.png"
    save_figure(fig, out_path)
    return out_path


# ---------------------------------------------------------------------------
# Figure 4: KKT Syndicate Efficient Frontier & Altman Z'' Counterfactuals
# ---------------------------------------------------------------------------

def generate_kkt_and_altman(bench: Dict[str, Any]) -> Path:
    mi_mod = load_product_module("syndicate-desk", "multi_insurer.py")

    fig, (ax_a, ax_b) = plt.subplots(1, 2, figsize=(15, 5.4), constrained_layout=True)
    fig.set_constrained_layout_pads(w_pad=0.14, h_pad=0.14, wspace=0.07)

    # --- Panel A: KKT Convex Syndicate Efficient Frontier ---
    style_axes(ax_a, grid_axis="both")
    lam_grid = np.unique(np.concatenate([np.geomspace(2.0, 500.0, 25), [5.0, 25.0, 50.0, 150.0, 500.0]]))
    lam_grid.sort()

    hhis: List[float] = []
    bps_vals: List[float] = []
    residuals: List[float] = []
    solve_times_us: List[float] = []

    demand = 2_000_000.0
    for lam in lam_grid:
        t0 = time.perf_counter()
        res = mi_mod.optimize(demand, risk_aversion=float(lam))
        dt_us = (time.perf_counter() - t0) * 1e6
        hhis.append(res["optimized_hhi"])
        bps_vals.append(res["optimized_weighted_avg_bps"])
        residuals.append(res["kkt_residual"])
        solve_times_us.append(dt_us)

    base_res = mi_mod.optimize(demand, risk_aversion=50.0)
    base_hhi = base_res["baseline_hhi"]
    base_bps = base_res["baseline_weighted_avg_bps"]

    ax_a.plot(hhis, bps_vals, color=ROYAL, linewidth=2.4, zorder=3,
              label=r"KKT Efficient Frontier ($\lambda \in [2, 500]$ bps)")

    # Key lambda markers
    key_lams = [5.0, 25.0, 50.0, 150.0, 500.0]
    offsets = {
        5.0: (-0.002, 0.095, "center"),
        25.0: (0.008, 0.045, "left"),
        50.0: (0.009, 0.035, "left"),
        150.0: (0.008, -0.075, "left"),
        500.0: (0.008, -0.045, "left"),
    }
    for kl in key_lams:
        idx = int(np.argmin(np.abs(lam_grid - kl)))
        hx, by = hhis[idx], bps_vals[idx]
        ax_a.scatter([hx], [by], color=TEAL, s=55, zorder=5, edgecolors=NAVY, linewidths=0.8)
        dx, dy, ha_dir = offsets[kl]
        ax_a.annotate(
            f"$\\lambda={int(kl)}$",
            xy=(hx, by), xytext=(hx + dx, by + dy),
            ha=ha_dir, va="center", fontsize=8.1, fontweight="bold", color=NAVY,
            arrowprops=dict(arrowstyle="-", color=SLATE, lw=0.7),
            zorder=6,
        )

    # Water-filling baseline point
    ax_a.scatter([base_hhi], [base_bps], color=AMBER, marker="D", s=85, zorder=6,
                 edgecolors=NAVY, linewidths=0.9, label="Water-Filling Baseline")
    ax_a.annotate(
        f"Water-Filling Baseline\n({base_bps:.2f} bps, HHI {base_hhi:.3f})",
        xy=(base_hhi, base_bps), xytext=(base_hhi + 0.024, base_bps + 0.015),
        ha="left", va="center", fontsize=8.0, fontweight="bold", color=AMBER,
        bbox=dict(boxstyle="round,pad=0.25", facecolor="#FFFBEB", edgecolor=AMBER, lw=0.85),
        arrowprops=dict(arrowstyle="->", color=AMBER, lw=1.2),
        zorder=6,
    )

    kkt_cases = bench["algorithms"]["kkt_syndicate"]["cases"]
    json_max_kkt = max(c["kkt_residual"] for c in kkt_cases)
    median_solve_us = float(np.median(solve_times_us))
    min_json_us = min(c["solver_us"] for c in kkt_cases)

    ax_a.text(
        0.03, 0.05,
        f"Demand = €2.0M  |  3 Insurers (82/91/96 bps)\n"
        f"Benchmark KKT Residual $\\leq {json_max_kkt:.2e}$\n"
        f"Sweep KKT Residual $\\leq {max(residuals):.2e}$\n"
        f"Solver Latency: {median_solve_us:.0f} µs median (min {min_json_us:.0f} µs)",
        transform=ax_a.transAxes, ha="left", va="bottom", fontsize=7.9, color=NAVY,
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#F8FAFC", edgecolor=SPINE_COLOR, linewidth=0.9),
    )

    ax_a.set_xlim(0.365, 0.515)
    ax_a.set_ylim(86.42, 87.68)
    ax_a.set_xlabel("Portfolio Concentration (Herfindahl-Hirschman Index, HHI)")
    ax_a.set_ylabel("Weighted Average Premium (bps)")
    ax_a.set_title("A. KKT Convex Syndicate Efficient Frontier", loc="left", pad=8)
    ax_a.legend(loc="upper right", fontsize=8.2)

    # --- Panel B: Altman Z''-Score & Counterfactual Capital ---
    style_axes(ax_b, grid_axis="x")
    cases = bench["algorithms"]["altman_z"]["cases"]
    # Plot bottom-to-top in order from Safe -> Distress (Safe at top)
    n_c = len(cases)
    yc = np.arange(n_c)[::-1]

    # Shaded solvency zones
    ax_b.axvspan(0.0, 4.15, color=SOFT_RED, alpha=0.55, zorder=0, label="Distress (< 4.15)")
    ax_b.axvspan(4.15, 5.85, color=SOFT_AMBER, alpha=0.55, zorder=0, label="Grey Zone (4.15–5.85)")
    ax_b.axvspan(5.85, 8.8, color=SOFT_GREEN, alpha=0.45, zorder=0, label="Safe (> 5.85)")
    ax_b.axvline(4.15, color=CRIMSON, linestyle="--", linewidth=1.1, zorder=2)
    ax_b.axvline(5.85, color=TEAL, linestyle="--", linewidth=1.2, zorder=2)

    zone_colors = {"SAFE": TEAL, "GREY": AMBER, "DISTRESS": CRIMSON}
    comp_labels = []
    for y, c in zip(yc, cases):
        z0 = c["z_score"]
        z1 = c["z_after_injection"]
        de = c["delta_equity_eur"]
        comp_labels.append(f"{c['company']}\n(1Y PD: {c['implied_pd_1y']*100:.1f}%)")

        if de > 0:
            ax_b.annotate(
                "", xy=(z1, y), xytext=(z0, y),
                arrowprops=dict(arrowstyle="-|>,head_width=0.3,head_length=0.5", color=NAVY, lw=2.0),
                zorder=4,
            )
            ax_b.scatter([z0], [y], color=zone_colors.get(c["zone"], AMBER), s=78, zorder=5,
                         edgecolors=NAVY, linewidths=0.8)
            ax_b.scatter([z1], [y], color=TEAL, s=78, zorder=5, edgecolors=NAVY, linewidths=0.8)
            mid_x = 0.5 * (z0 + z1)
            ax_b.text(
                mid_x, y + 0.16,
                f"+{de/1e6:.2f} M€",
                ha="center", va="bottom", fontsize=8.3, fontweight="bold", color=NAVY,
                bbox=dict(boxstyle="round,pad=0.16", facecolor=BG_AX, edgecolor=SPINE_COLOR, lw=0.7),
            )
            ax_b.text(z0 - 0.12, y - 0.18, f"{z0:.2f}", ha="right", va="top",
                      fontsize=7.9, color=zone_colors.get(c["zone"], AMBER), fontweight="bold")
        else:
            ax_b.scatter([z0], [y], color=TEAL, s=85, zorder=5, edgecolors=NAVY, linewidths=0.8)
            ax_b.text(z0 - 0.14, y, f"$Z''={z0:.2f}$\n(ΔE = 0)", ha="right", va="center",
                      fontsize=8.0, color=TEAL, fontweight="bold")

    max_cerr = max(c["closure_error"] for c in cases)
    ax_b.text(
        0.025, 0.96,
        f"Target Boundary: $Z''_{{safe}} = 5.85$\n"
        f"Exact Closed-Form Closure:\n"
        f"$|Z''_{{after}} - 5.85| \\leq {max_cerr:.2e}$",
        transform=ax_b.transAxes, ha="left", va="top", fontsize=8.0, fontweight="bold", color=NAVY,
        bbox=dict(boxstyle="round,pad=0.35", facecolor=BG_AX, edgecolor=TEAL, linewidth=0.9),
    )

    ax_b.set_yticks(yc)
    ax_b.set_yticklabels(comp_labels, fontsize=8.3)
    ax_b.set_xlim(1.2, 8.7)
    ax_b.set_ylim(-0.6, n_c - 0.4)
    ax_b.set_xlabel(r"Altman $Z''$-Score (Emerging Markets / Non-Manufacturing)")
    ax_b.set_title(r"B. Altman $Z''$ Zones & Counterfactual Equity ($\Delta E$)", loc="left", pad=8)
    ax_b.legend(loc="lower right", fontsize=8.0)

    fig.suptitle(
        "Quantitative Decision Engines: Convex Syndicate Allocation & Counterfactual Solvency",
        fontsize=13.2, fontweight="bold", color=NAVY,
    )

    out_path = ASSETS_DIR / "eval_kkt_and_altman.png"
    save_figure(fig, out_path)
    return out_path


# ---------------------------------------------------------------------------
# Figure 5: Portfolio Modernization & Regulatory Governance Drift
# ---------------------------------------------------------------------------

def generate_modernization_governance(base: Dict[str, Any], comp: Dict[str, Any]) -> Path:
    fig, (ax_a, ax_b) = plt.subplots(1, 2, figsize=(15, 5.4), constrained_layout=True)
    fig.set_constrained_layout_pads(w_pad=0.14, h_pad=0.14, wspace=0.07)

    # --- Panel A: 24-Month Migration Target Path & Frozen ±2σ Baseline ---
    style_axes(ax_a, grid_axis="both")
    roadmap = base["roadmap"]
    zp = roadmap["zielpfad"]
    ist_b = zp["ist_baseline"]
    weeks = np.array(ist_b["wochen"], dtype=float)
    rot_b = np.array(ist_b["rot"], dtype=float) * 100.0

    # Map KW 39..46 seamlessly onto months ending at Month 0 (KW 46)
    x_base = (weeks - 46.0) / 4.33
    mu_base = float(np.mean(rot_b))
    tol_pp = zp["toleranz"] * 100.0  # 2*sigma = 1.48 pp

    months = np.array(zp["monate"], dtype=float)
    plan_pct = np.array(zp["plan"], dtype=float) * 100.0

    # Baseline frozen ±2σ band across the 8-week baseline window
    ax_a.axvspan(x_base[0] - 0.15, 0.0, color="#F1F5F9", alpha=0.85, zorder=0)
    ax_a.fill_between(
        x_base, mu_base - tol_pp, mu_base + tol_pp,
        color=SLATE, alpha=0.22, zorder=1,
        label=f"Frozen Baseline $\\mu \\pm 2\\sigma$ ({mu_base:.1f}% ± {tol_pp:.2f} pp)",
    )
    ax_a.plot(x_base, rot_b, marker="o", markersize=4.5, linewidth=2.0, color=NAVY,
              zorder=4, label="8-Week Baseline (CW 39–46)")

    # Target path ±2σ tolerance band
    upper = np.minimum(100.0, plan_pct + tol_pp)
    lower = np.maximum(0.0, plan_pct - tol_pp)
    ax_a.fill_between(months, lower, upper, color=ROYAL, alpha=0.14, zorder=1,
                      label=f"Target Path $\\pm 2\\sigma$ Tolerance (±{tol_pp:.2f} pp)")
    ax_a.plot(months, plan_pct, linewidth=2.5, color=ROYAL, zorder=3,
              label="24-Month Strangler Target Path")

    # Wave spans (subtle background strips at bottom)
    wave_spans = [
        (2, 6, TEAL, "Wave 1: Pilot"),
        (6, 14, AMBER, "Wave 2: Critical Core"),
        (14, 24, ROYAL, "Wave 3: Broad Migration"),
    ]
    for w_start, w_end, w_col, w_lbl in wave_spans:
        ax_a.axvspan(w_start, w_end, ymin=0.0, ymax=0.075, color=w_col, alpha=0.25, zorder=2)
        ax_a.text(0.5 * (w_start + w_end), 1.4, w_lbl, ha="center", va="bottom",
                  fontsize=7.6, fontweight="bold", color=w_col)

    # Milestones
    ms_en = {
        "Pilot produktiv": "Wave 1 Pilot\nLive",
        "Kritischer Kern migriert": "Wave 2 Critical\nCore Migrated",
        "Breite Migration abgeschlossen": "Wave 3 Broad\nMigration Done",
    }
    ms_offsets = {
        6: (0.4, 5.2, "left"),
        14: (0.5, 5.4, "left"),
        24: (-0.6, 8.8, "right"),
    }
    for ms in zp["meilensteine"]:
        m = ms["monat"]
        rp = ms["rot_plan"] * 100.0
        lbl = ms_en.get(ms["label"], ms["label"])
        dx, dy, ha_dir = ms_offsets[m]
        ax_a.scatter([m], [rp], color=TEAL, s=62, zorder=5, edgecolors=NAVY, linewidths=0.8)
        ax_a.annotate(
            f"{lbl}\n(M{m}: {rp:.1f}%)",
            xy=(m, rp), xytext=(m + dx, rp + dy),
            ha=ha_dir, va="bottom", fontsize=7.9, fontweight="bold", color=NAVY,
            bbox=dict(boxstyle="round,pad=0.22", facecolor=BG_AX, edgecolor=TEAL, lw=0.8),
            arrowprops=dict(arrowstyle="->", color=TEAL, lw=1.1),
            zorder=6,
        )

    ax_a.axvline(0.0, color=NAVY, linestyle=":", linewidth=1.2, zorder=3)
    ax_a.text(0.15, 38.6, "Baseline Freeze\n(M0 / CW 46)", ha="left", va="top",
              fontsize=7.8, color=NAVY, fontweight="bold")

    # Deploy frequency benchmark callout from plattform_vergleich
    pv = {row["kpi"]: row for row in base["plattform_vergleich"]}
    dep_ratio = pv["T03"]["container"] / pv["T03"]["legacy"]
    ax_a.text(
        0.97, 0.96,
        f"Red-KPI Target: {plan_pct[0]:.1f}% -> {plan_pct[-1]:.1f}%\n"
        f"Container Benchmark:\n"
        f"• Deploy Freq: {pv['T03']['legacy']:.1f} -> {pv['T03']['container']:.1f}/wk ({dep_ratio:.1f}x)\n"
        f"• MTTR: {pv['R04']['legacy']:.0f} -> {pv['R04']['container']:.0f} min  |  CFR: {pv['T05']['legacy']:.0f}% -> {pv['T05']['container']:.0f}%",
        transform=ax_a.transAxes, ha="right", va="top", fontsize=7.9, color=NAVY,
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#EFF6FF", edgecolor=ROYAL, linewidth=0.9),
    )

    ax_a.set_xlim(-2.0, 24.8)
    ax_a.set_ylim(0.0, 41.5)
    ax_a.set_xlabel("Timeline (Months Relative to Baseline Freeze M0 = CW 46)")
    ax_a.set_ylabel("Portfolio Red-KPI Share (%)")
    ax_a.set_title("A. 24-Month Migration Target Path & Frozen ±2σ Baseline", loc="left", pad=8)
    ax_a.legend(loc="lower left", bbox_to_anchor=(0.01, 0.09), fontsize=7.8)

    # --- Panel B: EU Regulatory Radar L01 & 12-Month Evidence Expiry Drift ---
    style_axes(ax_b, grid_axis="y")
    scenarios = comp["szenarien"]
    quad_map = [
        ("overall", "Overall L01\n(All 19)"),
        ("finanzaufsicht", "Financial\nSupervision"),
        ("cyber", "Cyber &\nInfoSec"),
        ("daten_ki", "Data, AI &\nAccounting"),
        ("regtech", "RegTech &\nSupply Chain"),
    ]

    xb = np.arange(len(quad_map))
    wb = 0.25
    sc_styles = [
        (0, "Current (2026-11-18)", TEAL),
        (1, "+6 Months (No Action)", AMBER),
        (2, "+12 Months (No Action)", CRIMSON),
    ]

    for idx_offset, (sc_idx, sc_lbl, sc_col) in enumerate(sc_styles):
        sc = scenarios[sc_idx]
        vals = []
        for q_id, _ in quad_map:
            if q_id == "overall":
                vals.append(100.0 * sc["kpis"]["L01"]["wert"])
            else:
                vals.append(100.0 * sc["quadranten"][q_id]["l01"])
        offset = (idx_offset - 1) * wb
        bars = ax_b.bar(xb + offset, vals, width=wb, color=sc_col, alpha=0.90,
                        label=sc_lbl, zorder=3)
        for rect, val in zip(bars, vals):
            ax_b.text(
                rect.get_x() + rect.get_width() / 2, val + 1.3,
                f"{val:.0f}%", ha="center", va="bottom",
                fontsize=7.5, fontweight="bold", color=NAVY,
            )

    # Evidence-expiry callout box
    s0, s1, s2 = scenarios[0], scenarios[1], scenarios[2]
    l02_0, l02_1, l02_2 = 100 * s0["kpis"]["L02"]["wert"], 100 * s1["kpis"]["L02"]["wert"], 100 * s2["kpis"]["L02"]["wert"]
    l03_0, l03_1, l03_2 = s0["kpis"]["L03"]["wert"], s1["kpis"]["L03"]["wert"], s2["kpis"]["L03"]["wert"]
    n_reg = comp["meta"]["anzahl"]["regelwerke"]
    n_req = comp["meta"]["anzahl"]["anwendbar"]

    ax_b.text(
        0.97, 0.96,
        f"Scope: {n_reg} EU/DE Frameworks · {n_req} Applicable Reqs\n"
        f"(DORA, NIS-2, EU AI Act, ISO 27001, GDPR/BDSG)\n"
        f"Valid Evidence (L02): {l02_0:.1f}% -> {l02_1:.1f}% -> {l02_2:.1f}%\n"
        f"Expired / Open Items (L03): {l03_0} -> {l03_1} -> {l03_2}",
        transform=ax_b.transAxes, ha="right", va="top", fontsize=7.9, color=NAVY,
        bbox=dict(boxstyle="round,pad=0.35", facecolor="#FEF2F2", edgecolor=CRIMSON, linewidth=0.9),
    )

    ax_b.set_xticks(xb)
    ax_b.set_xticklabels([lbl for _, lbl in quad_map], fontsize=8.4)
    ax_b.set_ylim(0, 102)
    ax_b.set_ylabel("Implementation Degree L01 (%)")
    ax_b.set_title("B. EU Regulatory Radar (L01) & 12-Month Expiry Drift", loc="left", pad=8)
    ax_b.legend(loc="upper left", fontsize=8.0)

    fig.suptitle(
        "Portfolio Modernization Trajectory & Regulatory Evidence-Expiry Governance",
        fontsize=13.2, fontweight="bold", color=NAVY,
    )

    out_path = ASSETS_DIR / "eval_modernization_governance.png"
    save_figure(fig, out_path)
    return out_path


def main() -> None:
    configure_matplotlib()
    bench = load_json(ANALYSIS_DIR / "benchmark_results.json")
    base = load_json(ANALYSIS_DIR / "baseline_results.json")
    comp = load_json(ANALYSIS_DIR / "compliance_results.json")

    outputs = [
        generate_systems_overview(bench),
        generate_aml_screening(bench),
        generate_vasicek_montecarlo(bench),
        generate_kkt_and_altman(bench),
        generate_modernization_governance(base, comp),
    ]
    for p in outputs:
        print(f"Generated: {p.relative_to(ROOT)} ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
