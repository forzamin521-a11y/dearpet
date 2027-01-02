"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { updateMemo, type MemoTarget } from "@/lib/actions/reservations";
import { cn } from "@/lib/utils";

/** 메모를 누르면 그 자리에서 바로 고쳐 저장한다 */
export function MemoEditor({
  target,
  id,
  label,
  memo: serverMemo,
  canEdit = true,
  disabled,
  editing,
  onEditingChange,
  className,
}: {
  target: MemoTarget;
  id: string;
  /** 예: "예약 메모" */
  label: string;
  memo: string;
  canEdit?: boolean;
  /** 다른 메모를 수정하는 중 */
  disabled: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  className?: string;
}) {
  // 저장 직후 화면 데이터가 새로 올 때까지 이전 메모가 잠깐 보이지 않게 저장한 값을 먼저 보여준다
  const [saved, setSaved] = useState<{ from: string; to: string } | null>(null);
  if (saved && saved.from !== serverMemo) setSaved(null);
  const memo = saved?.from === serverMemo ? saved.to : serverMemo;
  const [draft, setDraft] = useState(memo);
  const [pending, startTransition] = useTransition();

  const save = () => {
    if (draft.trim() === memo.trim()) {
      onEditingChange(false);
      return;
    }
    startTransition(async () => {
      try {
        const result = await updateMemo(target, id, draft);
        if (result.ok) {
          setSaved({ from: serverMemo, to: draft.trim() });
          toast.success(`${label}가 저장되었습니다.`);
          onEditingChange(false);
        } else {
          toast.error(result.error);
        }
      } catch {
        toast.error("메모 저장에 실패했습니다. 인터넷 연결을 확인해 주세요.");
      }
    });
  };

  if (editing) {
    return (
      <div className={cn("space-y-2", className)}>
        <Textarea
          autoFocus
          rows={3}
          aria-label={label}
          value={draft}
          disabled={pending}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`${label}를 입력하세요`}
        />
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => onEditingChange(false)}
          >
            취소
          </Button>
          <Button size="sm" disabled={pending} onClick={save}>
            {pending ? "저장 중..." : "저장"}
          </Button>
        </div>
      </div>
    );
  }

  if (!canEdit) {
    return memo ? (
      <p className={cn("text-sm whitespace-pre-wrap text-muted-foreground", className)}>
        📝 {memo}
      </p>
    ) : null;
  }

  return (
    <button
      type="button"
      aria-label={`${label} 수정`}
      disabled={disabled}
      onClick={() => {
        setDraft(memo);
        onEditingChange(true);
      }}
      className={cn(
        "flex w-full items-start gap-2 rounded-md border border-dashed px-2.5 py-2 text-left text-sm hover:bg-accent disabled:opacity-60",
        className
      )}
    >
      <span
        className={cn(
          "min-w-0 flex-1 break-words whitespace-pre-wrap",
          !memo && "text-muted-foreground"
        )}
      >
        📝 {memo || `${label} 추가`}
      </span>
      <Pencil className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}
