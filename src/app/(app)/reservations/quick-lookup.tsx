"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { updateCustomer } from "@/lib/actions/customers";
import type { CustomerProfile } from "@/lib/types";
import { CustomerDetailDialog } from "../customers/customer-detail-dialog";
import type { CustomerFormValues } from "../customers/customer-form";

const MIN_DIGITS = 2;
const MAX_RESULTS = 30;
const MAX_AGE_MS = 30_000;

/** 낮을수록 먼저 보여준다. 일치하지 않으면 -1 */
function matchRank(phone: string, digits: string): number {
  if (phone.endsWith(digits)) return 0;
  // 뒷자리 4자리를 앞에서부터 입력하는 중 (예: 1234를 "12"까지 입력)
  if (phone.slice(-4).startsWith(digits)) return 1;
  // 전체 번호를 앞에서부터 입력하는 경우
  if (digits.length > 4 && phone.includes(digits)) return 2;
  return -1;
}

/**
 * 전화번호 뒷자리 빠른조회. 예약 화면이 열리면 고객 목록을 뒤에서 미리 받아 두고,
 * 입력할 때마다 서버를 거치지 않고 기기 안에서 바로 찾는다.
 */
export function QuickLookup() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerProfile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<CustomerProfile | null>(null);
  const [saving, startSaving] = useTransition();
  const loadedAt = useRef(0);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      const res = await fetch("/api/customers/lookup", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as CustomerProfile[];
      if (request !== latestRequest.current) return;
      loadedAt.current = Date.now();
      setCustomers(data);
      setFailed(false);
    } catch {
      if (request === latestRequest.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    // 화면을 먼저 그린 뒤 뒤에서 받는다
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const index = useMemo(
    () =>
      (customers ?? []).map((customer) => ({
        customer,
        phones: customer.phones.map((p) => p.replace(/\D/g, "")),
      })),
    [customers]
  );

  const digits = query.replace(/\D/g, "");
  const matches = useMemo(() => {
    if (digits.length < MIN_DIGITS) return [];
    return index
      .map(({ customer, phones }) => {
        const ranks = phones
          .map((p) => matchRank(p, digits))
          .filter((r) => r >= 0);
        return { customer, rank: ranks.length ? Math.min(...ranks) : -1 };
      })
      .filter((m) => m.rank >= 0)
      .sort((a, b) => a.rank - b.rank)
      .map((m) => m.customer);
  }, [index, digits]);

  const handleOpen = () => {
    setQuery("");
    setOpen(true);
    // 갖고 있는 목록으로 바로 조회하면서, 오래됐으면 뒤에서 새로 받는다
    if (Date.now() - loadedAt.current > MAX_AGE_MS) void load();
  };

  const select = (customer: CustomerProfile) => {
    setOpen(false);
    setSelected(customer);
  };

  const handleUpdate = (values: CustomerFormValues) => {
    if (!selected) return;
    startSaving(async () => {
      const result = await updateCustomer(
        selected.id,
        values.customer,
        values.pets
      );
      if (result.ok) {
        toast.success("수정되었습니다.");
        setSelected(null);
        void load();
      } else {
        toast.error(result.error);
      }
    });
  };

  let message: string | null = null;
  if (digits.length < MIN_DIGITS) message = "숫자를 2자리 이상 입력하세요.";
  else if (!customers && !failed) message = "고객 목록을 불러오는 중...";
  else if (customers && matches.length === 0)
    message = "일치하는 고객이 없습니다.";

  return (
    <>
      <div className="shrink-0 border-t bg-background p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Button className="h-11 w-full text-base" onClick={handleOpen}>
          <Search /> 빠른조회 (전화번호 뒷자리)
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        {/* 휴대폰 키패드에 가리지 않도록 화면 위쪽에 띄운다 */}
        <DialogContent className="top-4 flex max-h-[calc(100dvh-2rem)] translate-y-0 flex-col sm:top-24 sm:max-w-md">
          <DialogTitle>고객 빠른조회</DialogTitle>
          <DialogDescription className="sr-only">
            전화번호 뒷자리로 고객을 찾습니다.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (matches[0]) select(matches[0]);
            }}
          >
            <Input
              autoFocus
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              aria-label="전화번호 뒷자리"
              placeholder="전화번호 뒷자리 (예: 1234)"
              className="h-12 text-lg md:text-lg"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </form>

          {failed && !customers && (
            <div className="flex items-center justify-between gap-2 text-destructive">
              <span>고객 목록을 불러오지 못했습니다.</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFailed(false);
                  void load();
                }}
              >
                다시 시도
              </Button>
            </div>
          )}
          {message && !(failed && !customers) && (
            <p className="py-4 text-center text-muted-foreground">{message}</p>
          )}

          {matches.length > 0 && (
            <ul className="min-h-0 flex-1 divide-y overflow-y-auto rounded-lg border">
              {matches.slice(0, MAX_RESULTS).map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left hover:bg-accent"
                    onClick={() => select(customer)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {customer.pets
                          .map((p) => (p.breed ? `${p.name} (${p.breed})` : p.name))
                          .join(", ") || "-"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {customer.name || "(호칭 없음)"}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {customer.phones.join(", ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {matches.length > MAX_RESULTS && (
            <p className="text-center text-xs text-muted-foreground">
              {matches.length}명 중 {MAX_RESULTS}명만 표시합니다. 숫자를 더 입력하세요.
            </p>
          )}
        </DialogContent>
      </Dialog>

      {selected && (
        <CustomerDetailDialog
          customer={selected}
          pending={saving}
          onUpdate={handleUpdate}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
