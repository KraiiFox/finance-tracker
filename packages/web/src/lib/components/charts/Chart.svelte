<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { Chart, registerables, type ChartConfiguration, type ChartType } from 'chart.js';

  Chart.register(...registerables);

  interface Props {
    type: ChartType;
    data: ChartConfiguration['data'];
    options?: ChartConfiguration['options'];
    height?: string;
  }

  let { type, data, options, height = '100%' }: Props = $props();

  let canvas: HTMLCanvasElement;
  let chart: Chart | null = null;

  onMount(() => {
    if (canvas) {
      chart = new Chart(canvas, { type, data, options: options ?? {} });
    }
  });

  $effect(() => {
    if (chart && data) {
      chart.data = data;
      chart.options = options ?? {};
      chart.update();
    }
  });

  onDestroy(() => {
    chart?.destroy();
  });
</script>

<div style="position:relative;width:100%;height:{height};">
  <canvas bind:this={canvas}></canvas>
</div>
