const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

export const digitsOnly = (value: string, max: number) =>
  value.replace(/\D/g, "").slice(0, max);

export const roomQuery = (value: string) => digitsOnly(value, 4);

export const phoneDigits = (value: string) => digitsOnly(value, 11);

export function formatPhone(digits: string) {
  const d = phoneDigits(digits);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  const middle = d.length === 11 ? 4 : 3;
  return `${d.slice(0, 3)}-${d.slice(3, 3 + middle)}-${d.slice(3 + middle)}`;
}

export const isPhone = (digits: string) => /^01[016789]\d{7,8}$/.test(digits);

export const personName = (value: string) =>
  value
    .replace(/[^가-힣ㄱ-ㅎㅏ-ㅣA-Za-z ]/g, "")
    .replace(/ {2,}/g, " ")
    .slice(0, 20);

export const isPersonName = (value: string) =>
  /^[가-힣A-Za-z][가-힣A-Za-z ]{0,19}$/.test(value.trim());

export const staffCode = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 20);

export const isStaffCode = (value: string) =>
  value === "" || /^[A-Z0-9][A-Z0-9-]{1,19}$/.test(value);

export const companyName = (value: string) =>
  value
    .replace(/[^가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ()&.-]/g, "")
    .replace(/ {2,}/g, " ")
    .slice(0, 40);

export const isCompanyName = (value: string) =>
  value.trim() === "" ||
  /^[가-힣A-Za-z0-9][가-힣A-Za-z0-9 ()&.-]{0,39}$/.test(value.trim());

export const reasonText = (value: string) =>
  value.replace(CONTROL, "").slice(0, 100);
