import type { PrintFacts, PrintGift, PrintGuest } from "./document";
import type { FamilyTexts } from "./family";

/** An invented wedding, shown wherever a template is looked at without a real one. */
export const sampleFacts: PrintFacts = {
  coupleNames: "Trung Hiếu & Ánh Nguyệt",
  invitationTitle: "Lễ Thành Hôn",
  startsAt: "2027-11-28T10:00:00Z",
  timezone: "Asia/Ho_Chi_Minh",
  venueName: "Trung tâm tiệc cưới Hoa Sen",
  venueAddress: "120 Nguyễn Văn Linh, Đà Nẵng",
};
/** Parents and ceremony of the same invented wedding, so a visitor sees a finished card. */
export const sampleFamily: FamilyTexts = {
  groom: "NHÀ TRAI\nÔng Trần Văn Bình\nBà Lê Thị Hoa",
  bride: "NHÀ GÁI\nÔng Nguyễn Văn Phúc\nBà Phạm Thị Thu",
  ceremony: "vào lúc 09:00, 28/11/2027",
};
export const sampleGuest: PrintGuest = {
  name: "Bác Nguyễn Văn An",
  wording: "Trân trọng kính mời Bác đến chung vui cùng gia đình chúng tôi.",
};

const MODULES = 25;
const QUIET = 2;
/** Looks like a code but cannot be scanned, so a template preview never sends anybody anywhere. */
export const sampleQrSvg = (() => {
  const finder = (x: number, y: number) => {
    const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
    return ring <= 1 || ring === 3;
  };
  let path = "";
  for (let y = 0; y < MODULES; y++)
    for (let x = 0; x < MODULES; x++) {
      const last = MODULES - 1;
      const corner = [
        [x, y],
        [last - x, y],
        [x, last - y],
      ].find(([a = 9, b = 9]) => a <= 7 && b <= 7);
      const [a = 9, b = 9] = corner ?? [];
      const dark = corner ? a < 7 && b < 7 && finder(a, b) : (x * 7 + y * 13 + x * y * 5) % 11 < 5;
      if (dark) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }
  const size = MODULES + 2 * QUIET;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><path d="${path}"/></svg>`;
})();
export const sampleGift: PrintGift = {
  role: "GROOM",
  bankName: "Ngân hàng",
  accountNumber: "0000 000 000",
  accountName: "TÊN CHỦ TÀI KHOẢN",
  qrSvg: sampleQrSvg,
};
