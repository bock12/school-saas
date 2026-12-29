'use client';

import { useState } from 'react';
import {
  CreditCard,
  Download,
  Landmark,
  CheckCircle2,
  Receipt,
  Award,
  Mail,
  Phone,
  Clock,
  MapPin,
  X,
} from 'lucide-react';
import type {
  StudentFeeLineItem,
  StudentPaymentReceipt,
  StudentPortalBundle,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface FeesReceiptsTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

type FeesSubTab = 'breakdown' | 'receipts' | 'installments' | 'bursary';

function formatMoney(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-US');
  return amount < 0 ? `-${abs}` : abs;
}

function getStatusBadgeClass(status: StudentFeeLineItem['status']): string {
  if (status === 'Paid') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
  }
  if (status === 'Applied') {
    return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300';
  }
  return 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
}

export function FeesReceiptsTab({ bundle, onDownloadDocument }: FeesReceiptsTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<FeesSubTab>('breakdown');
  const [selectedTerm, setSelectedTerm] = useState('Term 1: Sept - Dec 2026');
  const [feeItems, setFeeItems] = useState<StudentFeeLineItem[]>(bundle.feeItems);
  const [receipts, setReceipts] = useState<StudentPaymentReceipt[]>(bundle.paymentReceipts);
  const [selectedInvoice, setSelectedInvoice] = useState<StudentFeeLineItem | null>(null);
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('250000');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const totalFees = feeItems.reduce((acc, item) => acc + item.amount, 0);
  const totalPaid = feeItems.reduce((acc, item) => acc + item.paid, 0);
  const balance = Math.max(0, totalFees - totalPaid);
  const paidPct = totalFees > 0 ? Math.min(100, Math.round((totalPaid / totalFees) * 100)) : 100;
  const currency = bundle.school.currencyCode;
  const hasCreditItem = feeItems.some((item) => item.isCredit);
  const coreItemCount = feeItems.filter((item) => !item.isCredit).length;

  function handleDownloadReceipt(rcp: StudentPaymentReceipt) {
    onDownloadDocument(
      `${bundle.school.name} — ${rcp.receiptNo}`,
      [
        `Student: ${bundle.student.fullName} (${bundle.student.admissionNumber})`,
        `Class: ${bundle.student.streamName}`,
        `Receipt Number: ${rcp.receiptNo}`,
        `Payment Date: ${rcp.dateLabel}`,
        `Description: ${rcp.installmentLabel}`,
        `Method: ${rcp.method}`,
        `Amount Cleared: ${currency} ${rcp.amount.toLocaleString('en-US')}`,
        `Status: ${rcp.status}`,
      ].join('\n'),
    );
  }

  function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    const amt = Math.max(0, Number(payAmount) || 0);
    if (amt <= 0) return;

    const newReceipt: StudentPaymentReceipt = {
      id: `rcp-${Date.now()}`,
      receiptNo: `Receipt #RCP-2026-${String(Date.now()).slice(-4)}`,
      dateLabel: 'Dec 25, 2026',
      installmentLabel: 'Online Portal Payment',
      amount: amt,
      method: payMethod,
      status: 'Cleared',
    };
    setReceipts((prev) => [newReceipt, ...prev]);

    if (balance > 0) {
      let remaining = amt;
      setFeeItems((prev) =>
        prev.map((item) => {
          if (remaining <= 0 || item.paid >= item.amount) return item;
          const owed = item.amount - item.paid;
          const add = Math.min(owed, remaining);
          remaining -= add;
          const newPaid = item.paid + add;
          return {
            ...item,
            paid: newPaid,
            status: newPaid >= item.amount ? 'Paid' : 'Partial',
          };
        }),
      );
    }

    setShowPayModal(false);
    setToastMsg(`Payment receipt ${newReceipt.receiptNo} recorded.`);
    setTimeout(() => setToastMsg(null), 3000);
  }

  const installmentLabel = hasCreditItem
    ? `${coreItemCount} Core Items + Merit Award`
    : `${coreItemCount} Core Items`;

  return (
    <div className="space-y-5 sm:space-y-6">
      {toastMsg && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0B2253] text-white text-xs font-semibold shadow-xl flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 text-[#F5B700] shrink-0" />
          <span className="min-w-0">{toastMsg}</span>
        </div>
      )}

      {/* Breadcrumb */}
      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
        <span>Student Portal</span>
        <span>/</span>
        <span className="font-semibold text-slate-800 dark:text-slate-200">
          Fee Status &amp; Receipts
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Fee Status &amp; Receipts
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            View termly tuition invoices, payment history, official receipts, and installment plans for {bundle.student.currentTerm}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto shrink-0 no-print">
          <button
            type="button"
            onClick={() => setShowPayModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold whitespace-nowrap transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Pay Balance</span>
            <span className="hidden sm:inline">Pay Balance Online</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadDocument(
                `${bundle.school.name} — Fee Statement (${selectedTerm})`,
                [
                  `Student: ${bundle.student.fullName} (${bundle.student.admissionNumber})`,
                  `Total Fees: ${currency} ${totalFees.toLocaleString('en-US')}`,
                  `Paid: ${currency} ${totalPaid.toLocaleString('en-US')}`,
                  `Balance: ${currency} ${balance.toLocaleString('en-US')}`,
                  '',
                  ...feeItems.map(
                    (f) => `${f.name} (${f.category}): ${currency} ${formatMoney(f.amount)} — ${f.status}`,
                  ),
                ].join('\n'),
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Statement PDF</span>
            <span className="hidden sm:inline">Download Statement PDF</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards (2 columns on mobile & tablet, 4 on desktop) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
            <span className="truncate">Term 1 Tuition Fee</span>
          </div>
          <p className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {currency} {totalFees.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Term 1 · {bundle.student.className}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
              <span className="truncate">Amount Paid</span>
            </span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 tabular-nums shrink-0">
              {paidPct}%
            </span>
          </div>
          <p className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {currency} {totalPaid.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-700 dark:text-emerald-400 mt-1 font-medium truncate">
            {balance === 0 ? 'Fully paid' : 'Partial payment'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
              <span className="truncate">Balance</span>
            </span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0',
                balance === 0
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
              )}
            >
              {balance === 0 ? 'Cleared' : 'Due'}
            </span>
          </div>
          <p className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {currency} {balance.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            {balance === 0 ? 'No outstanding arrears' : 'Payable online or Bursar'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
              <span className="truncate">Scholarships</span>
            </span>
            <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 shrink-0">
              Merit
            </span>
          </div>
          <p className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-2 tabular-nums truncate">
            {currency} {bundle.kpis.scholarshipAmount.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Academic Merit Award
          </p>
        </div>
      </div>

      {/* Tabs + Term Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2 sm:pb-0">
        <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mx-1 px-1 text-xs font-semibold">
          {[
            { id: 'breakdown', label: 'Fee Breakdown' },
            { id: 'receipts', label: `Receipts (${receipts.length})` },
            { id: 'installments', label: 'Installment Plan' },
            { id: 'bursary', label: 'Bursary & Aid' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as FeesSubTab)}
              className={cn(
                'pb-2.5 sm:pb-3 border-b-2 transition-colors whitespace-nowrap shrink-0',
                activeSubTab === tab.id
                  ? 'border-[#F5B700] text-slate-900 dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={selectedTerm}
          onChange={(e) => setSelectedTerm(e.target.value)}
          className="w-full sm:w-auto sm:mb-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          <option value="Term 1: Sept - Dec 2026">Term 1: Sept - Dec 2026</option>
          <option value="Term 3: Apr - Jul 2026">Term 3: Apr - Jul 2026</option>
        </select>
      </div>

      {/* Main 2-Column Content (stacked on mobile & tablet, split on xl desktop) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left: Fee Breakdown / Tabs */}
        <section className="xl:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs min-w-0">
          {activeSubTab === 'breakdown' && (
            <>
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Fee Breakdown — {bundle.student.currentTerm}
                </h2>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                  {feeItems.length} {feeItems.length === 1 ? 'line' : 'lines'}
                </span>
              </div>

              {/* Mobile & Tablet Stacked Cards */}
              <div className="lg:hidden p-4 space-y-3">
                {feeItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/40 dark:bg-slate-800/30 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white leading-snug">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.category}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0',
                          getStatusBadgeClass(item.status),
                        )}
                      >
                        {item.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold">
                          Amount
                        </p>
                        <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                          {currency} {formatMoney(item.amount)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold">
                          Paid / Applied
                        </p>
                        <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                          {currency} {formatMoney(item.paid)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(item)}
                      className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold transition-colors"
                    >
                      {item.isCredit ? 'View Award' : 'View Invoice'}
                    </button>
                  </div>
                ))}

                {/* Summary Footer Card */}
                <div className="rounded-xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-extrabold text-slate-900 dark:text-white">
                        Total Term Fees
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                        {installmentLabel}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0',
                        balance === 0
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
                      )}
                    >
                      {balance === 0 ? 'Fully Cleared' : 'Balance Due'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold">
                        Assessed Total
                      </p>
                      <p className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {currency} {totalFees.toLocaleString('en-US')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold">
                        Total Paid
                      </p>
                      <p className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {currency} {totalPaid.toLocaleString('en-US')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                      <th className="py-2.5 px-4">Fee Item</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Amount ({currency})</th>
                      <th className="py-2.5 px-3">Paid ({currency})</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {feeItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                          {item.name}
                        </td>
                        <td className="py-3.5 px-3 text-slate-500 dark:text-slate-400">
                          {item.category}
                        </td>
                        <td className="py-3.5 px-3 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                          {formatMoney(item.amount)}
                        </td>
                        <td className="py-3.5 px-3 font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                          {formatMoney(item.paid)}
                        </td>
                        <td className="py-3.5 px-3">
                          <span
                            className={cn(
                              'inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold',
                              getStatusBadgeClass(item.status),
                            )}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(item)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
                          >
                            {item.isCredit ? 'View Award' : 'View Invoice'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                      <td className="py-3.5 px-4">Total Term Fees</td>
                      <td className="py-3.5 px-3 text-slate-600 dark:text-slate-300">
                        {installmentLabel}
                      </td>
                      <td className="py-3.5 px-3 tabular-nums">
                        {totalFees.toLocaleString('en-US')}
                      </td>
                      <td className="py-3.5 px-3 tabular-nums">
                        {totalPaid.toLocaleString('en-US')}
                      </td>
                      <td
                        className={cn(
                          'py-3.5 px-3',
                          balance === 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400',
                        )}
                      >
                        {balance === 0 ? 'Fully Cleared' : 'Balance Due'}
                      </td>
                      <td className="py-3.5 px-4 text-right">Receipt Available</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}

          {activeSubTab === 'receipts' && (
            <div className="p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                All Official Payment Receipts
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {receipts.map((rcp) => (
                  <div
                    key={rcp.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white break-words">
                        {rcp.receiptNo}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {rcp.dateLabel} · {rcp.installmentLabel} · {rcp.method}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {currency} {rcp.amount.toLocaleString('en-US')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadReceipt(rcp)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        Download PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSubTab === 'installments' && (
            <div className="p-4 sm:p-5 space-y-3 text-xs">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Term 1 Installment Schedule
              </h2>
              <div className="space-y-2.5">
                {[
                  { label: 'Installment 1 (40% Deposit)', due: 'Sep 05, 2026', amt: `${currency} 1,500,000`, status: 'Cleared' },
                  { label: 'Installment 2 (30% Mid-Term)', due: 'Oct 10, 2026', amt: `${currency} 1,500,000`, status: 'Cleared' },
                  { label: 'Installment 3 (30% Final)', due: 'Nov 15, 2026', amt: `${currency} 1,500,000`, status: 'Cleared' },
                ].map((inst) => (
                  <div
                    key={inst.label}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">{inst.label}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        Due: {inst.due}
                      </p>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                      <p className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {inst.amt}
                      </p>
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {inst.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSubTab === 'bursary' && (
            <div className="p-4 sm:p-5 space-y-3 text-xs">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Active Scholarships &amp; Financial Aid
              </h2>
              <div className="p-4 rounded-xl border border-blue-200/70 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 space-y-1.5">
                <p className="font-bold text-blue-950 dark:text-blue-100 leading-snug">
                  Academic Merit Scholarship Award — {currency}{' '}
                  {bundle.kpis.scholarshipAmount.toLocaleString('en-US')}
                </p>
                <p className="text-blue-800 dark:text-blue-300 leading-relaxed">
                  Awarded for maintaining a cumulative GPA above 3.75 and First-Class Honor Roll standing. Automatically credited against Term 1 tuition.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Right Sidebar: Receipts & Bursar Contact (2-col side-by-side on tablets) */}
        <aside className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-6">
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Official Payment Receipts
              </h2>
              <button
                type="button"
                onClick={() => setActiveSubTab('receipts')}
                className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
              >
                View All ({receipts.length})
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {receipts.slice(0, 3).map((rcp) => (
                <div
                  key={rcp.id}
                  className="py-3 flex items-start sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {rcp.receiptNo}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {rcp.dateLabel} · {rcp.installmentLabel}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {currency} {rcp.amount.toLocaleString('en-US')}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] font-semibold">
                        {rcp.status}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadReceipt(rcp)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3 h-3 shrink-0" />
                    <span className="sm:hidden">PDF</span>
                    <span className="hidden sm:inline">Download PDF</span>
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3 text-xs min-w-0">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Bursar Office Contact
              </h2>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                Bursar Office &amp; Billing Support
              </p>
            </div>
            <div className="space-y-2.5 text-slate-600 dark:text-slate-300">
              <p className="flex items-start gap-2 min-w-0">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="break-all min-w-0">
                  Email: {bundle.school.bursarEmail}
                </span>
              </p>
              <p className="flex items-start gap-2 min-w-0">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="min-w-0">Phone: {bundle.school.bursarPhone}</span>
              </p>
              <p className="flex items-start gap-2 min-w-0">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="min-w-0">Hours: {bundle.school.bursarHours}</span>
              </p>
              <p className="flex items-start gap-2 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="min-w-0">Location: {bundle.school.bursarLocation}</span>
              </p>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 leading-relaxed">
              For installment plan inquiries or bank deposit verification, please visit the bursary or send an email with your student ID.
            </p>
          </section>
        </aside>
      </div>

      {/* Invoice Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold leading-snug min-w-0">
                {selectedInvoice.name}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close invoice modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3 text-xs overflow-y-auto">
              <p className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Category</span>
                <span className="font-semibold text-right">{selectedInvoice.category}</span>
              </p>
              <p className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Assessed Amount</span>
                <span className="font-bold tabular-nums text-right">
                  {currency} {formatMoney(selectedInvoice.amount)}
                </span>
              </p>
              <p className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Paid / Applied</span>
                <span className="font-bold tabular-nums text-right">
                  {currency} {formatMoney(selectedInvoice.paid)}
                </span>
              </p>
              <p className="flex justify-between items-center gap-3">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span
                  className={cn(
                    'inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold',
                    getStatusBadgeClass(selectedInvoice.status),
                  )}
                >
                  {selectedInvoice.status}
                </span>
              </p>
              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedInvoice(null)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDownloadDocument(
                      `Fee Item — ${selectedInvoice.name}`,
                      `Student: ${bundle.student.fullName}\nItem: ${selectedInvoice.name}\nAmount: ${currency} ${formatMoney(selectedInvoice.amount)}\nStatus: ${selectedInvoice.status}`,
                    );
                    setSelectedInvoice(null);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold"
                >
                  Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pay Online Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-sm font-bold truncate">Student Fee Payment</h3>
              <button
                type="button"
                onClick={() => setShowPayModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close payment modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <p className="text-slate-500 dark:text-slate-400">
                  Current Outstanding Balance
                </p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {currency} {balance.toLocaleString('en-US')}.00
                </p>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Amount ({currency})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">
                  Payment Method
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full h-10 sm:h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Orange / Afrimoney Mobile Money">Mobile Money</option>
                  <option value="Debit / Visa Card">Debit / Visa Card</option>
                </select>
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold"
                >
                  Confirm &amp; Generate Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
