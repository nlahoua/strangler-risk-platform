import type { BeatImplementation } from '../record/types.js';

const CHOSEN_PANEL_ID = 9; // Erreichbarkeit je Prozess (up{job="risk-platform"})

interface PromRangeResponse {
  status: string;
  data?: {
    result?: Array<{
      metric: Record<string, string>;
      values: Array<[number, string]>;
    }>;
  };
}

async function verifyGrafanaTransitionViaPromql(baseUrl: string): Promise<void> {
  const endSec = Math.floor(Date.now() / 1000);
  const startSec = endSec - 300;
  const query = encodeURIComponent('up{job="risk-platform",instance=~"partner-compliance:8081|backend:8081"}');
  const res = await fetch(
    `${baseUrl}/prometheus/api/v1/query_range?query=${query}&start=${startSec}&end=${endSec}&step=5`,
    { signal: AbortSignal.timeout(8_000) },
  );
  if (!res.ok) {
    throw new Error(`PromQL verification failed with HTTP ${res.status}`);
  }
  const body = (await res.json()) as PromRangeResponse;
  const results = body.data?.result ?? [];
  const partnerCompliance = results.find((r) => r.metric.instance === 'partner-compliance:8081');
  const monolith = results.find((r) => r.metric.instance === 'backend:8081');
  if (!partnerCompliance || !monolith) {
    throw new Error('PromQL did not return both partner-compliance:8081 and backend:8081 series');
  }
  const partnerComplianceZeros = partnerCompliance.values.filter((v) => Number(v[1]) === 0).length;
  const partnerComplianceOnes = partnerCompliance.values.filter((v) => Number(v[1]) === 1).length;
  const monoOnes = monolith.values.filter((v) => Number(v[1]) === 1).length;
  if (partnerComplianceZeros === 0 || partnerComplianceOnes === 0 || monoOnes === 0) {
    throw new Error(
      `PromQL did not observe Partner Screening outage gap & recovery in last 5m (partner-compliance zeros=${partnerComplianceZeros}, ones=${partnerComplianceOnes}, mono ones=${monoOnes})`,
    );
  }
}

export const t5Beats: BeatImplementation[] = [
  {
    beatId: 'T5.1',
    sceneId: 'T5',
    async before(ctx) {
      await ctx.overlays.hideCommandBox();
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto(
        `${ctx.baseUrl}/grafana/d/plattform-betrieb?kiosk&from=now-5m&to=now&viewPanel=${CHOSEN_PANEL_ID}`,
        { waitUntil: 'domcontentloaded' },
      );
    },
    async wait(ctx) {
      ctx.setGrafanaPanelId(CHOSEN_PANEL_ID);
      await ctx.page.getByText('Erreichbarkeit je Prozess').first().waitFor({
        state: 'visible',
        timeout: 20_000,
      });
      await ctx.page.waitForFunction(
        () => {
          const canvas = document.querySelector('canvas');
          if (!canvas) return false;
          const rect = canvas.getBoundingClientRect();
          return rect.width > 400 && rect.height > 200;
        },
        undefined,
        { timeout: 20_000 },
      );
      await verifyGrafanaTransitionViaPromql(ctx.baseUrl);
      await ctx.page.waitForTimeout(450);
    },
    async during(ctx) {
      // Spotlight the State Timeline canvas cleanly below the panel header (y >= 100)
      const canvas = ctx.page.locator('canvas').first();
      const box = (await canvas.boundingBox()) ?? { x: 25, y: 106, width: 1230, height: 509 };
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      await ctx.overlays.spotlight(canvas, {
        padding: 12,
        zoom: 1.01,
        zoomEnd: 1.07,
        zoomDurationMs: totalMs,
      });

      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 260), [
        { x: 0.08, y: 0.9 },
        { x: 0.85, y: 0.9 },
        { x: 0.85, y: 0.16 },
        { x: 0.08, y: 0.16 },
      ]);
    },
  },
];
