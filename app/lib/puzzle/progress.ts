/**
 * progress.ts — เก็บดาวที่ดีที่สุดของแต่ละด่านใน localStorage (ช่วง beta)
 * ภายหลังย้ายไป backend ได้โดยเปลี่ยนแค่ไฟล์นี้
 *
 * useProgress() ใช้ useSyncExternalStore: ฝั่ง server/ตอน hydrate เห็น {} ก่อน
 * แล้วค่อยอัปเดตเป็นค่าจริง จึงไม่เกิด hydration mismatch
 */
import { useSyncExternalStore } from "react";

const KEY = "makhos.puzzle.progress.v1";
const EVENT = "makhos-puzzle-progress";

export type Progress = Record<number, 1 | 2 | 3>;

function parse(raw: string | null): Progress {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return {};
    const out: Progress = {};
    for (const [k, v] of Object.entries(data)) {
      if (v === 1 || v === 2 || v === 3) out[Number(k)] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
}

// snapshot เป็นสตริงดิบ (เทียบด้วยค่า ไม่ใช่อ้างอิง) เพื่อไม่ให้ React วนอัปเดตไม่รู้จบ
const getRaw = () => window.localStorage.getItem(KEY) ?? "";
const getServerRaw = () => "";

export function useProgress(): Progress {
  const raw = useSyncExternalStore(subscribe, getRaw, getServerRaw);
  return parse(raw || null);
}

/** บันทึกดาว (เก็บเฉพาะค่าที่ดีที่สุด) คืนค่าดาวที่ดีที่สุดหลังบันทึก */
export function saveStars(levelId: number, stars: 1 | 2 | 3): 1 | 2 | 3 {
  try {
    const current = parse(window.localStorage.getItem(KEY));
    const best = Math.max(current[levelId] ?? 0, stars) as 1 | 2 | 3;
    current[levelId] = best;
    window.localStorage.setItem(KEY, JSON.stringify(current));
    window.dispatchEvent(new Event(EVENT));
    return best;
  } catch {
    return stars; // localStorage ใช้ไม่ได้ (โหมดส่วนตัว ฯลฯ) ก็เล่นต่อได้ แค่ไม่จำ
  }
}
