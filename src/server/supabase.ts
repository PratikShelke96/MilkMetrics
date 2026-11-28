import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hashPassword } from './auth.js';

let supabaseInstance: SupabaseClient | null = null;
let seedPromise: Promise<void> | null = null;

export function getSupabaseConfig(): { url: string; serviceKey: string } {
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  return { url, serviceKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, serviceKey } = getSupabaseConfig();
  return Boolean(url && serviceKey);
}

export function getSupabaseClient(): SupabaseClient {
  if (supabaseInstance) {
    return supabaseInstance;
  }

  const { url, serviceKey } = getSupabaseConfig();
  if (!url) {
    throw new Error('SUPABASE_URL is not configured in environment variables.');
  }
  if (!serviceKey) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) is not configured in environment variables.'
    );
  }

  supabaseInstance = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return supabaseInstance;
}

export function throwIfSupabaseError(error: { message: string } | null, context: string): void {
  if (error) {
    throw new Error(`${context}: ${error.message}`);
  }
}

export async function ensureSupabaseSeeded(): Promise<void> {
  if (!isSupabaseConfigured()) {
    return;
  }
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    const supabase = getSupabaseClient();
    const now = new Date().toISOString();

    const { count: rateCount, error: rateErr } = await supabase
      .from('procurement_rates')
      .select('*', { count: 'exact', head: true });
    throwIfSupabaseError(rateErr, 'Failed checking procurement_rates');

    if ((rateCount ?? 0) === 0) {
      const { error } = await supabase.from('procurement_rates').insert([
        { milk_type: 'Cow', rate_per_litre: 80.0, effective_from: now, is_active: 1, changed_by: 'system', reason: 'Default baseline procurement rate', created_at: now },
        { milk_type: 'Buffalo', rate_per_litre: 80.0, effective_from: now, is_active: 1, changed_by: 'system', reason: 'Default baseline procurement rate', created_at: now },
        { milk_type: 'Mixed', rate_per_litre: 80.0, effective_from: now, is_active: 1, changed_by: 'system', reason: 'Default baseline procurement rate', created_at: now },
      ]);
      throwIfSupabaseError(error, 'Failed seeding procurement_rates');
    }

    const { count: adminCount, error: userErr } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'admin');
    throwIfSupabaseError(userErr, 'Failed checking users');

    if ((adminCount ?? 0) === 0) {
      const { error } = await supabase.from('users').insert([
        {
          username: 'admin',
          password_hash: hashPassword('Admin@123'),
          full_name: 'System Administrator',
          role: 'admin',
          is_active: 1,
          created_at: now,
          updated_at: now,
        },
        {
          username: 'operator1',
          password_hash: hashPassword('Operator@123'),
          full_name: 'Rajesh Patil (Shift Incharge)',
          role: 'operator',
          is_active: 1,
          created_at: now,
          updated_at: now,
        },
      ]);
      throwIfSupabaseError(error, 'Failed seeding users');
    }

    const { count: settingsCount, error: settingsErr } = await supabase
      .from('system_settings')
      .select('*', { count: 'exact', head: true });
    throwIfSupabaseError(settingsErr, 'Failed checking system_settings');

    if ((settingsCount ?? 0) === 0) {
      const { error } = await supabase.from('system_settings').insert([
        { key: 'business_name', value: 'MilkMetrics Dairy Operations', updated_at: now },
        { key: 'default_rate', value: '80.00', updated_at: now },
        { key: 'timezone', value: 'Asia/Kolkata', updated_at: now },
        { key: 'currency_symbol', value: '₹', updated_at: now },
        { key: 'center_code', value: 'CC-PUNE-01', updated_at: now },
        { key: 'contact_phone', value: '+91 98220 12345', updated_at: now },
        { key: 'contact_email', value: 'operations@milkmetrics.in', updated_at: now },
      ]);
      throwIfSupabaseError(error, 'Failed seeding system_settings');
    }

    const { count: farmersCount, error: farmersErr } = await supabase
      .from('farmers')
      .select('*', { count: 'exact', head: true });
    throwIfSupabaseError(farmersErr, 'Failed checking farmers');

    if ((farmersCount ?? 0) === 0) {
      const { error: fInsErr } = await supabase.from('farmers').insert([
        {
          farmer_id: 'FMR-00001',
          full_name: 'Ramesh Tukaram Shinde',
          mobile_number: '9822011001',
          address: 'Gat No. 42, River Bank',
          village: 'Shirwal',
          taluka: 'Khandala',
          district: 'Satara',
          state: 'Maharashtra',
          pin_code: '412801',
          registration_date: '2026-01-10',
          is_active: 1,
          emergency_contact: '9822011002',
          notes: 'Grade A Holstein Friesian cows',
          created_at: now,
          updated_at: now,
        },
        {
          farmer_id: 'FMR-00002',
          full_name: 'Sunita Balasaheb Deshmukh',
          mobile_number: '9822011003',
          address: 'Near Primary School',
          village: 'Morgaon',
          taluka: 'Baramati',
          district: 'Pune',
          state: 'Maharashtra',
          pin_code: '412304',
          registration_date: '2026-01-15',
          is_active: 1,
          emergency_contact: '9822011004',
          notes: 'Murrah Buffaloes herd',
          created_at: now,
          updated_at: now,
        },
        {
          farmer_id: 'FMR-00003',
          full_name: 'Anand Vithalrao Kadam',
          mobile_number: '9822011005',
          address: 'Plot 12, Kisan Nagar',
          village: 'Nira',
          taluka: 'Purandar',
          district: 'Pune',
          state: 'Maharashtra',
          pin_code: '412102',
          registration_date: '2026-02-01',
          is_active: 1,
          emergency_contact: '9822011006',
          notes: 'High quality indigenous Gir cows',
          created_at: now,
          updated_at: now,
        },
        {
          farmer_id: 'FMR-00004',
          full_name: 'Dnyaneshwar Maruti Jagtap',
          mobile_number: '9822011007',
          address: 'Mhaswad Road',
          village: 'Saswad',
          taluka: 'Purandar',
          district: 'Pune',
          state: 'Maharashtra',
          pin_code: '412301',
          registration_date: '2026-02-20',
          is_active: 1,
          emergency_contact: null,
          notes: 'Daily morning and evening regular',
          created_at: now,
          updated_at: now,
        },
      ]);
      throwIfSupabaseError(fInsErr, 'Failed seeding farmers');

      await supabase.from('users').upsert(
        {
          username: 'farmer1',
          password_hash: hashPassword('Farmer@123'),
          full_name: 'Ramesh Tukaram Shinde',
          role: 'farmer',
          farmer_id: 'FMR-00001',
          is_active: 1,
          created_at: now,
          updated_at: now,
        },
        { onConflict: 'username' }
      );

      await supabase.from('companies').upsert(
        [
          {
            company_id: 'CMP-00001',
            company_name: 'Sahyadri Agro & Dairy Products Ltd.',
            contact_person: 'Vikramaditya Mane',
            phone_number: '9850022334',
            email: 'procurement@sahyadridairy.com',
            address: 'MIDC Kurkumbh, Sector B',
            city: 'Daund',
            state: 'Maharashtra',
            gstin: '27AAACS1234F1Z5',
            payment_terms: 'Net 15 Days',
            is_active: 1,
            created_at: now,
            updated_at: now,
          },
          {
            company_id: 'CMP-00002',
            company_name: 'Panchamrut Foods & Milk Union',
            contact_person: 'Meera Kulkarni',
            phone_number: '9850044556',
            email: 'supply@panchamrutdairy.org',
            address: 'Baramati Industrial Area',
            city: 'Baramati',
            state: 'Maharashtra',
            gstin: '27AABCP5678G2Z3',
            payment_terms: 'Net 7 Days',
            is_active: 1,
            created_at: now,
            updated_at: now,
          },
        ],
        { onConflict: 'company_id' }
      );
    }
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });

  return seedPromise;
}
