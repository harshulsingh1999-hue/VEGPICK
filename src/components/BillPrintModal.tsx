import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { Download, Printer, Receipt, FileText, X, CheckCircle2 } from 'lucide-react';
import type { AppSettings, Order } from '../lib/data';
import {
  formatCurrency,
  formatPaymentMethodLabel,
  getOrderBillingBreakdown
} from '../lib/utils';
import { useToast } from '../context/ToastContext';

interface BillPrintModalProps {
  order: Order;
  appSettings?: AppSettings;
  onClose: () => void;
}

type BillFormat = 'standard' | 'thermal';

const formatWeightDisplay = (grams: number): string => {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return Number.isInteger(kg) ? `${kg} kg` : `${kg.toFixed(2).replace(/\.?0+$/, '')} kg`;
  }
  return `${grams} g`;
};

const formatBillDateTime = (raw?: string): string => {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return format(d, 'dd MMM yyyy, hh:mm a');
};

const drawWrappedText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number => {
  const words = text.split(' ');
  let line = '';
  let currentY = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = word;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
};

export const BillPrintModal: React.FC<BillPrintModalProps> = ({
  order,
  appSettings,
  onClose
}) => {
  const [billFormat, setBillFormat] = useState<BillFormat>('standard');
  const [downloadingPng, setDownloadingPng] = useState(false);
  const { showToast } = useToast();

  const billing = getOrderBillingBreakdown(order, appSettings);
  const items = order.items || [];
  const totalUnits = items.reduce((sum, item) => sum + Math.max(1, item.quantity || 1), 0);
  const merchantPayeeName =
    (appSettings?.upiPayeeName || '').trim() || 'FreshVeggie Delivery';
  const addressLine = order.address?.street
    ? `${order.address.street}, ${order.address.city || ''} ${order.address.zip ? `- ${order.address.zip}` : ''}`.trim()
    : 'Saved Customer Address';

  useEffect(() => {
    document.body.classList.add('bill-printing-active');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('bill-printing-active');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      showToast('Print dialog blocked by browser. Use Download PNG Bill instead.', 'error');
    }
  };

  const handleDownloadReceiptImage = async () => {
    setDownloadingPng(true);
    try {
      const width = 820;
      const padding = 48;
      const rowHeight = 38;
      const estimatedHeight = 560 + items.length * rowHeight + (order.paymentReference ? 30 : 0);
      const scale = 2;

      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = estimatedHeight * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas unavailable');
      }
      ctx.scale(scale, scale);

      // Crisp white invoice surface
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, estimatedHeight);

      // Header bar
      ctx.fillStyle = '#15803d';
      ctx.fillRect(0, 0, width, 12);

      let y = 52;
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(merchantPayeeName, padding, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#15803d';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('TAX INVOICE / BILL', width - padding, y - 4);
      ctx.textAlign = 'left';

      y += 24;
      ctx.fillStyle = '#4b5563';
      ctx.font = '13px sans-serif';
      ctx.fillText(
        `Fresh Produce Store · Order #${order.id} · ${formatBillDateTime(order.date)}`,
        padding,
        y
      );

      y += 22;
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();

      // Customer & Delivery block
      y += 28;
      ctx.fillStyle = '#6b7280';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('BILLED TO & DELIVERY ADDRESS', padding, y);
      y += 20;
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(
        `${order.customerName || 'Customer'}  (+${order.customerPhone || 'N/A'})`,
        padding,
        y
      );
      y += 20;
      ctx.fillStyle = '#374151';
      ctx.font = '13px sans-serif';
      y = drawWrappedText(ctx, addressLine, padding, y, width - padding * 2, 18);
      ctx.fillStyle = '#4b5563';
      ctx.fillText(
        `Slot: ${order.deliverySlot || 'Standard'}  ·  Payment: ${order.paymentChannelLabel || formatPaymentMethodLabel(order.paymentMethod)} (${(order.paymentStatus || 'pending').toUpperCase()})`,
        padding,
        y + 4
      );
      y += 22;
      if (order.paymentReference) {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillText(`Payment Ref / UTR: ${order.paymentReference}`, padding, y + 4);
        y += 22;
      }

      // Items table header
      y += 12;
      ctx.fillStyle = '#f3f4f6';
      ctx.fillRect(padding, y, width - padding * 2, 34);
      ctx.fillStyle = '#374151';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('ITEM DESCRIPTION', padding + 12, y + 22);
      ctx.textAlign = 'right';
      ctx.fillText('QTY / PACK', width - padding - 200, y + 22);
      ctx.fillText('RATE/KG', width - padding - 105, y + 22);
      ctx.fillText('AMOUNT', width - padding - 12, y + 22);
      ctx.textAlign = 'left';
      y += 34;

      items.forEach((item, index) => {
        const lineAmt = Math.round((item.pricePerKg / 1000) * item.selectedWeight * item.quantity);
        if (index % 2 === 1) {
          ctx.fillStyle = '#fafafa';
          ctx.fillRect(padding, y, width - padding * 2, rowHeight);
        }
        ctx.fillStyle = '#111827';
        ctx.font = '600 13px sans-serif';
        ctx.fillText(`${index + 1}. ${item.name.slice(0, 34)}`, padding + 12, y + 24);
        ctx.fillStyle = '#4b5563';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(
          `${formatWeightDisplay(item.selectedWeight)} × ${item.quantity}`,
          width - padding - 200,
          y + 24
        );
        ctx.fillText(`Rs.${item.pricePerKg}`, width - padding - 105, y + 24);
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(`Rs.${lineAmt}`, width - padding - 12, y + 24);
        ctx.textAlign = 'left';
        y += rowHeight;
      });

      y += 16;
      ctx.strokeStyle = '#d1d5db';
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();

      // Summary totals
      const drawSummaryRow = (label: string, value: string, bold = false, color = '#374151') => {
        y += 26;
        ctx.fillStyle = bold ? '#111827' : color;
        ctx.font = bold ? 'bold 17px sans-serif' : '13px sans-serif';
        ctx.fillText(label, width - padding - 340, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = bold ? '#15803d' : color;
        ctx.fillText(value, width - padding - 12, y);
        ctx.textAlign = 'left';
      };

      drawSummaryRow(`Items Subtotal (${totalUnits} packs)`, `Rs.${billing.subtotal}`);
      drawSummaryRow(
        `GST / Taxes${billing.taxRate > 0 ? ` (${billing.taxRate}%)` : ''}`,
        `+ Rs.${billing.taxAmount}`
      );
      drawSummaryRow(
        'Delivery Fee',
        billing.deliveryFee === 0 ? 'FREE' : `+ Rs.${billing.deliveryFee}`
      );
      if (billing.discountAmount > 0 || billing.couponCode) {
        drawSummaryRow(
          `Discount${billing.couponCode ? ` (${billing.couponCode})` : ''}`,
          `- Rs.${billing.discountAmount}`,
          false,
          '#15803d'
        );
      }

      y += 14;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(width - padding - 340, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();

      drawSummaryRow('GRAND TOTAL', `Rs.${billing.grandTotal}`, true);

      y += 42;
      ctx.fillStyle = '#6b7280';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Thank you for ordering from ${merchantPayeeName}! Electronically generated invoice.`,
        width / 2,
        y
      );
      ctx.textAlign = 'left';

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (!blob) throw new Error('Could not encode PNG receipt');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `FreshVeggie_Bill_${order.id}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`Downloaded receipt for #${order.id}`, 'success');
    } catch {
      showToast('Could not generate receipt image.', 'error');
    } finally {
      setDownloadingPng(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      id="printable-bill-portal"
      className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-print-modal-title"
    >
      <div
        id="printable-bill-backdrop"
        className="bg-gray-100 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Non-printable Action Toolbar */}
        <div className="print:hidden bg-white border-b border-gray-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-green-50 border border-green-200 text-green-700 flex items-center justify-center shrink-0">
              <Printer size={18} />
            </div>
            <div>
              <h2 id="bill-print-modal-title" className="text-sm font-bold text-gray-900">
                Bill &amp; Tax Invoice #{order.id}
              </h2>
              <p className="text-[11px] text-gray-500">
                Switch between A4 Invoice and 80mm Thermal POS Receipt
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format Toggle */}
            <div className="flex items-center bg-gray-100 p-1 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setBillFormat('standard')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 whitespace-nowrap transition-colors ${
                  billFormat === 'standard'
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <FileText size={13} /> A4 Bill
              </button>
              <button
                type="button"
                onClick={() => setBillFormat('thermal')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 whitespace-nowrap transition-colors ${
                  billFormat === 'thermal'
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Receipt size={13} /> 80mm POS
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close bill preview"
              className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Bill Preview Area */}
        <div className="p-4 sm:p-6 overflow-y-auto print:p-0 print:overflow-visible flex-1">
          {billFormat === 'standard' ? (
            /* A4 / Standard Retail Tax Invoice */
            <div
              id="printable-bill-sheet"
              className="bg-white border border-gray-200 rounded-xl p-6 sm:p-8 shadow-xs text-gray-900 space-y-6 mx-auto max-w-[680px]"
            >
              {/* Invoice Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-gray-200 pb-5">
                <div>
                  <h3 className="text-xl font-extrabold tracking-tight text-green-700">
                    {merchantPayeeName}
                  </h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Farm-Fresh Vegetables &amp; Produce Delivery
                  </p>
                  {appSettings?.upiId && (
                    <p className="text-[11px] font-mono text-gray-500 mt-1">
                      Merchant UPI: {appSettings.upiId}
                    </p>
                  )}
                </div>

                <div className="sm:text-right">
                  <p className="text-xs font-bold tracking-wider uppercase text-gray-500">
                    Tax Invoice / Retail Bill
                  </p>
                  <p className="text-base font-extrabold text-gray-900 mt-0.5 tabular-nums">
                    #{order.id}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Date: {formatBillDateTime(order.date)}
                  </p>
                </div>
              </div>

              {/* Customer + Payment Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                <div className="space-y-1">
                  <p className="font-bold uppercase tracking-wider text-gray-400 text-[11px]">
                    Billed To &amp; Delivery Address
                  </p>
                  <p className="text-sm font-bold text-gray-900">
                    {order.customerName || 'FreshVeggie Customer'}
                  </p>
                  <p className="text-gray-700 font-mono">
                    +{order.customerPhone || 'Not Provided'}
                  </p>
                  <p className="text-gray-600 leading-relaxed">
                    {order.address?.label ? `${order.address.label}: ` : ''}
                    {addressLine}
                  </p>
                </div>

                <div className="space-y-1 sm:text-right">
                  <p className="font-bold uppercase tracking-wider text-gray-400 text-[11px]">
                    Dispatch &amp; Payment Details
                  </p>
                  <p className="text-gray-700">
                    <span className="text-gray-500">Delivery Slot:</span>{' '}
                    <span className="font-semibold text-gray-900">
                      {order.deliverySlot || 'Standard'}
                    </span>
                  </p>
                  <p className="text-gray-700">
                    <span className="text-gray-500">Order Status:</span>{' '}
                    <span className="font-bold uppercase text-gray-900">
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </p>
                  <p className="text-gray-700">
                    <span className="text-gray-500">Payment Mode:</span>{' '}
                    <span className="font-semibold text-gray-900">
                      {order.paymentChannelLabel || formatPaymentMethodLabel(order.paymentMethod)}
                      {order.cardLast4 ? ` (${order.cardNetwork || 'Card'} •••• ${order.cardLast4})` : ''}
                    </span>
                  </p>
                  <p className="text-gray-700">
                    <span className="text-gray-500">Payment Status:</span>{' '}
                    <span
                      className={`font-bold uppercase ${
                        order.paymentStatus === 'paid' || order.paymentStatus === 'collected'
                          ? 'text-green-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {order.paymentStatus || 'pending'}
                    </span>
                  </p>
                  {order.paymentReference && (
                    <p className="text-gray-700 font-mono text-[11px]">
                      Ref/UTR: {order.paymentReference}
                    </p>
                  )}
                  {order.assignedToName && (
                    <p className="text-gray-700">
                      <span className="text-gray-500">Partner:</span>{' '}
                      <span className="font-semibold">{order.assignedToName}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Itemized Table */}
              <div className="overflow-x-auto border border-gray-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase font-bold">
                    <tr>
                      <th className="py-2.5 px-3 w-8">#</th>
                      <th className="py-2.5 px-3">Item Description</th>
                      <th className="py-2.5 px-3 text-right">Pack × Qty</th>
                      <th className="py-2.5 px-3 text-right">Rate/kg</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {items.map((item, idx) => {
                      const qty = Math.max(1, item.quantity || 1);
                      const lineTotal = Math.round(
                        (item.pricePerKg / 1000) * item.selectedWeight * qty
                      );
                      return (
                        <tr key={`${item.id}-${item.selectedWeight}-${idx}`}>
                          <td className="py-2.5 px-3 text-gray-400 tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-gray-900">{item.name}</p>
                            {item.category && (
                              <p className="text-[11px] text-gray-400">{item.category}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-gray-700 tabular-nums whitespace-nowrap">
                            {formatWeightDisplay(item.selectedWeight)} × {qty}
                          </td>
                          <td className="py-2.5 px-3 text-right text-gray-600 tabular-nums whitespace-nowrap">
                            {formatCurrency(item.pricePerKg)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">
                            {formatCurrency(lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Totals Summary */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 pt-1">
                <div className="text-[11px] text-gray-500 space-y-1 max-w-xs">
                  {order.settlementTargetSummary && (
                    <p className="text-gray-600">
                      <strong>Settlement:</strong> {order.settlementTargetSummary}
                    </p>
                  )}
                  <p>Printed: {format(new Date(), 'dd MMM yyyy, hh:mm a')}</p>
                  <p>This is a system-generated tax invoice for fresh produce delivery.</p>
                </div>

                <div className="w-full sm:w-72 space-y-2 text-xs bg-gray-50 border border-gray-200 rounded-lg p-4">
                  <div className="flex justify-between text-gray-600">
                    <span>Items Subtotal ({totalUnits} packs)</span>
                    <span className="font-semibold text-gray-900 tabular-nums">
                      {formatCurrency(billing.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>GST / Taxes{billing.taxRate > 0 ? ` (${billing.taxRate}%)` : ''}</span>
                    <span className="font-semibold text-gray-900 tabular-nums">
                      + {formatCurrency(billing.taxAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Delivery Fee</span>
                    <span className="font-semibold text-gray-900 tabular-nums">
                      {billing.deliveryFee === 0 ? 'FREE' : `+ ${formatCurrency(billing.deliveryFee)}`}
                    </span>
                  </div>
                  {(billing.discountAmount > 0 || billing.couponCode) && (
                    <div className="flex justify-between text-green-700 font-medium">
                      <span>
                        Coupon Discount{billing.couponCode ? ` (${billing.couponCode})` : ''}
                      </span>
                      <span className="font-bold tabular-nums">
                        - {formatCurrency(billing.discountAmount)}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-gray-300 pt-2.5 mt-1 flex justify-between items-center text-base font-extrabold text-gray-900">
                    <span>Grand Total</span>
                    <span className="text-green-700 tabular-nums">
                      {formatCurrency(billing.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* 80mm Thermal POS Receipt */
            <div
              id="printable-bill-sheet"
              className="bg-white border border-gray-300 rounded-lg p-5 font-mono text-[12px] text-gray-900 mx-auto max-w-[340px] shadow-xs space-y-3"
            >
              <div className="text-center border-b border-dashed border-gray-400 pb-3 space-y-0.5">
                <p className="font-extrabold text-base uppercase tracking-wide">
                  {merchantPayeeName}
                </p>
                <p className="text-[11px] text-gray-600">Farm-Fresh Vegetables &amp; Produce</p>
                <p className="text-[11px] font-bold pt-1">*** RETAIL BILL / RECEIPT ***</p>
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-gray-400 pb-3">
                <div className="flex justify-between">
                  <span>Bill No:</span>
                  <span className="font-bold">#{order.id}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{formatBillDateTime(order.date)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span className="font-bold truncate max-w-[180px]">
                    {order.customerName || 'Customer'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Phone:</span>
                  <span>+{order.customerPhone || 'N/A'}</span>
                </div>
                <p className="text-[10px] text-gray-600 pt-0.5 break-words">
                  Addr: {addressLine}
                </p>
                <p className="text-[10px] text-gray-600">Slot: {order.deliverySlot}</p>
              </div>

              <div className="border-b border-dashed border-gray-400 pb-3">
                <div className="flex justify-between font-bold text-[11px] border-b border-gray-300 pb-1 mb-1.5">
                  <span>ITEM</span>
                  <span>AMT</span>
                </div>
                <div className="space-y-1.5">
                  {items.map((item, idx) => {
                    const qty = Math.max(1, item.quantity || 1);
                    const lineTotal = Math.round(
                      (item.pricePerKg / 1000) * item.selectedWeight * qty
                    );
                    return (
                      <div key={`${item.id}-${item.selectedWeight}-${idx}`} className="text-[11px]">
                        <div className="flex justify-between gap-2">
                          <span className="font-semibold">{item.name}</span>
                          <span className="font-bold tabular-nums shrink-0">
                            {formatCurrency(lineTotal)}
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-500 tabular-nums">
                          {formatWeightDisplay(item.selectedWeight)} × {qty} @ {formatCurrency(item.pricePerKg)}/kg
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-gray-400 pb-3 tabular-nums">
                <div className="flex justify-between">
                  <span>Subtotal ({totalUnits} packs)</span>
                  <span>{formatCurrency(billing.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>GST{billing.taxRate > 0 ? ` (${billing.taxRate}%)` : ''}</span>
                  <span>+ {formatCurrency(billing.taxAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery</span>
                  <span>{billing.deliveryFee === 0 ? 'FREE' : `+ ${formatCurrency(billing.deliveryFee)}`}</span>
                </div>
                {(billing.discountAmount > 0 || billing.couponCode) && (
                  <div className="flex justify-between font-semibold">
                    <span>Discount {billing.couponCode || ''}</span>
                    <span>- {formatCurrency(billing.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-extrabold border-t border-gray-300 pt-1.5 mt-1">
                  <span>NET PAYABLE</span>
                  <span>{formatCurrency(billing.grandTotal)}</span>
                </div>
              </div>

              <div className="text-center text-[10px] text-gray-600 space-y-1 pt-1">
                <p>
                  Mode: {order.paymentChannelLabel || formatPaymentMethodLabel(order.paymentMethod)}{' '}
                  ({(order.paymentStatus || 'pending').toUpperCase()})
                </p>
                {order.paymentReference && <p>Ref: {order.paymentReference}</p>}
                <p className="font-bold pt-1">Thank you! Shop Fresh Again.</p>
              </div>
            </div>
          )}
        </div>

        {/* Non-printable Bottom Action Bar */}
        <div className="print:hidden bg-white border-t border-gray-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <CheckCircle2 size={14} className="text-green-600 shrink-0" />
            <span>Ready to print or save receipt copy</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={downloadingPng}
              onClick={handleDownloadReceiptImage}
              className="px-4 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-60 text-xs font-bold text-gray-700 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download size={14} />
              {downloadingPng ? 'Saving PNG...' : 'Download PNG Bill'}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-colors"
            >
              <Printer size={14} />
              Print Bill
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
