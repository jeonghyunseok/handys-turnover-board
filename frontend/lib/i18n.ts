"use client";

import { useEffect, useState } from "react";
import type { RiskLevel, TurnoverAction, TurnoverStatus } from "./types";

export type Lang = "ko" | "en" | "vi" | "zh";

export const LANGS: { value: Lang; label: string }[] = [
  { value: "ko", label: "한국어" },
  { value: "en", label: "English" },
  { value: "vi", label: "Tiếng Việt" },
  { value: "zh", label: "中文" },
];

export type Words = {
  hello: (name: string, n: number) => string;
  updatedNow: string;
  updatedAgo: (m: number) => string;
  offline: string;
  next: string;
  noWaiting: string;
  remaining: (n: number) => string;
  pickHint: string;
  selectAll: string;
  selected: (n: number) => string;
  room: (no: string) => string;
  until: (time: string) => string;
  doneRooms: (n: number) => string;
  reopenNote: string;
  doneAt: (time: string) => string;
  reopenExpired: string;
  reopen: string;
  deadline: string;
  projected: string;
  slack: string;
  checkoutAt: (time: string) => string;
  checkoutOverdue: string;
  early: (asked: string, offered: string) => string;
  record: (action: string) => string;
  conflict: string;
  bulkDone: (done: number, failed: string[]) => string;
  minutes: (m: number) => string;
  status: Record<TurnoverStatus, string>;
  risk: Record<RiskLevel, string>;
  action: Record<TurnoverAction, string>;
  door: Partial<Record<TurnoverStatus, string>>;
  roomType: Record<string, string>;
};

const ko: Words = {
  hello: (name, n) => `${name}님, 오늘 끝낸 방 ${n}실`,
  updatedNow: "방금 갱신",
  updatedAgo: (m) => `${m}분 전 갱신`,
  offline: "연결 끊김, ",
  next: "다음 작업",
  noWaiting: "대기 객실 없음",
  remaining: (n) => `남은 배정 ${n}실`,
  pickHint: "골라서 한 번에 기록",
  selectAll: "모두 선택",
  selected: (n) => `${n}실 선택`,
  room: (no) => `${no}호`,
  until: (time) => `${time}까지`,
  doneRooms: (n) => `끝낸 방 ${n}실`,
  reopenNote:
    "완료 후 20분 안에는 되돌려 청소를 이어 갈 수 있습니다. 시간이 지난 방은 매니저에게 요청하세요.",
  doneAt: (time) => `완료 ${time}`,
  reopenExpired: "완료 후 20분이 지나 되돌릴 수 없음",
  reopen: "되돌리기",
  deadline: "준비 마감",
  projected: "예상 완료",
  slack: "여유",
  checkoutAt: (time) => `퇴실 예정 ${time}`,
  checkoutOverdue: ", 퇴실 시각 경과, 현장 확인 필요",
  early: (asked, offered) => `이른 입실 요청 ${asked}, 안내 ${offered}`,
  record: (action) => `${action} 기록`,
  conflict: "변경 충돌, 최신 정보로 갱신",
  bulkDone: (done, failed) =>
    `${done}실 기록${failed.length ? `, 실패 ${failed.join(", ")}` : ""}`,
  minutes: (m) => `${m}분`,
  status: {
    WAITING_CHECKOUT: "퇴실 대기",
    DIRTY: "청소 대기",
    CLEANING: "청소 중",
    READY: "입실 가능",
  },
  risk: {
    BREACHED: "마감 지남",
    CRITICAL: "늦음",
    AT_RISK: "빠듯함",
    ON_TRACK: "여유",
    NO_DEADLINE: "다음 예약 없음",
    READY: "완료",
  },
  action: {
    CHECK_OUT: "퇴실",
    START_CLEANING: "청소 시작",
    FINISH_CLEANING: "청소 완료",
    REOPEN: "되돌리기",
  },
  roomType: {
    STUDIO: "스튜디오",
    DOUBLE: "더블",
    FAMILY: "패밀리",
    PENTHOUSE: "펜트하우스",
  },
  door: {
    WAITING_CHECKOUT: "퇴실: 게스트 출입 시 자동 기록",
    DIRTY: "청소 시작: 사번으로 출입 시 자동 기록",
    CLEANING: "청소 완료: 직원 퇴장 시 자동 기록",
  },
};

const en: Words = {
  hello: (name, n) => `${name}, ${n} rooms done today`,
  updatedNow: "Updated just now",
  updatedAgo: (m) => `Updated ${m} min ago`,
  offline: "Offline, ",
  next: "Next room",
  noWaiting: "No rooms waiting",
  remaining: (n) => `Assigned rooms left: ${n}`,
  pickHint: "Select rooms to record at once",
  selectAll: "Select all",
  selected: (n) => `${n} selected`,
  room: (no) => `Room ${no}`,
  until: (time) => `by ${time}`,
  doneRooms: (n) => `Finished rooms: ${n}`,
  reopenNote:
    "Within 20 minutes of finishing you can reopen a room and keep cleaning. After that, ask your manager.",
  doneAt: (time) => `Done ${time}`,
  reopenExpired: "More than 20 minutes since finishing, cannot reopen",
  reopen: "Reopen",
  deadline: "Ready by",
  projected: "Expected done",
  slack: "Spare time",
  checkoutAt: (time) => `Check-out ${time}`,
  checkoutOverdue: ", past check-out time, check the room",
  early: (asked, offered) => `Early check-in asked ${asked}, offered ${offered}`,
  record: (action) => `Record: ${action}`,
  conflict: "Changed by someone else, refreshed",
  bulkDone: (done, failed) =>
    `${done} recorded${failed.length ? `, failed: ${failed.join(", ")}` : ""}`,
  minutes: (m) => `${m} min`,
  status: {
    WAITING_CHECKOUT: "Awaiting check-out",
    DIRTY: "To clean",
    CLEANING: "Cleaning",
    READY: "Ready",
  },
  risk: {
    BREACHED: "Overdue",
    CRITICAL: "Late",
    AT_RISK: "Tight",
    ON_TRACK: "On time",
    NO_DEADLINE: "No next guest",
    READY: "Done",
  },
  action: {
    CHECK_OUT: "Check-out",
    START_CLEANING: "Start cleaning",
    FINISH_CLEANING: "Finish cleaning",
    REOPEN: "Reopen",
  },
  roomType: {
    STUDIO: "Studio",
    DOUBLE: "Double",
    FAMILY: "Family",
    PENTHOUSE: "Penthouse",
  },
  door: {
    WAITING_CHECKOUT: "Check-out: recorded when the guest uses the door",
    DIRTY: "Start: recorded when you open the door with your staff code",
    CLEANING: "Finish: recorded when you leave the room",
  },
};

const vi: Words = {
  hello: (name, n) => `${name}, hôm nay đã xong ${n} phòng`,
  updatedNow: "Vừa cập nhật",
  updatedAgo: (m) => `Cập nhật ${m} phút trước`,
  offline: "Mất kết nối, ",
  next: "Phòng tiếp theo",
  noWaiting: "Không có phòng chờ",
  remaining: (n) => `Còn ${n} phòng được giao`,
  pickHint: "Chọn phòng để ghi cùng lúc",
  selectAll: "Chọn tất cả",
  selected: (n) => `Đã chọn ${n}`,
  room: (no) => `Phòng ${no}`,
  until: (time) => `trước ${time}`,
  doneRooms: (n) => `Phòng đã xong: ${n}`,
  reopenNote:
    "Trong 20 phút sau khi xong, bạn có thể mở lại phòng để dọn tiếp. Sau đó hãy báo quản lý.",
  doneAt: (time) => `Xong ${time}`,
  reopenExpired: "Đã quá 20 phút, không thể mở lại",
  reopen: "Mở lại",
  deadline: "Hạn sẵn sàng",
  projected: "Dự kiến xong",
  slack: "Thời gian dư",
  checkoutAt: (time) => `Trả phòng ${time}`,
  checkoutOverdue: ", đã quá giờ trả phòng, hãy kiểm tra",
  early: (asked, offered) => `Khách xin nhận sớm ${asked}, báo ${offered}`,
  record: (action) => `Ghi: ${action}`,
  conflict: "Người khác vừa thay đổi, đã làm mới",
  bulkDone: (done, failed) =>
    `Đã ghi ${done} phòng${failed.length ? `, lỗi: ${failed.join(", ")}` : ""}`,
  minutes: (m) => `${m} phút`,
  status: {
    WAITING_CHECKOUT: "Chờ trả phòng",
    DIRTY: "Chờ dọn",
    CLEANING: "Đang dọn",
    READY: "Sẵn sàng",
  },
  risk: {
    BREACHED: "Quá hạn",
    CRITICAL: "Trễ",
    AT_RISK: "Sát giờ",
    ON_TRACK: "Kịp giờ",
    NO_DEADLINE: "Không có khách tiếp",
    READY: "Xong",
  },
  action: {
    CHECK_OUT: "Trả phòng",
    START_CLEANING: "Bắt đầu dọn",
    FINISH_CLEANING: "Dọn xong",
    REOPEN: "Mở lại",
  },
  roomType: {
    STUDIO: "Studio",
    DOUBLE: "Phòng đôi",
    FAMILY: "Gia đình",
    PENTHOUSE: "Penthouse",
  },
  door: {
    WAITING_CHECKOUT: "Trả phòng: tự ghi khi khách ra cửa",
    DIRTY: "Bắt đầu: tự ghi khi bạn mở cửa bằng mã nhân viên",
    CLEANING: "Xong: tự ghi khi bạn rời phòng",
  },
};

const zh: Words = {
  hello: (name, n) => `${name}，今天已完成 ${n} 间`,
  updatedNow: "刚刚更新",
  updatedAgo: (m) => `${m} 分钟前更新`,
  offline: "连接中断，",
  next: "下一间",
  noWaiting: "没有等待的房间",
  remaining: (n) => `剩余分配 ${n} 间`,
  pickHint: "选择房间一次记录",
  selectAll: "全选",
  selected: (n) => `已选 ${n} 间`,
  room: (no) => `${no} 号房`,
  until: (time) => `${time} 前`,
  doneRooms: (n) => `已完成 ${n} 间`,
  reopenNote: "完成后 20 分钟内可以撤回继续打扫。超过时间请联系经理。",
  doneAt: (time) => `完成 ${time}`,
  reopenExpired: "完成已超过 20 分钟，无法撤回",
  reopen: "撤回",
  deadline: "准备截止",
  projected: "预计完成",
  slack: "剩余时间",
  checkoutAt: (time) => `预计退房 ${time}`,
  checkoutOverdue: "，已过退房时间，请现场确认",
  early: (asked, offered) => `提前入住请求 ${asked}，告知 ${offered}`,
  record: (action) => `记录：${action}`,
  conflict: "已被他人修改，已刷新",
  bulkDone: (done, failed) =>
    `已记录 ${done} 间${failed.length ? `，失败：${failed.join("，")}` : ""}`,
  minutes: (m) => `${m} 分钟`,
  status: {
    WAITING_CHECKOUT: "等待退房",
    DIRTY: "待打扫",
    CLEANING: "打扫中",
    READY: "可入住",
  },
  risk: {
    BREACHED: "已超时",
    CRITICAL: "会迟",
    AT_RISK: "紧张",
    ON_TRACK: "充裕",
    NO_DEADLINE: "无下一位客人",
    READY: "完成",
  },
  action: {
    CHECK_OUT: "退房",
    START_CLEANING: "开始打扫",
    FINISH_CLEANING: "打扫完成",
    REOPEN: "撤回",
  },
  roomType: {
    STUDIO: "单间",
    DOUBLE: "双人间",
    FAMILY: "家庭房",
    PENTHOUSE: "顶层套房",
  },
  door: {
    WAITING_CHECKOUT: "退房：客人开门时自动记录",
    DIRTY: "开始：用员工编号开门时自动记录",
    CLEANING: "完成：离开房间时自动记录",
  },
};

export const WORDS: Record<Lang, Words> = { ko, en, vi, zh };

const KEY = "housekeeper-lang";

const isLang = (v: unknown): v is Lang =>
  v === "ko" || v === "en" || v === "vi" || v === "zh";

export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLang] = useState<Lang>("ko");
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (isLang(saved)) setLang(saved);
  }, []);
  return [
    lang,
    (l) => {
      setLang(l);
      localStorage.setItem(KEY, l);
    },
  ];
}
