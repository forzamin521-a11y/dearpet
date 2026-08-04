"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, PartyPopper, Sparkles } from "lucide-react";
import { applyDefaultSetup, completeOnboarding } from "@/lib/actions/onboarding";
import { saveAlimtalkTemplate } from "@/lib/actions/messaging";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type {
  ConsentForm,
  SaleProduct,
  SaleProductCategory,
  Service,
  Shop,
} from "@/lib/types";
import { ShopInfoForm } from "@/app/(app)/settings/shop/shop-info-form";
import { ServicesManager } from "@/app/(app)/settings/products/services-manager";
import { SaleProductsManager } from "@/app/(app)/settings/sale-products/sale-products-manager";

const STEP_TITLES = ["매장 정보", "서비스 & 상품", "예약금 알림톡", "완료"];

export function OnboardingWizard({
  shop,
  services,
  saleCategories,
  saleProducts,
  staff,
  depositVars,
  consentForms,
}: {
  shop: Shop;
  services: Service[];
  saleCategories: SaleProductCategory[];
  saleProducts: SaleProduct[];
  staff: Array<{ id: string; name: string; emoji: string }>;
  depositVars: {
    bankAccount: string;
    depositAmount: string;
    depositPolicy: string;
  };
  consentForms: ConsentForm[];
}) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [pending, startTransition] = useTransition();
  const [skipping, startSkipTransition] = useTransition();
  const applied = services.length > 0;

  const finish = (toastMessage: string) => {
    startSkipTransition(async () => {
      const result = await completeOnboarding();
      if (result.ok) {
        toast.success(toastMessage);
        router.push("/reservations");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col p-4 py-8 sm:py-12">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">
            {shop.name} 설정 마법사
          </p>
          <p className="text-xs text-muted-foreground">
            {STEP_TITLES[step - 1]} · {step}/4
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={skipping}
          onClick={() =>
            finish("기본값으로 시작했어요. 설정 메뉴에서 언제든 수정할 수 있어요.")
          }
        >
          나중에 할게요
        </Button>
      </div>

      {/* 진행률 */}
      <div className="mb-6 flex gap-1.5">
        {STEP_TITLES.map((title, i) => (
          <div
            key={title}
            className={cn(
              "h-1.5 flex-1 rounded-full transition-colors",
              i < step ? "bg-primary" : "bg-muted"
            )}
          />
        ))}
      </div>

      {step === 1 && (
        <div className="space-y-4">
          <StepIntro
            emoji="🏠"
            title="매장 정보를 확인해 주세요"
            desc="영업시간은 예약 캘린더의 시간 범위로 그대로 사용됩니다. 지금 입력하지 않아도 설정 → 매장 정보에서 언제든 수정할 수 있어요."
          />
          <ShopInfoForm shop={shop} />
          <WizardNav onNext={() => setStep(2)} />
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <StepIntro
            emoji="✂️"
            title="미용 서비스 & 판매 상품"
            desc="목욕·전체미용 같은 예약용 서비스와, 매출 등록에 쓰는 상품·가격을 기본값으로 한 번에 준비해 드려요. 세팅 후에는 바로 아래에서 이름·가격을 수정하거나 추가/삭제할 수 있어요."
          />
          {!applied ? (
            <Card>
              <CardContent className="space-y-3 pt-6">
                <p className="text-sm text-muted-foreground">
                  아직 서비스·상품이 설정되지 않았어요.
                </p>
                <Button
                  className="w-full"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await applyDefaultSetup();
                      if (result.ok) {
                        toast.success("기본값으로 세팅했어요.");
                        router.refresh();
                      } else {
                        toast.error(result.error);
                      }
                    })
                  }
                >
                  <Sparkles /> {pending ? "세팅 중..." : "기본값으로 세팅하기"}
                </Button>
                <p className="text-xs text-muted-foreground">
                  미용 서비스 7종(목욕, 전체미용, 스포팅 등)과 판매 상품 약
                  90개(체중별 가격 포함)가 만들어집니다.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-sm font-medium text-green-700">
                <Check className="size-4" /> 기본값이 준비됐어요. 아래에서 바로
                수정할 수 있어요.
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">
                  미용 서비스 (예약 시간 계산용)
                </p>
                <ServicesManager services={services} />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">
                  판매 상품 (매출 등록용)
                </p>
                <SaleProductsManager
                  categories={saleCategories}
                  products={saleProducts}
                  staff={staff}
                />
              </div>
            </div>
          )}
          <WizardNav onBack={() => setStep(1)} onNext={() => setStep(3)} />
        </div>
      )}

      {step === 3 && (
        <DepositStep
          initial={depositVars}
          onBack={() => setStep(2)}
          onNext={() => setStep(4)}
        />
      )}

      {step === 4 && (
        <div className="space-y-4">
          <StepIntro
            emoji="📋"
            title="동의서 확인"
            desc="예약 시 고객에게 서명을 요청할 수 있는 동의서예요. 문구 수정은 설정 → 동의서 설정에서 할 수 있어요."
          />
          {consentForms.length === 0 ? (
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-muted-foreground">
                  아직 준비된 동의서가 없어요. &lsquo;설정 완료&rsquo;를 누르면
                  기본 동의서 2종이 자동으로 함께 준비됩니다.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {consentForms.map((form) => (
                <Card key={form.id}>
                  <CardContent className="space-y-2 pt-6">
                    <p className="text-sm font-semibold">{form.title}</p>
                    <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                      {form.content}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-2 pt-2">
            <Button variant="outline" onClick={() => setStep(3)}>
              <ChevronLeft /> 이전
            </Button>
            <Button
              className="flex-1"
              size="lg"
              disabled={skipping}
              onClick={() => finish("설정이 완료됐어요. 바로 시작해 보세요!")}
            >
              <PartyPopper /> 설정 완료
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StepIntro({
  emoji,
  title,
  desc,
}: {
  emoji: string;
  title: string;
  desc: string;
}) {
  return (
    <div className="space-y-1">
      <p className="text-2xl">{emoji}</p>
      <h1 className="text-lg font-bold">{title}</h1>
      <p className="text-sm text-muted-foreground">{desc}</p>
    </div>
  );
}

function WizardNav({
  onBack,
  onNext,
}: {
  onBack?: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 pt-2">
      {onBack ? (
        <Button variant="outline" onClick={onBack}>
          <ChevronLeft /> 이전
        </Button>
      ) : (
        <span />
      )}
      <Button className="flex-1" size="lg" onClick={onNext}>
        다음 <ChevronRight />
      </Button>
    </div>
  );
}

function DepositStep({
  initial,
  onBack,
  onNext,
}: {
  initial: { bankAccount: string; depositAmount: string; depositPolicy: string };
  onBack: () => void;
  onNext: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [bankAccount, setBankAccount] = useState(initial.bankAccount);
  const [depositAmount, setDepositAmount] = useState(initial.depositAmount);
  const [depositPolicy, setDepositPolicy] = useState(initial.depositPolicy);

  const save = (andAdvance: boolean) => {
    startTransition(async () => {
      const result = await saveAlimtalkTemplate(
        "deposit",
        { bankAccount, depositAmount, depositPolicy },
        false
      );
      if (result.ok) {
        if (andAdvance) onNext();
        else toast.success("저장했어요.");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="space-y-4">
      <StepIntro
        emoji="💳"
        title="예약금 안내 정보"
        desc="당일취소가 잦은 고객 등에게 예약금 안내 알림톡을 보낼 때 쓰는 계좌 정보예요. 예약 등록 화면에서 매장이 직접 선택할 때만 발송되며, 지금 비워둬도 나중에 설정 → 알림톡 설정에서 입력할 수 있어요."
      />
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="space-y-1.5">
            <Label htmlFor="bankAccount">계좌번호</Label>
            <Input
              id="bankAccount"
              value={bankAccount}
              onChange={(e) => setBankAccount(e.target.value)}
              placeholder="예: 농협 000-0000-0000-00 홍길동"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="depositAmount">예약금</Label>
            <Input
              id="depositAmount"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              placeholder="예: 20,000원"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="depositPolicy">예약금 정책 안내</Label>
            <Textarea
              id="depositPolicy"
              rows={5}
              value={depositPolicy}
              onChange={(e) => setDepositPolicy(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>
      <div className="flex items-center justify-between gap-2 pt-2">
        <Button variant="outline" onClick={onBack}>
          <ChevronLeft /> 이전
        </Button>
        <Button className="flex-1" size="lg" disabled={pending} onClick={() => save(true)}>
          {pending ? "저장 중..." : "저장하고 다음"} <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
