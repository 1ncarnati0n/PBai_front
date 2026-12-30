<script lang="ts">
  import type { Assessment } from '#lib/api/client.ts';
  import { krw, pct } from '#lib/format.ts';

  // What the backend makes of the principles as they stand in the form.
  let { data, error }: { data: Assessment | null; error: string } = $props();
  const cap = $derived(data?.riskCap);
  const reasons = $derived(data?.decision.reason.split('\n').filter(Boolean) ?? []);
  const ROOMS = { pension_savings: '연금저축 세액공제 한도', pension_total: '연금저축과 IRP를 합친 세액공제 한도', isa: 'ISA 납입 한도' };
</script>

<section class="card flex flex-col gap-3 p-4" aria-label="계산 결과">
  <h3 class="text-xs text-muted-foreground">위험자산 상한</h3>
  <div aria-live="polite" class="flex flex-col gap-1">
    <p class="flex items-center gap-2 text-3xl font-semibold tracking-tight tabular-nums">
      <span data-testid="risk-cap">{error ? '계산 못 함' : !data ? '계산 중' : cap ? pct(cap.capPct) : '입력 필요'}</span>
      {#if !error && data?.decision.state === 'estimated'}<span class="badge text-warn">추정</span>{/if}
    </p>
    {#if error}<p class="text-danger">{error}</p>{/if}
    {#if !error && cap}
      <p class="tabular-nums">금융자산 {krw(cap.assetsKrw)}원 가운데 {krw(cap.capKrw)}원까지</p>
    {/if}
  </div>
  {#if !error && reasons.length}
    <ul class="notice list-disc pl-7" data-testid="cap-reasons">
      {#each reasons as r (r)}<li>{r}</li>{/each}
    </ul>
  {/if}
  {#if !error && cap}
    {#if cap.over}
      <p class="notice" data-testid="cap-over">지금 위험자산이 상한보다 많습니다. 팔라는 뜻이 아니라, 기준과 보유를 다시 살펴보라는 표시입니다.</p>
    {/if}
    <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 tabular-nums [&>dd]:text-right [&>dt]:text-muted-foreground">
      <dt>지금 위험자산</dt>
      <dd>{krw(cap.riskyKrw)}원 · {pct(cap.riskyPct)}</dd>
      <dt>떼어 둘 돈</dt>
      <dd>{krw(cap.floorKrw)}원</dd>
      <dt>떼어 두고 남는 비율</dt>
      <dd>{pct(cap.capacityPct)}</dd>
      <dt>감당할 손실로 본 비율</dt>
      <dd>{pct(cap.tolerancePct)}</dd>
      <dt>상한만큼 담고 급락하면</dt>
      <dd>−{krw(cap.crashLossKrw)}원</dd>
    </dl>
    <p class="text-xs text-muted-foreground">
      두 비율 가운데 작은 쪽이 상한입니다. 현금과 1배로 확인된 미국 초단기 국채 ETF(BIL·SGOV)를 위험자산에서 제외합니다. 이 ETF도 환율의 영향을 받습니다. 가정으로 계산한 값이고 손실이 여기서 멈춘다는 보장은 아닙니다.
    </p>
  {/if}
  {#if !error && data?.taxRooms.length}
    <div class="border-t border-border pt-3">
      <h3 class="mb-1.5 text-xs text-muted-foreground">올해 더 넣을 수 있는 금액</h3>
      <ul class="flex flex-col gap-1.5">
        {#each data.taxRooms as r (r.id)}
          <li class="tabular-nums">
            <span class="text-muted-foreground">{ROOMS[r.id]} {krw(r.limitKrw)}원 중</span>
            {#if r.roomKrw != null}{krw(r.roomKrw)}원 남음{:else}모름: {r.reason}{/if}
          </li>
        {/each}
      </ul>
      <p class="mt-1.5 text-xs text-muted-foreground">{data.taxRooms[0]?.checkedOn}에 확인한 한도입니다. ISA는 지난해에서 넘어온 한도를 뺀 값입니다.</p>
    </div>
  {/if}
</section>
