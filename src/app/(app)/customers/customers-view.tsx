"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Loader2, Search, UserPlus } from "lucide-react";
import {
  createCustomer,
  deleteCustomer,
  updateCustomer,
} from "@/lib/actions/customers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BulkUpload } from "./bulk-upload";
import { CustomerDetailDialog } from "./customer-detail-dialog";
import { CustomerForm, type CustomerFormValues } from "./customer-form";
import type { CustomerFilter, CustomerWithPets } from "./page";

const MONTH_OPTIONS = [1, 3, 6, 12];

export function CustomersView({
  customers,
  total,
  page,
  pageSize,
  initialQuery,
  initialFilter,
  initialMonths,
}: {
  customers: CustomerWithPets[];
  total: number;
  page: number;
  pageSize: number;
  initialQuery: string;
  initialFilter: CustomerFilter;
  initialMonths: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [navPending, startNavTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<CustomerWithPets | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerWithPets | null>(
    null
  );
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navigate = (
    overrides: Partial<{
      q: string;
      filter: CustomerFilter;
      months: number;
      page: number;
    }>
  ) => {
    const next = {
      q: query,
      filter: initialFilter,
      months: initialMonths,
      page,
      ...overrides,
    };
    const params = new URLSearchParams();
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.filter !== "all") params.set("filter", next.filter);
    if (next.filter === "inactive") params.set("months", String(next.months));
    if (next.page > 1) params.set("page", String(next.page));
    startNavTransition(() => {
      router.push(`/customers${params.size ? `?${params}` : ""}`);
    });
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      navigate({ q: value, page: 1 });
    }, 350);
  };

  const handleFilterChange = (filter: CustomerFilter) => {
    navigate({ filter, page: 1 });
  };

  const handleMonthsChange = (months: number) => {
    navigate({ months, page: 1 });
  };

  const isSearching = navPending;

  const handleCreate = (values: CustomerFormValues) => {
    startTransition(async () => {
      const result = await createCustomer(values.customer, values.pets);
      if (result.ok) {
        toast.success("고객이 등록되었습니다.");
        setCreateOpen(false);
      } else {
        toast.error(result.error);
      }
    });
  };

  const handleUpdate = (values: CustomerFormValues) => {
    if (!editTarget) return;
    startTransition(async () => {
      const result = await updateCustomer(
        editTarget.id,
        values.customer,
        values.pets
      );
      if (result.ok) {
        toast.success("수정되었습니다.");
        setEditTarget(null);
      } else {
        toast.error(result.error);
      }
    });
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6">
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2 xl:flex-1">
          <div className="relative w-full sm:w-auto sm:max-w-sm sm:flex-1">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8 pr-8"
              placeholder="보호자 호칭 / 반려동물명 / 휴대폰 뒷자리 검색"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
            />
            {isSearching && (
              <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>
          <Select value={initialFilter} onValueChange={handleFilterChange}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체 고객</SelectItem>
              <SelectItem value="frequent">단골 고객 (완료 3회+)</SelectItem>
              <SelectItem value="inactive">미방문 고객</SelectItem>
            </SelectContent>
          </Select>
          {initialFilter === "inactive" && (
            <Select
              value={String(initialMonths)}
              onValueChange={(v) => handleMonthsChange(Number(v))}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_OPTIONS.map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {m}개월 이상
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 max-sm:[&>button]:px-1 sm:flex sm:items-center">
          <BulkUpload />
          <Button onClick={() => setCreateOpen(true)}>
            <UserPlus /> 고객 등록
          </Button>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        총 {total.toLocaleString()}명 · {page}/{totalPages}페이지
      </p>

      <div
        className={
          "overflow-x-auto rounded-xl border bg-card transition-opacity" +
          (isSearching ? " opacity-60" : "")
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>반려동물명</TableHead>
              <TableHead>보호자 호칭</TableHead>
              <TableHead>연락처</TableHead>
              <TableHead className="text-center">완료</TableHead>
              <TableHead className="text-center">취소</TableHead>
              <TableHead className="text-center">노쇼</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-10 text-center text-muted-foreground"
                >
                  {initialQuery || initialFilter !== "all"
                    ? "검색 결과가 없습니다."
                    : "등록된 고객이 없습니다."}
                </TableCell>
              </TableRow>
            )}
            {customers.map((customer) => {
              const firstPet = customer.pets[0];
              return (
                <TableRow
                  key={customer.id}
                  className="cursor-pointer"
                  onClick={() => setEditTarget(customer)}
                >
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <span>🐾</span>
                      <span className="font-medium">
                        {firstPet
                          ? `${firstPet.name}${firstPet.breed ? ` (${firstPet.breed})` : ""}`
                          : "-"}
                      </span>
                      {customer.pets.length > 1 && (
                        <Badge variant="secondary">
                          +{customer.pets.length - 1}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{customer.name || "(호칭 없음)"}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {customer.phones[0] ?? "-"}
                  </TableCell>
                  <TableCell className="text-center">
                    {customer.completed_count}회
                  </TableCell>
                  <TableCell className="text-center">
                    {customer.canceled_count}회
                  </TableCell>
                  <TableCell className="text-center">
                    {customer.no_show_count}회
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            disabled={page <= 1 || navPending}
            onClick={() => navigate({ page: page - 1 })}
          >
            <ChevronLeft />
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            disabled={page >= totalPages || navPending}
            onClick={() => navigate({ page: page + 1 })}
          >
            <ChevronRight />
          </Button>
        </div>
      )}

      {/* 신규 고객 등록 */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>신규 고객 등록</SheetTitle>
          </SheetHeader>
          <div className="px-4 pb-8">
            {createOpen && (
              <CustomerForm
                onSubmit={handleCreate}
                pending={pending}
                submitLabel="고객 등록"
              />
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* 고객 상세 (요약 / 고객 정보 / 알림톡) */}
      {editTarget && (
        <CustomerDetailDialog
          customer={editTarget}
          counts={{
            completed: editTarget.completed_count,
            canceled: editTarget.canceled_count,
            no_show: editTarget.no_show_count,
          }}
          pending={pending}
          onUpdate={handleUpdate}
          onDelete={() => setDeleteTarget(editTarget)}
          onClose={() => setEditTarget(null)}
        />
      )}

      {/* 삭제 확인 */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>고객을 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.name} 고객과 반려동물, 예약 이력이 모두 삭제됩니다.
              되돌릴 수 없습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleteTarget) return;
                startTransition(async () => {
                  const result = await deleteCustomer(deleteTarget.id);
                  if (result.ok) {
                    toast.success("삭제되었습니다.");
                    setDeleteTarget(null);
                    setEditTarget(null);
                  } else {
                    toast.error(result.error);
                  }
                });
              }}
            >
              삭제
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
