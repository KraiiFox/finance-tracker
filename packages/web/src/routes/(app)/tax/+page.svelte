<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import { toasts, formatCurrency } from '$lib/stores';
  import StatCard from '$lib/components/ui/StatCard.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';

  interface DeductibleTx {
    id: string;
    date: string;
    description: string;
    amount: number;
    currency?: string;
    categoryName?: string;
    tags: string[];
    irsCategory: string;
    lhdnRelief: string;
  }

  interface TaxReportResponse {
    year: number;
    taxpayer: {
      name: string;
      email: string;
      ssn_tin: string;
      lhdn_no_cukai: string;
      businessName: string;
      accountingMethod: string;
    };
    grossIncome: number;
    totalExpenses: number;
    totalDeductible: number;
    netTaxableIncome: number;
    deductibleItemCount: number;
    irsScheduleC: {
      formName: string;
      formTitle: string;
      department: string;
      grossReceipts: number;
      totalDeductions: number;
      netProfitLoss: number;
      categories: Record<string, number>;
    };
    lhdnFormB: {
      formName: string;
      formTitle: string;
      department: string;
      aggregateIncome: number;
      personalRelief: number;
      totalItemizedReliefs: number;
      totalReliefsClaimed: number;
      chargeableIncome: number;
      reliefCategories: Record<string, number>;
    };
    deductibleTransactions: DeductibleTx[];
  }

  let selectedYear = $state(2026);
  let taxStandard = $state<'irs' | 'lhdn'>('irs');
  let loading = $state(true);
  let report = $state<TaxReportResponse | null>(null);

  async function loadReport() {
    loading = true;
    try {
      report = await api.get<TaxReportResponse>(`/analytics/tax-report?year=${selectedYear}`);
    } catch (err: unknown) {
      toasts.error('Failed to load tax report', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }

  onMount(loadReport);

  function printTaxReport() {
    window.print();
  }
</script>

<svelte:head>
  <title>Submission-Ready IRS / LHDN Tax Return — Finance Tracker</title>
</svelte:head>

<div class="page print-page">
  <!-- Interactive Web Header (Hidden during printing) -->
  <div class="page-header no-print">
    <div class="page-title">
      <h1>Tax Center & Return Generator</h1>
      <p>Official submission-ready tax deduction statement for IRS (US 1040 Schedule C) and LHDN Malaysia e-Filing.</p>
    </div>
    <div class="page-actions" style="display:flex;gap:12px;align-items:center;">
      <select class="input" style="width:190px;" bind:value={taxStandard}>
        <option value="irs">IRS (US 1040 Schedule C)</option>
        <option value="lhdn">LHDN (Malaysia e-Filing)</option>
      </select>
      <select class="input" style="width:130px;" bind:value={selectedYear} onchange={loadReport}>
        <option value={2026}>Tax Year 2026</option>
        <option value={2025}>Tax Year 2025</option>
        <option value={2024}>Tax Year 2024</option>
      </select>
      <button type="button" class="btn btn-primary" onclick={printTaxReport}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></svg>
        Print Official Tax Return
      </button>
    </div>
  </div>

  {#if loading}
    <div style="display:flex;justify-content:center;padding:64px;" class="no-print">
      <LoadingSpinner size={32} />
    </div>
  {:else if report}
    <!-- Summary Stat Cards (Web Dashboard View Only) -->
    <div class="grid-4 stagger no-print" style="margin-bottom:24px;">
      <StatCard
        label="Gross Annual Receipts"
        value={formatCurrency(report.grossIncome)}
        accent="var(--color-income)"
      />
      <StatCard
        label={taxStandard === 'irs' ? 'Schedule C Total Expenses' : 'LHDN Total Reliefs Claimed'}
        value={formatCurrency(taxStandard === 'irs' ? report.totalDeductible : report.lhdnFormB.totalReliefsClaimed)}
        accent="var(--color-accent)"
      />
      <StatCard
        label={taxStandard === 'irs' ? 'Net Profit / Taxable Income' : 'Pendapatan Bercukai (Chargeable)'}
        value={formatCurrency(taxStandard === 'irs' ? report.netTaxableIncome : report.lhdnFormB.chargeableIncome)}
        accent="var(--color-warning)"
      />
      <StatCard
        label="Deductible Line Items"
        value={String(report.deductibleItemCount)}
        accent="var(--color-text-primary)"
      />
    </div>

    <!-- ============================================================== -->
    <!-- OFFICIAL PRINT DOCUMENT — SUBMISSION READY (IRS & LHDN) -->
    <!-- ============================================================== -->
    <div class="official-tax-document">
      {#if taxStandard === 'irs'}
        <!-- IRS SCHEDULE C OFFICIAL FORM BOX -->
        <div class="irs-form-header">
          <div class="irs-header-left">
            <div class="form-num font-bold">SCHEDULE C</div>
            <div class="form-sub">(Form 1040)</div>
            <div class="dept-text text-xs">Department of the Treasury<br />Internal Revenue Service (99)</div>
          </div>
          <div class="irs-header-center">
            <h2 class="font-bold text-lg">Profit or Loss From Business</h2>
            <div class="text-xs font-serif">(Sole Proprietorship)</div>
            <div class="text-xs text-muted" style="margin-top:4px;">Attach to Form 1040, 1040-SR, 1040-NR, or 1041.</div>
          </div>
          <div class="irs-header-right">
            <div class="omb-no">OMB No. 1545-0074</div>
            <div class="tax-year-banner font-bold text-xl">{selectedYear}</div>
            <div class="text-xs">Attachment Sequence No. 09</div>
          </div>
        </div>

        <!-- Taxpayer Identification Header Box -->
        <div class="official-grid-box">
          <div class="box-cell cell-span-2">
            <span class="cell-label">Name of proprietor</span>
            <span class="cell-value font-bold">{report.taxpayer.name}</span>
          </div>
          <div class="box-cell">
            <span class="cell-label">Social Security Number (SSN) / EIN</span>
            <span class="cell-value font-mono">{report.taxpayer.ssn_tin}</span>
          </div>
          <div class="box-cell cell-span-2">
            <span class="cell-label">A Principal business or profession</span>
            <span class="cell-value">{report.taxpayer.businessName}</span>
          </div>
          <div class="box-cell">
            <span class="cell-label">C Business name</span>
            <span class="cell-value">{report.taxpayer.businessName}</span>
          </div>
          <div class="box-cell">
            <span class="cell-label">F Accounting method</span>
            <span class="cell-value">☒ (1) Cash  ☐ (2) Accrual</span>
          </div>
        </div>

        <!-- Part I: Income -->
        <div class="part-banner font-bold">Part I — Income</div>
        <div class="form-table">
          <div class="table-row">
            <div class="line-num font-bold">1</div>
            <div class="line-desc">Gross receipts or sales. Caution: See instructions if this is a statutory employee...</div>
            <div class="line-amount font-bold">{formatCurrency(report.irsScheduleC.grossReceipts)}</div>
          </div>
          <div class="table-row">
            <div class="line-num font-bold">3</div>
            <div class="line-desc">Subtract line 2 from line 1 (Gross profit)</div>
            <div class="line-amount font-bold">{formatCurrency(report.irsScheduleC.grossReceipts)}</div>
          </div>
          <div class="table-row total-row">
            <div class="line-num font-bold">7</div>
            <div class="line-desc font-bold">Gross income. Add lines 3 and 6</div>
            <div class="line-amount font-bold text-income">{formatCurrency(report.irsScheduleC.grossReceipts)}</div>
          </div>
        </div>

        <!-- Part II: Expenses -->
        <div class="part-banner font-bold">Part II — Expenses. Enter expenses for business use of your home only on line 30.</div>
        <div class="form-table">
          {#each Object.entries(report.irsScheduleC.categories) as [lineItem, amount]}
            <div class="table-row">
              <div class="line-num">✓</div>
              <div class="line-desc font-medium">{lineItem}</div>
              <div class="line-amount">{formatCurrency(amount)}</div>
            </div>
          {/each}

          <div class="table-row total-row">
            <div class="line-num font-bold">28</div>
            <div class="line-desc font-bold">Total expenses for business use. Add lines 8 through 27b</div>
            <div class="line-amount font-bold text-expense">{formatCurrency(report.irsScheduleC.totalDeductions)}</div>
          </div>
          <div class="table-row total-row highlights">
            <div class="line-num font-bold">31</div>
            <div class="line-desc font-bold">Net profit or (loss). Subtract line 28 from line 7 (Form 1040 Schedule 1 Line 3)</div>
            <div class="line-amount font-bold text-lg text-income">{formatCurrency(report.irsScheduleC.netProfitLoss)}</div>
          </div>
        </div>

      {:else}

        <!-- LHDN MALAYSIA BORANG BE / B OFFICIAL FORM BOX -->
        <div class="lhdn-form-header">
          <div class="lhdn-logo">
            <div class="lhdn-badge font-bold">HASiL</div>
            <div class="text-xs font-semibold">LHDNM</div>
          </div>
          <div class="lhdn-header-center">
            <h2 class="font-bold text-lg">LEMBAGA HASIL DALAM NEGERI MALAYSIA</h2>
            <div class="font-semibold text-sm">PENYATA RASMI PELEPASAN CUKAI PENDAPATAN INDIVIDU</div>
            <div class="text-xs">Tahun Taksiran (Assessment Year): <span class="font-bold">{selectedYear}</span> | Borang BE / B</div>
          </div>
        </div>

        <!-- LHDN Taxpayer Information Box -->
        <div class="official-grid-box">
          <div class="box-cell cell-span-2">
            <span class="cell-label">Nama Pembayar Cukai (Taxpayer Name)</span>
            <span class="cell-value font-bold">{report.taxpayer.name}</span>
          </div>
          <div class="box-cell">
            <span class="cell-label">No. Cukai Pendapatan (TIN / SG No.)</span>
            <span class="cell-value font-mono">{report.taxpayer.lhdn_no_cukai}</span>
          </div>
          <div class="box-cell cell-span-2">
            <span class="cell-label">E-mel & Maklumat Perhubungan</span>
            <span class="cell-value">{report.taxpayer.email}</span>
          </div>
          <div class="box-cell">
            <span class="cell-label">Status Fail Cukai</span>
            <span class="cell-value">Individu / Perniagaan (e-Filing Ready)</span>
          </div>
        </div>

        <!-- Bahagian A: Pendapatan Agregat -->
        <div class="part-banner font-bold">Bahagian A — Pendapatan Agregat & Pendapatan Larasan</div>
        <div class="form-table">
          <div class="table-row">
            <div class="line-num font-bold">A1</div>
            <div class="line-desc">Jumlah Pendapatan KDN (Penggajian / Perniagaan / Perkhidmatan)</div>
            <div class="line-amount font-bold">{formatCurrency(report.lhdnFormB.aggregateIncome)}</div>
          </div>
          <div class="table-row total-row">
            <div class="line-num font-bold">A7</div>
            <div class="line-desc font-bold">PENDAPATAN AGREGAT (Aggregate Gross Income)</div>
            <div class="line-amount font-bold text-income">{formatCurrency(report.lhdnFormB.aggregateIncome)}</div>
          </div>
        </div>

        <!-- Bahagian B: Pelepasan Cukai Terperinci -->
        <div class="part-banner font-bold">Bahagian B — Pelepasan Cukai Individu (Tax Relief Claims)</div>
        <div class="form-table">
          <div class="table-row">
            <div class="line-num font-bold">F1</div>
            <div class="line-desc font-medium">Individu dan saudara tanggungan (Basic Personal Relief)</div>
            <div class="line-amount">{formatCurrency(report.lhdnFormB.personalRelief)}</div>
          </div>
          {#each Object.entries(report.lhdnFormB.reliefCategories) as [reliefName, amount]}
            <div class="table-row">
              <div class="line-num">✓</div>
              <div class="line-desc font-medium">{reliefName}</div>
              <div class="line-amount">{formatCurrency(amount)}</div>
            </div>
          {/each}
          <div class="table-row total-row">
            <div class="line-num font-bold">F19</div>
            <div class="line-desc font-bold">JUMLAH PELEPASAN CUKAI (Total Tax Reliefs Claimed)</div>
            <div class="line-amount font-bold text-expense">{formatCurrency(report.lhdnFormB.totalReliefsClaimed)}</div>
          </div>
          <div class="table-row total-row highlights">
            <div class="line-num font-bold">B16</div>
            <div class="line-desc font-bold">PENDAPATAN BERBUKTI / BERCUKAI (Net Chargeable Income)</div>
            <div class="line-amount font-bold text-lg text-income">{formatCurrency(report.lhdnFormB.chargeableIncome)}</div>
          </div>
        </div>
      {/if}

      <!-- Itemized Ledger Audit Trail Table (Official Return Appendix) -->
      <div class="part-banner font-bold" style="margin-top:24px;">
        {taxStandard === 'irs' ? 'Schedule C Itemized Receipt & Deduction Ledger (Audit Trail)' : 'Lampiran Transaksi Pelepasan Cukai (Audited Expenses Log)'}
      </div>
      <div class="table-wrapper" style="border:1px solid #000;border-radius:0;">
        <table class="official-ledger-table">
          <thead>
            <tr>
              <th style="width:100px;">Date</th>
              <th>Description / Merchant</th>
              <th>Category</th>
              <th>{taxStandard === 'irs' ? 'IRS Form Line' : 'LHDN Relief Category'}</th>
              <th style="text-align:right;width:120px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            {#each report.deductibleTransactions as tx}
              <tr>
                <td style="white-space:nowrap;font-family:monospace;">{tx.date}</td>
                <td class="font-medium">{tx.description}</td>
                <td>{tx.categoryName ?? 'General'}</td>
                <td style="font-weight:500;">{taxStandard === 'irs' ? tx.irsCategory : tx.lhdnRelief}</td>
                <td style="text-align:right;font-weight:600;">{formatCurrency(tx.amount, tx.currency)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <!-- Legal Affirmation & Official Signature Block -->
      <div class="official-signature-block">
        <div class="declaration-text">
          {#if taxStandard === 'irs'}
            <strong>TAX DECLARATION & LEGAL AFFIRMATION:</strong> Under penalties of perjury, I declare that I have examined this return and accompanying schedules and statements, and to the best of my knowledge and belief, they are true, correct, and complete. Declaration of preparer (other than taxpayer) is based on all information of which preparer has any knowledge.
          {:else}
            <strong>AKUAN PEMBAYAR CUKAI (AKTA CUKAI PENDAPATAN 1967):</strong> Saya dengan ini mengikrarkan bahawa maklumat yang diberikan dalam penyata ini adalah betul, benar dan lengkap mengikut Akta Cukai Pendapatan 1967. Semua resit dan dokumen sokongan disimpan selama 7 tahun untuk semakan audit HASiL.
          {/if}
        </div>

        <div class="signature-lines-grid">
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-label">Taxpayer Signature (Tandatangan Pembayar Cukai)</div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-label">Date (Tarikh)</div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-label">Paid Preparer / CPA Signature & PTIN</div>
          </div>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Official Printed Return Styling */
  .official-tax-document {
    background: #ffffff;
    color: #000000;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 32px;
    margin-top: 16px;
    box-shadow: var(--shadow);
  }

  /* IRS Header */
  .irs-form-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 3px solid #000;
    padding-bottom: 12px;
    margin-bottom: 16px;
  }
  .irs-header-left { width: 220px; }
  .irs-header-center { flex: 1; text-align: center; }
  .irs-header-right { width: 220px; text-align: right; }
  .form-num { font-size: 1.4rem; line-height: 1; }
  .omb-no { font-size: 0.75rem; color: #444; }

  /* LHDN Header */
  .lhdn-form-header {
    display: flex;
    align-items: center;
    gap: 20px;
    border-bottom: 3px solid #000;
    padding-bottom: 12px;
    margin-bottom: 16px;
  }
  .lhdn-logo {
    width: 60px;
    height: 60px;
    background: #000;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
  }

  /* Official Grid Box */
  .official-grid-box {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    border: 1.5px solid #000;
    margin-bottom: 20px;
  }
  .box-cell {
    padding: 8px 12px;
    border: 0.5px solid #000;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .cell-span-2 { grid-column: span 2; }
  .cell-label { font-size: 0.7rem; text-transform: uppercase; color: #444; letter-spacing: 0.05em; }
  .cell-value { font-size: 0.9rem; color: #000; }

  /* Part Banners */
  .part-banner {
    background: #000;
    color: #fff;
    padding: 6px 12px;
    font-size: 0.85rem;
    letter-spacing: 0.03em;
    margin-top: 16px;
  }

  /* Official Form Tables */
  .form-table {
    border: 1.5px solid #000;
    border-top: none;
    margin-bottom: 20px;
  }
  .table-row {
    display: flex;
    align-items: center;
    border-bottom: 1px solid #ccc;
    padding: 8px 12px;
    font-size: 0.886rem;
  }
  .table-row:last-child { border-bottom: none; }
  .line-num { width: 40px; color: #000; }
  .line-desc { flex: 1; color: #000; }
  .line-amount { width: 140px; text-align: right; font-family: monospace; font-size: 0.95rem; color: #000; }

  .total-row { background: #f8f8f8; border-top: 1.5px solid #000; }
  .highlights { background: #eef2ff; border-top: 2px solid #000; }

  /* Official Ledger Table */
  .official-ledger-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.836rem;
  }
  .official-ledger-table th {
    background: #eee;
    color: #000;
    border-bottom: 1.5px solid #000;
    padding: 8px 10px;
    text-align: left;
  }
  .official-ledger-table td {
    padding: 8px 10px;
    border-bottom: 1px solid #ddd;
    color: #000;
  }

  /* Signature Block */
  .official-signature-block {
    margin-top: 28px;
    border: 1.5px solid #000;
    padding: 16px;
    background: #fafafa;
  }
  .declaration-text {
    font-size: 0.786rem;
    line-height: 1.4;
    color: #222;
    margin-bottom: 24px;
  }
  .signature-lines-grid {
    display: grid;
    grid-template-columns: 2fr 1fr 2fr;
    gap: 24px;
  }
  .sig-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .sig-line {
    border-bottom: 1.5px solid #000;
    height: 32px;
  }
  .sig-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: #333;
  }

  /* PRINT STYLESHEET (Official 8.5x11 / A4 PDF Export) */
  @media print {
    :global(html), :global(body), :global(.app-shell), :global(.main-content), :global(.content-inner), .print-page {
      display: block !important;
      position: static !important;
      width: 100% !important;
      height: auto !important;
      min-height: 0 !important;
      max-height: none !important;
      overflow: visible !important;
      background: #ffffff !important;
      color: #000000 !important;
      padding: 0 !important;
      margin: 0 !important;
    }
    :global(.sidebar),
    :global(.header),
    .no-print {
      display: none !important;
    }
    .official-tax-document {
      border: none !important;
      box-shadow: none !important;
      padding: 0 !important;
      margin: 0 !important;
      width: 100% !important;
    }
    .part-banner {
      background: #000 !important;
      color: #fff !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .highlights {
      background: #f0f0f0 !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  }
</style>
