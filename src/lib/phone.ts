/**
 * 국내 전화번호를 하이픈(-) 포함 표준 형식으로 통일한다.
 * 숫자만 입력해도, 이미 하이픈/공백이 섞여 있어도 항상 같은 형식으로 저장되게 하기 위함.
 * 패턴이 애매한 입력(해외번호, 잘못된 자리수 등)은 숫자만 남긴 값을 그대로 반환한다.
 */
export function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw.trim();

  // 010/011/016/017/018/019 휴대폰 (10~11자리)
  if (/^01[016789]/.test(digits)) {
    if (digits.length === 11) {
      return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
      return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    return digits;
  }

  // 서울 지역번호 02 (9~10자리)
  if (digits.startsWith("02")) {
    if (digits.length === 10) {
      return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    if (digits.length === 9) {
      return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
    }
    return digits;
  }

  // 그 외 지역번호(031, 042 등) / 070 인터넷전화 (10~11자리, 0으로 시작하는 3자리 국번)
  if (/^0\d{2}/.test(digits)) {
    if (digits.length === 11) {
      return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
      return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    return digits;
  }

  // 1588/1600 등 8자리 대표번호
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }

  return digits;
}
