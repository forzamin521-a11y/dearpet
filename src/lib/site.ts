/**
 * 앱의 공개 URL. 환경변수 값에 개행 등 공백 문자가 섞여 들어와도
 * (예: 대시보드에서 값 붙여넣을 때 트레일링 개행) 안전하도록 정리한다.
 * 특히 알림톡 본문처럼 URL 파서를 거치지 않고 그대로 텍스트에 삽입되는
 * 곳에서는 이런 오염이 그대로 노출되어 링크가 깨지므로 반드시 여기를 거친다.
 */
export function getAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return raw.trim().replace(/\/+$/, "");
}
