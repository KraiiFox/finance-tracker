<script lang="ts">
  import TransactionModal from './TransactionModal.svelte';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
    initialDate?: string;
    initialTab?: 'transaction' | 'bill';
  }

  let { open, onclose, onSuccess, initialDate, initialTab }: Props = $props();
</script>

<TransactionModal
  {open}
  {onclose}
  {onSuccess}
  {initialDate}
  {initialTab}
/>
