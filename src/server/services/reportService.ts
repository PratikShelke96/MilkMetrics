import { getDatabase } from '../db.js';

export function getDashboardOverviewMetrics() {
  const db = getDatabase();
  const today = new Date().toISOString().split('T')[0];

  // Farmers
  const farmersCount = db.prepare(`
    SELECT 
      COUNT(*) as total_farmers,
      COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) as active_farmers
    FROM farmers
  `).get() as { total_farmers: number; active_farmers: number };

  // Today's Collections
  const todayCollections = db.prepare(`
    SELECT 
      COALESCE(SUM(measured_quantity), 0) as total_qty,
      COALESCE(SUM(accepted_quantity), 0) as accepted_qty,
      COALESCE(SUM(rejected_quantity), 0) as rejected_qty,
      COALESCE(SUM(CASE WHEN quality_status = 'pending' THEN measured_quantity ELSE 0 END), 0) as pending_qty,
      COALESCE(SUM(gross_payable), 0) as today_earnings
    FROM collections
    WHERE collection_date = ?
  `).get(today) as { total_qty: number; accepted_qty: number; rejected_qty: number; pending_qty: number; today_earnings: number };

  // Overall Collections
  const allTimeCollections = db.prepare(`
    SELECT 
      COALESCE(SUM(measured_quantity), 0) as total_litres,
      COALESCE(SUM(accepted_quantity), 0) as accepted_litres,
      COALESCE(SUM(rejected_quantity), 0) as rejected_litres,
      COALESCE(SUM(gross_payable), 0) as total_farmer_earnings
    FROM collections
  `).get() as { total_litres: number; accepted_litres: number; rejected_litres: number; total_farmer_earnings: number };

  // Inventory
  const inventoryRow = db.prepare(`
    SELECT COALESCE(SUM(available_quantity), 0) as available_litres
    FROM inventory_batches
    WHERE status = 'active'
  `).get() as { available_litres: number };

  // Payments & Farmer Outstandings
  const paymentsRow = db.prepare(`
    SELECT 
      COALESCE(SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END), 0) as total_farmer_paid
    FROM farmer_payments
  `).get() as { total_farmer_paid: number };

  const outstandingFarmerPayables = Math.max(0, Math.round((allTimeCollections.total_farmer_earnings - paymentsRow.total_farmer_paid) * 100) / 100);

  // Companies & Receivables
  const invoicesRow = db.prepare(`
    SELECT 
      COALESCE(SUM(total_amount), 0) as total_invoiced,
      COALESCE(SUM(amount_received), 0) as total_received
    FROM company_invoices
    WHERE status != 'cancelled'
  `).get() as { total_invoiced: number; total_received: number };

  const outstandingCompanyReceivables = Math.max(0, Math.round((invoicesRow.total_invoiced - invoicesRow.total_received) * 100) / 100);

  // Expenses
  const expensesRow = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total_expenses
    FROM expenses
  `).get() as { total_expenses: number };

  // Recent 7 days trend for charts
  const sevenDaysTrend = db.prepare(`
    SELECT 
      collection_date as date,
      COALESCE(SUM(measured_quantity), 0) as total_litres,
      COALESCE(SUM(accepted_quantity), 0) as accepted_litres,
      COALESCE(SUM(rejected_quantity), 0) as rejected_litres,
      COALESCE(SUM(CASE WHEN shift = 'morning' THEN measured_quantity ELSE 0 END), 0) as morning_litres,
      COALESCE(SUM(CASE WHEN shift = 'evening' THEN measured_quantity ELSE 0 END), 0) as evening_litres
    FROM collections
    GROUP BY collection_date
    ORDER BY collection_date DESC
    LIMIT 7
  `).all().reverse();

  // Shift split all-time
  const shiftSplit = db.prepare(`
    SELECT 
      shift,
      COALESCE(SUM(measured_quantity), 0) as quantity,
      COUNT(*) as count
    FROM collections
    GROUP BY shift
  `).all();

  // Milk type breakdown
  const milkTypeBreakdown = db.prepare(`
    SELECT 
      milk_type,
      COALESCE(SUM(measured_quantity), 0) as total_quantity,
      COALESCE(SUM(accepted_quantity), 0) as accepted_quantity
    FROM collections
    GROUP BY milk_type
  `).all();

  return {
    farmers: {
      total: farmersCount.total_farmers,
      active: farmersCount.active_farmers,
    },
    today: {
      date: today,
      totalQuantity: Math.round(todayCollections.total_qty * 100) / 100,
      acceptedQuantity: Math.round(todayCollections.accepted_qty * 100) / 100,
      rejectedQuantity: Math.round(todayCollections.rejected_qty * 100) / 100,
      pendingDecisionQuantity: Math.round(todayCollections.pending_qty * 100) / 100,
      earnings: Math.round(todayCollections.today_earnings * 100) / 100,
    },
    inventory: {
      availableStockLitres: Math.round(inventoryRow.available_litres * 100) / 100,
    },
    finances: {
      totalFarmerEarnings: Math.round(allTimeCollections.total_farmer_earnings * 100) / 100,
      totalFarmerPaid: Math.round(paymentsRow.total_farmer_paid * 100) / 100,
      outstandingFarmerPayables,
      totalCompanyInvoiced: Math.round(invoicesRow.total_invoiced * 100) / 100,
      totalCompanyReceived: Math.round(invoicesRow.total_received * 100) / 100,
      outstandingCompanyReceivables,
      totalExpenses: Math.round(expensesRow.total_expenses * 100) / 100,
    },
    allTime: {
      totalLitresCollected: Math.round(allTimeCollections.total_litres * 100) / 100,
      totalLitresAccepted: Math.round(allTimeCollections.accepted_litres * 100) / 100,
      totalLitresRejected: Math.round(allTimeCollections.rejected_litres * 100) / 100,
    },
    charts: {
      sevenDaysTrend,
      shiftSplit,
      milkTypeBreakdown,
    }
  };
}

export function getFullTraceabilityReport(limit = 20) {
  const db = getDatabase();
  // Trace collections -> inventory batches -> dispatches -> invoices
  const rows = db.prepare(`
    SELECT 
      c.collection_id,
      c.collection_date,
      c.shift,
      c.milk_type,
      c.farmer_id,
      f.full_name as farmer_name,
      c.accepted_quantity,
      b.batch_id,
      b.storage_location,
      b.available_quantity as batch_remaining_qty,
      d.delivery_id,
      d.delivered_quantity,
      d.delivery_date,
      cmp.company_name,
      inv.invoice_number,
      inv.status as invoice_status
    FROM collections c
    JOIN farmers f ON c.farmer_id = f.farmer_id
    LEFT JOIN inventory_batches b ON b.source_collection_id = c.collection_id
    LEFT JOIN company_deliveries d ON d.batch_id = b.batch_id
    LEFT JOIN companies cmp ON cmp.company_id = d.company_id
    LEFT JOIN company_invoices inv ON inv.delivery_id = d.delivery_id
    WHERE c.quality_status = 'accepted'
    ORDER BY c.collection_date DESC, c.id DESC
    LIMIT ?
  `).all(limit);

  return rows;
}
