export type UserRole = "super_admin" | "owner" | "staff";
export type ShopStatus = "pending" | "approved" | "suspended";
export type ReservationStatus =
  | "reserved"
  | "arrived"
  | "finishing"
  | "completed"
  | "canceled"
  | "no_show"
  | "deleted";
export type PetSpecies = "dog" | "cat";
export type AlimtalkKind =
  | "basic"
  | "senior"
  | "consent"
  | "confirm"
  | "deposit"
  | "pre_visit"
  | "change"
  | "cancel"
  | "finishing"
  | "no_show";

export interface StaffPermissions {
  create: boolean;
  update: boolean;
  cancel: boolean;
  delete: boolean;
  stats: boolean;
}

export interface BoxSettings {
  align: "left" | "center" | "right";
  fields: {
    customerName: boolean;
    time: boolean;
    petName: boolean;
    breed: boolean;
    product: boolean;
    memo: boolean;
  };
}

export interface Shop {
  id: string;
  name: string;
  address: string;
  phone: string;
  business_hours: string;
  open_time: string;
  close_time: string;
  closed_days: string;
  intro: string;
  logo_url: string | null;
  status: ShopStatus;
  box_settings: BoxSettings;
  /** 승인 후 첫 로그인 시 설정 마법사를 봤는지 (기존 매장은 마이그레이션에서 true로 소급 처리) */
  onboarded: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  shop_id: string | null;
  role: UserRole;
  name: string;
  phone: string;
  emoji: string;
  color: string;
  memo: string;
  permissions: StaffPermissions;
  is_active: boolean;
  created_at: string;
}

export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phones: string[];
  alimtalk_opt_in: boolean;
  memo: string;
  created_at: string;
}

export interface Pet {
  id: string;
  shop_id: string;
  customer_id: string;
  name: string;
  species: PetSpecies;
  breed: string;
  weight_kg: number | null;
  age_years: number | null;
  /** 마킹(영역표시) 여부 — true: O, false: X, null: 모름 */
  marking: boolean | null;
  memo: string;
  created_at: string;
}

/** 고객 상세·수정과 빠른조회에 필요한 최소 고객 정보 */
export type CustomerProfile = Pick<
  Customer,
  "id" | "name" | "phones" | "memo" | "alimtalk_opt_in"
> & {
  pets: Array<
    Pick<
      Pet,
      | "id"
      | "name"
      | "species"
      | "breed"
      | "weight_kg"
      | "age_years"
      | "marking"
      | "memo"
    >
  >;
};

/** 미용 서비스 (예: 목욕 30분, 전체미용 2시간) — 가격은 완료 시 매출 등록에서 입력 */
export interface Service {
  id: string;
  shop_id: string;
  name: string;
  emoji: string;
  duration_minutes: number;
  sort_order: number;
  created_at: string;
}

/** 판매 상품 카테고리 (매출 등록용, 예: 목욕/전체미용/추가비용) */
export interface SaleProductCategory {
  id: string;
  shop_id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

/**
 * 판매 상품 (매출 등록 화면에서 선택, 예: "목욕> 🟧소형견 4kg" 20,000원).
 * staff_id가 null이면 기본 세트(모든 담당자 공통),
 * 담당자의 상품이 1개라도 있으면 그 담당자에게는 개별 세트가 적용된다.
 */
export interface SaleProduct {
  id: string;
  shop_id: string;
  category_id: string;
  staff_id: string | null;
  name: string;
  price: number;
  sort_order: number;
  created_at: string;
}

export interface GroomingProduct {
  id: string;
  shop_id: string;
  name: string;
  description: string;
  emoji: string;
  sort_order: number;
  created_at: string;
}

export interface ProductOption {
  id: string;
  product_id: string;
  shop_id: string;
  name: string;
  duration_minutes: number;
  price: number | null;
  min_weight_kg: number | null;
  max_weight_kg: number | null;
  sort_order: number;
  created_at: string;
}

export interface AddonItem {
  name: string;
  price: number;
}

export interface Reservation {
  id: string;
  shop_id: string;
  customer_id: string;
  staff_id: string | null;
  date: string;
  start_time: string;
  end_time: string;
  status: ReservationStatus;
  memo: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** teepee 등 외부 시스템에서 이관한 예약이면 true — 끝난 예약은 캘린더에서 숨기고, 예정 예약은 보이되 자동 사전 안내 알림톡은 보내지 않는다 */
  imported: boolean;
}

export interface ReservationPet {
  id: string;
  reservation_id: string;
  pet_id: string;
  product_option_id: string | null;
  price: number | null;
  addons: AddonItem[];
  created_at: string;
}

export interface SaleItem {
  petName: string;
  description: string;
  amount: number;
}

export interface Sale {
  id: string;
  shop_id: string;
  reservation_id: string | null;
  customer_id: string | null;
  staff_id: string | null;
  sale_date: string;
  items: SaleItem[];
  total_amount: number;
  cash_amount: number;
  card_amount: number;
  transfer_amount: number;
  memo: string;
  created_at: string;
}

export interface AlimtalkTemplate {
  id: string;
  shop_id: string;
  kind: AlimtalkKind;
  /** 매장이 수정할 수 있는 템플릿 변수값 (본문은 코드에 고정 정의) */
  variables: Record<string, string>;
  enabled: boolean;
  created_at: string;
}

export interface AlimtalkLog {
  id: string;
  shop_id: string;
  reservation_id: string | null;
  customer_id: string | null;
  phone: string;
  kind: AlimtalkKind;
  content: string;
  status: "simulated" | "sent" | "failed";
  created_at: string;
}

export interface ConsentForm {
  id: string;
  shop_id: string;
  title: string;
  content: string;
  sort_order: number;
  created_at: string;
}

export interface ConsentSubmission {
  id: string;
  shop_id: string;
  consent_form_id: string;
  reservation_id: string | null;
  customer_id: string;
  pet_id: string | null;
  token: string;
  status: "pending" | "signed";
  signer_name: string | null;
  signature_url: string | null;
  signed_at: string | null;
  created_at: string;
}

export interface DailyMemo {
  id: string;
  shop_id: string;
  date: string;
  memo: string;
}
