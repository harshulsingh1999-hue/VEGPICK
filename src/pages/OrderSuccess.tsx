import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle, Printer } from 'lucide-react';
import type { Order } from '../lib/data';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { formatCurrency } from '../lib/utils';
import { BillPrintModal } from '../components/BillPrintModal';

export const OrderSuccess = () => {
  const location = useLocation();
  const { orders } = useAuth();
  const { appSettings } = useStore();
  const [showBillModal, setShowBillModal] = useState(false);

  const stateOrder = (location.state as { order?: Order } | null)?.order;
  const recentOrder = stateOrder || orders[0] || null;

  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-4 text-center bg-white">
      <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mb-6 animate-bounce">
        <CheckCircle className="text-green-600" size={48} />
      </div>
      <h1 className="text-3xl font-bold text-gray-800 mb-2">Order Placed!</h1>
      {recentOrder ? (
        <p className="text-gray-600 text-sm mb-8 max-w-xs">
          Order <span className="font-bold text-gray-900">#{recentOrder.id}</span> ({formatCurrency(recentOrder.total)}) confirmed for {recentOrder.deliverySlot}.
        </p>
      ) : (
        <p className="text-gray-500 mb-8 max-w-xs">Your fresh veggies will be delivered to your doorstep soon.</p>
      )}

      <div className="space-y-3 w-full max-w-xs">
        {recentOrder && (
          <button
            type="button"
            onClick={() => setShowBillModal(true)}
            className="w-full bg-white border border-gray-200 text-gray-800 py-3 rounded-xl font-semibold hover:bg-gray-50 flex items-center justify-center gap-2 transition-colors"
          >
            <Printer size={18} className="text-green-600" />
            Print / Download Bill
          </button>
        )}
        <Link to="/orders" className="block w-full bg-green-600 text-white py-3 rounded-xl font-medium hover:bg-green-700">
          Track Order
        </Link>
        <Link to="/home" className="block w-full bg-gray-100 text-gray-700 py-3 rounded-xl font-medium hover:bg-gray-200">
          Continue Shopping
        </Link>
      </div>

      {showBillModal && recentOrder && (
        <BillPrintModal
          order={recentOrder}
          appSettings={appSettings}
          onClose={() => setShowBillModal(false)}
        />
      )}
    </div>
  );
};
