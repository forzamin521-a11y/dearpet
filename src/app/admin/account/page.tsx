import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PasswordChangeForm } from "@/components/password-change-form";

export const metadata: Metadata = { title: "비밀번호 변경" };

export default function AdminAccountPage() {
  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-6">
      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>비밀번호 변경</CardTitle>
          <CardDescription>슈퍼관리자 계정의 비밀번호를 변경합니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordChangeForm />
        </CardContent>
      </Card>
    </div>
  );
}
