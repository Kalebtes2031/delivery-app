// types/index.ts — Delivery App Types

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone_number?: string;
  profile_image?: string;
  average_rating?: string;
  total_reviews?: number;
  memberships: UserMembership[];
}

export interface DeliveryReview {
  id: number;
  rating: number;
  comment: string;
  created_at: string;
  customer_name: string | null;
  customer_image: string | null;
  order_number: number | null;
}

export interface DeliveryReviewsResponse {
  average_rating: string;
  total_reviews: number;
  distribution: Record<string, number>;
  reviews: DeliveryReview[];
}

export interface UserMembership {
  company_id: number;
  company_name: string;
  company_slug: string;
  role: string;
  is_active: boolean;
}

export interface VendorOrderDetail {
  master_order_id: number;
  id?: number;
  amount?: string;
  subtotal?: string;
  tax_amount?: string;
  delivery_fee?: string;
  status?: string;
  delivery_status?: string;
  delivery_notes?: string;
  payment_method?: string;
  payment_status?: string;
  fulfillment_type?: string;
  table_number?: string | null;
  created_at?: string;
  company?: {
    id: number;
    name: string;
    name_am?: string;
    slug: string;
    logo?: string | null;
    business_type?: string;
    address?: string;
  };
  tax_invoice?: {
    currency?: string;
    invoice_number?: string;
  };
  items?: Array<{
    id: number;
    title: string;
    qty: number;
    unit_price: string;
  }>;
}

export interface DeliveryAssignment {
  id: number;
  tracking_id: string;
  vendor_order: number;
  vendor_order_detail: VendorOrderDetail;
  delivery_person: number;
  status: DeliveryStatus;
  driver_earning?: string;
  order_number?: string;
  payment_method?: string;
  payment_method_display?: string;
  payment_status?: string;
  company_logo?: string | null;
  company_slug?: string;
  last_lat: string | null;
  last_lon: string | null;
  assigned_at: string;
  completed_at: string | null;
  // Nested routing data from serializer
  customer_lat: string | null;
  customer_lon: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  customer_image: string | null;
  customer_address?: string | null;
  customer_house_number?: string | null;
  customer_sub_city?: string | null;
  customer_city?: string | null;
  customer_woreda?: string | null;
  customer_neighborhood?: string | null;
  company_name: string | null;
  company_name_am: string | null;
  company_address: string | null;
  company_lat?: string | null;
  company_lon?: string | null;
  attempts?: DeliveryDispatchAttempt[];
}

export interface DeliveryDispatchAttempt {
  id: number;
  driver: number;
  driver_name?: string;
  driver_phone?: string | null;
  status: 'assigned' | 'accepted' | 'declined' | 'expired' | 'reassigned' | string;
  decline_reason?: string;
  assigned_at: string;
  expires_at?: string | null;
  responded_at?: string | null;
}

export type DeliveryStatus =
  | 'pending'
  | 'accepted'
  | 'assigned'
  | 'declined'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'failed';

export interface DriverEarningItem {
  id: number;
  tracking_id: string;
  master_order_id: number;
  vendor_order_id: number;
  order_number: string;
  driver_earning: string;
  delivery_fee: string;
  order_total: string;
  payment_method: 'bank_transfer' | 'cod' | 'chapa' | 'telebirr' | string;
  payment_method_display: string;
  payment_status: string;
  company_name: string;
  company_name_am?: string | null;
  company_slug: string;
  company_logo?: string | null;
  company_address?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  shipping_address?: string | null;
  status: DeliveryStatus;
  assigned_at: string;
  completed_at: string | null;
  is_paid?: boolean;
  payout_id?: number | null;
  payout_status?: string;
  payout_number?: string | null;
  cod_collected?: string;
  cod_payment_confirmed?: boolean;
}

export interface DriverEarningsSummary {
  today_earnings: string;
  today_completed_trips?: number;
  today_average_per_order?: string;
  week_earnings: string;
  week_completed_trips?: number;
  week_average_per_order?: string;
  month_earnings: string;
  month_completed_trips?: number;
  month_average_per_order?: string;
  total_lifetime_earnings: string;
  total_completed_trips: number;
  average_per_order: string;
  payment_breakdown: {
    bank_transfer: string;
    cod: string;
    chapa: string;
    telebirr: string;
  };
  unpaid_balance?: string;
  pending_confirmation_amount?: string;
  pending_confirmation_count?: number;
  disputed_amount?: string;
  disputed_count?: number;
  total_paid_out?: string;
}

export type DriverPayoutStatus = 'draft' | 'disbursed' | 'confirmed' | 'disputed' | 'cancelled';
export type DriverPayoutType = 'instant' | 'weekly' | 'monthly' | 'manual';

export interface DriverPayoutItem {
  id: number;
  assignment_id: number;
  vendor_order_id: number;
  master_order_id: number;
  order_number: string;
  delivery_fee: string;
  cod_collected: string;
  payment_method: string;
  customer_name: string;
  customer_phone?: string | null;
  shipping_address?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface DriverPayout {
  id: number;
  payout_number: string;
  driver: number;
  driver_name: string;
  driver_username: string;
  driver_phone?: string | null;
  company: number;
  company_name: string;
  company_name_am?: string;
  company_slug: string;
  created_by?: number | null;
  created_by_name?: string;
  payout_type: DriverPayoutType;
  status: DriverPayoutStatus;
  payment_method: string;
  transaction_reference?: string;
  gross_delivery_fees: string;
  cod_cash_deducted: string;
  net_payout_amount: string;
  notes?: string;
  dispute_reason?: string;
  disbursed_at?: string | null;
  confirmed_at?: string | null;
  disputed_at?: string | null;
  items_count: number;
  items?: DriverPayoutItem[];
  created_at: string;
  updated_at: string;
}

export interface LoginResponse {
  access: string;
  refresh: string;
}

