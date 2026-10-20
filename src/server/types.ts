export type UserRole = 'admin' | 'operator' | 'farmer';

export interface User {
  id: number;
  username: string;
  password_hash: string;
  full_name: string;
  role: UserRole;
  farmer_id?: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
}

export interface Farmer {
  id: number;
  farmer_id: string;
  full_name: string;
  mobile_number: string;
  address: string;
  village: string;
  taluka: string;
  district: string;
  state: string;
  pin_code: string;
  registration_date: string;
  is_active: number;
  emergency_contact?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProcurementRate {
  id: number;
  milk_type: string;
  rate_per_litre: number;
  effective_from: string;
  effective_to?: string | null;
  is_active: number;
  changed_by: string;
  reason: string;
  created_at: string;
}

export type CollectionStatus = 'pending' | 'accepted' | 'partially_accepted' | 'rejected' | 'cancelled';
export type ShiftType = 'morning' | 'evening';
export type MilkType = 'Cow' | 'Buffalo' | 'Mixed';

export interface MilkCollection {
  id: number;
  collection_id: string;
  farmer_id: string;
  collection_date: string;
  collection_time: string;
  shift: ShiftType;
  milk_type: MilkType;
  measured_quantity: number;
  accepted_quantity: number;
  rejected_quantity: number;
  applied_rate: number;
  gross_payable: number;
  quality_status: CollectionStatus;
  operator_username: string;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface QualityTest {
  id: number;
  collection_id: string;
  ph?: number | null;
  temperature?: number | null;
  fat_percentage?: number | null;
  snf?: number | null;
  taste_result?: string | null;
  odour_result?: string | null;
  turbidity?: string | null;
  colour?: string | null;
  prediction_output?: string | null;
  prediction_confidence?: number | null;
  decision: CollectionStatus;
  rejection_reason?: string | null;
  tester_username: string;
  tested_at: string;
  created_at: string;
}

export interface InventoryBatch {
  id: number;
  batch_id: string;
  milk_type: MilkType;
  initial_quantity: number;
  available_quantity: number;
  status: 'active' | 'depleted' | 'expired';
  storage_location: string;
  source_collection_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovement {
  id: number;
  movement_id: string;
  batch_id: string;
  movement_type: 'inward_collection' | 'outward_dispatch' | 'adjustment_loss' | 'adjustment_gain';
  quantity: number;
  reference_id?: string | null;
  reason: string;
  recorded_by: string;
  created_at: string;
}

export interface FarmerPayment {
  id: number;
  payment_id: string;
  farmer_id: string;
  payment_date: string;
  amount: number;
  payment_method: 'Cash' | 'Bank Transfer' | 'UPI';
  transaction_reference?: string | null;
  status: 'completed' | 'pending' | 'failed' | 'cancelled';
  recorded_by: string;
  notes?: string | null;
  created_at: string;
}

export interface Company {
  id: number;
  company_id: string;
  company_name: string;
  contact_person: string;
  phone_number: string;
  email: string;
  address: string;
  city: string;
  state: string;
  gstin?: string | null;
  payment_terms: string;
  is_active: number;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyOrder {
  id: number;
  order_id: string;
  company_id: string;
  milk_type: MilkType;
  ordered_quantity: number;
  selling_rate: number;
  order_date: string;
  expected_delivery_date: string;
  delivered_quantity: number;
  status: 'pending' | 'partially_delivered' | 'completed' | 'cancelled';
  created_at: string;
}

export interface CompanyDelivery {
  id: number;
  delivery_id: string;
  order_id: string;
  company_id: string;
  batch_id: string;
  delivered_quantity: number;
  selling_rate: number;
  total_amount: number;
  delivery_date: string;
  vehicle_number?: string | null;
  dispatch_notes?: string | null;
  status: 'delivered' | 'in_transit' | 'cancelled';
  dispatched_by: string;
  created_at: string;
}

export interface CompanyInvoice {
  id: number;
  invoice_number: string;
  company_id: string;
  order_id: string;
  delivery_id: string;
  invoice_date: string;
  due_date: string;
  milk_type: MilkType;
  quantity: number;
  selling_rate: number;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  amount_received: number;
  status: 'unpaid' | 'partially_paid' | 'paid' | 'cancelled';
  created_at: string;
}

export interface CompanyReceipt {
  id: number;
  receipt_id: string;
  company_id: string;
  invoice_number: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  reference_number?: string | null;
  recorded_by: string;
  notes?: string | null;
  created_at: string;
}

export interface Expense {
  id: number;
  expense_id: string;
  expense_date: string;
  category: string;
  amount: number;
  description: string;
  payment_method: string;
  reference?: string | null;
  recorded_by: string;
  created_at: string;
}

export interface AuditLog {
  id: number;
  action: string;
  actor_username: string;
  actor_role: string;
  target_type: string;
  target_id: string;
  details: string;
  ip_address?: string | null;
  created_at: string;
}
