import { defaultGroups, findGroup } from "./group-catalog";

export const coupleHeaders = [
  "Tên người nhận",
  "Danh xưng",
  "Tổng người dự kiến",
  "Phía khách mời",
  "Nhóm khách",
  "SĐT",
  "Ghi chú",
  "Email",
] as const;

export const guestImportHeaders = [
  "Họ và tên",
  "Danh xưng",
  "SĐT",
  "Email",
  "Mã nhóm nhận chung thiệp",
  "Phía khách mời",
  "Mối quan hệ",
  "Ghi chú",
] as const;

export const previousGuestHeaders = [
  "Họ và tên",
  "Danh xưng",
  "Tổng số người được mời",
  "Phía khách mời",
  "Mối quan hệ",
  "SĐT",
  "Email",
  "Ghi chú",
  "Mã nhóm nhận chung thiệp",
  "Người nhận thiệp",
] as const;

export type ImportPerson = {
  line: number;
  values: string[];
  namedOnly?: boolean;
  dietaryNote?: string;
  partyName?: string;
  extraWarnings?: string[];
};

export const coupleExamples = [
  ["Nguyễn Văn An", "Bác", "4", "Nhà gái", "Họ hàng", "", "Gia đình có hai trẻ nhỏ cần ghế"],
  ["Trần Thị Hoa", "Cô", "2", "Nhà gái", "Họ hàng", "", "Muốn ngồi gần lối ra"],
  ["Lê Minh Anh", "Bạn", "2", "Nhà gái", "Bạn bè", "", "Đi cùng một người"],
  ["Phạm Thu Hà", "Bạn", "1", "Nhà gái", "Bạn bè", "", ""],
  ["Hoàng Quốc Nam", "Anh", "1", "Nhà trai", "Đồng nghiệp", "", ""],
].map((row) => [...row, ""]);

export type ReceptionAllocationType = "GROOM" | "BRIDE" | "JOINT";

export type CoupleRow = {
  line: number;
  values: string[];
  expected: number | null;
  defaulted: boolean;
  errors: string[];
  warnings: string[];
  receptionPeople?: Partial<Record<ReceptionAllocationType, number | null>>;
  groupCode?: number;
  people?: ImportPerson[];
  sourceErrors?: string[];
  sourcePerson?: ImportPerson;
  namedOnly?: boolean;
  partyName?: string;
  dietaryNote?: string;
};

const optionalReceptionHeaders: Record<string, ReceptionAllocationType> = {
  expectedpeople_nhatrai: "GROOM",
  expectedpeople_groom: "GROOM",
  "nhà trai": "GROOM",
  "số khách nhà trai": "GROOM",
  expectedpeople_nhagai: "BRIDE",
  expectedpeople_bride: "BRIDE",
  "nhà gái": "BRIDE",
  "số khách nhà gái": "BRIDE",
  expectedpeople_tiecchung: "JOINT",
  expectedpeople_joint: "JOINT",
  "tiệc chung": "JOINT",
  "số khách tiệc chung": "JOINT",
};

// Strict CSV reader: quoted commas, escaped quotes and multiline cells are preserved.
export function parseCoupleCsv(
  source: string,
  options?: { singleReceptionOnly?: boolean },
): CoupleRow[] {
  const text = source.replace(/^\uFEFF/, "");
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [],
    cell = "",
    quoted = false,
    closed = false,
    line = 1,
    start = 1;
  function field() {
    cells.push(cell);
    cell = "";
    closed = false;
  }
  function record() {
    field();
    if (cells.some((value) => value.trim())) records.push({ line: start, cells });
    cells = [];
  }
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        cell += char;
        if (char === "\n") line++;
      }
    } else if (char === ",") field();
    else if (char === "\r" || char === "\n") {
      record();
      if (char === "\r" && text[i + 1] === "\n") i++;
      line++;
      start = line;
    } else if (char === '"' && cell === "" && !closed) quoted = true;
    else {
      if (closed || char === '"')
        throw new Error(`Dòng ${line}: dấu ngoặc kép không đúng. Hãy lưu lại dưới dạng CSV UTF-8.`);
      cell += char;
    }
  }
  if (quoted) throw new Error("Có ô chưa đóng dấu ngoặc kép. Hãy kiểm tra và lưu lại file CSV.");
  if (cell || cells.length || closed) record();
  return parseCoupleRecords(records, options);
}

export function isValidGuestEmail(value?: string | null): boolean {
  const email = (value ?? "").normalize("NFC").trim();
  if (!email) return true;
  if (email.length > 254 || /^[=+@-]/.test(email) || /\s/.test(email) || email.includes(".."))
    return false;
  return /^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(email);
}

export function isValidGuestPhone(value?: string | null): boolean {
  const phone = (value ?? "").trim();
  if (!phone) return true;
  const digits = phone.replace(/[^0-9]/g, "");
  return (
    phone.length <= 30 &&
    /^\+?[0-9][0-9 ().-]*$/.test(phone) &&
    digits.length >= 7 &&
    digits.length <= 15
  );
}

export function hasFormulaPrefix(value?: string | null): boolean {
  const text = (value ?? "").normalize("NFC").trim();
  return text.length > 0 && /^[=+@-]/.test(text);
}

const exportOptionalHeaderKeys: Record<
  string,
  "partyName" | "dietaryNote" | "rsvpStatus" | "slotCount"
> = {
  "tên nhóm nội bộ": "partyName",
  "ăn uống / dị ứng": "dietaryNote",
  "ăn uống/dị ứng": "dietaryNote",
  "trạng thái rsvp": "rsvpStatus",
  "số chỗ của thiệp": "slotCount",
  "số người có tên": "slotCount",
};

// XLSX row indexes must not be shifted by multiline cells converted through CSV.
export function parseCoupleSheet(
  data: string[][],
  options?: { singleReceptionOnly?: boolean; numericPhoneLines?: Set<number> },
): CoupleRow[] {
  return parseCoupleRecords(
    data
      .map((cells, index) => ({ line: index + 1, cells }))
      .filter(({ cells }) => cells.some((value) => value.trim())),
    options,
  );
}

function parseCoupleRecords(
  records: { line: number; cells: string[] }[],
  options?: { singleReceptionOnly?: boolean; numericPhoneLines?: Set<number> },
): CoupleRow[] {
  const header = records
    .shift()
    ?.cells.map((value) =>
      value.replace(/^\uFEFF/, "").normalize("NFC").replace(/\s+/g, " ").trim(),
    );
  const receptionCols: { index: number; type: ReceptionAllocationType; label: string }[] = [];
  let baseHeaderLength = header?.length ?? 0;
  if (header) {
    while (baseHeaderLength > 0) {
      const rawName = (header[baseHeaderLength - 1] ?? "").replace(/^số suất /i, "Số khách ");
      const candidate = rawName.toLowerCase();
      const mapped = optionalReceptionHeaders[candidate];
      if (!mapped) break;
      receptionCols.unshift({ index: baseHeaderLength - 1, type: mapped, label: rawName });
      baseHeaderLength--;
    }
  }
  if (options?.singleReceptionOnly && receptionCols.length > 0) {
    throw new Error(
      `File đang dùng cột phân bổ nhiều tiệc cũ (${receptionCols.map((c) => c.label).join(", ")}). Mỗi lần nhập Excel chỉ áp dụng cho một buổi tiệc đang chọn — vui lòng tải file mẫu mới để không bị sai lệch số người.`,
    );
  }
  const baseHeader = header?.slice(0, baseHeaderLength);
  const exportExtras: { index: number; kind: "partyName" | "dietaryNote" | "rsvpStatus" | "slotCount" }[] =
    [];
  let roundTripNamedOnly = false;
  if (
    baseHeader &&
    baseHeader.length >= guestImportHeaders.length &&
    guestImportHeaders.every((name, i) => name === baseHeader[i])
  ) {
    const trailing = baseHeader.slice(guestImportHeaders.length);
    if (trailing.every((col) => Boolean(exportOptionalHeaderKeys[col.toLowerCase()]))) {
      roundTripNamedOnly = true;
      trailing.forEach((col, offset) => {
        const kind = exportOptionalHeaderKeys[col.toLowerCase()];
        if (kind) exportExtras.push({ index: guestImportHeaders.length + offset, kind });
      });
    }
  }
  const namedOnly = roundTripNamedOnly;
  if (
    namedOnly ||
    (baseHeader?.length === previousGuestHeaders.length &&
      previousGuestHeaders.every((name, i) => name === baseHeader[i]))
  ) {
    const width = namedOnly
      ? guestImportHeaders.length + exportExtras.length
      : previousGuestHeaders.length;
    if (header?.length !== width) throw new Error("Hãy dùng đúng các cột trong mẫu Excel.");
    if (!records.length || records.length > 500)
      throw new Error("File cần từ 1 đến 500 dòng khách.");
    const groups = new Map<number | string, ImportPerson[]>();
    const invalid = new Map<number, string[]>();
    const partyNameCol = exportExtras.find((c) => c.kind === "partyName")?.index;
    const dietaryCol = exportExtras.find((c) => c.kind === "dietaryNote")?.index;
    for (const { line, cells } of records) {
      const raw = Array.from({ length: width }, (_, i) => (cells[i] ?? "").trim());
      // Adapt the sheet to the existing planning API, without taking a headcount from Excel.
      const values = namedOnly
        ? [raw[0], raw[1], "", raw[5], raw[6], raw[2], raw[3], raw[7], raw[4], ""].map(
            (v) => v ?? "",
          )
        : raw;
      const partyName =
        partyNameCol !== undefined ? (raw[partyNameCol] ?? "").normalize("NFC").trim() : undefined;
      const dietaryNote =
        dietaryCol !== undefined ? (raw[dietaryCol] ?? "").normalize("NFC").trim() : undefined;
      const code = values[8] ?? "";
      const group =
        /^\d+$/.test(code) && Number.isSafeInteger(Number(code)) && Number(code) > 0
          ? Number(code)
          : null;
      const errors = [];
      if (code && group === null)
        errors.push(
          `Dòng ${line}: Mã nhóm nhận chung thiệp phải là số nguyên dương hoặc để trống.`,
        );
      if (partyName && partyName.length > 150)
        errors.push(`Dòng ${line}: Tên nhóm nội bộ tối đa 150 ký tự.`);
      if (partyName && hasFormulaPrefix(partyName))
        errors.push(`Dòng ${line}: Tên nhóm nội bộ không được bắt đầu bằng =, +, @ hoặc -.`);
      if (dietaryNote && dietaryNote.length > 200)
        errors.push(`Dòng ${line}: Ghi chú ăn uống / dị ứng tối đa 200 ký tự.`);
      if (cells.slice(width).some((value) => value.trim()))
        errors.push(`Dòng ${line}: File mẫu có ${width} cột.`);
      if (errors.length) invalid.set(line, errors);
      const extraWarnings = options?.numericPhoneLines?.has(line)
        ? [
            `Dòng ${line}: SĐT trong Excel đang ở dạng số (mất số 0 đầu), hệ thống đã tự khôi phục số 0 — vui lòng kiểm tra lại.`,
          ]
        : undefined;
      const key = group ?? `row-${line}`;
      const person: ImportPerson = {
        line,
        values: [...values.slice(0, 6), values[7] ?? "", values[6] ?? ""],
        namedOnly,
        ...(partyName ? { partyName } : {}),
        ...(dietaryNote ? { dietaryNote } : {}),
        ...(extraWarnings ? { extraWarnings } : {}),
      };
      groups.set(key, [...(groups.get(key) ?? []), person]);
    }
    return [...groups.entries()].map(([key, people]) => {
      const groupCode = typeof key === "number" ? key : undefined;
      const [first] = people;
      if (!first) throw new Error("Nhóm chưa có khách.");
      return groupImportRow(
        first.line,
        groupCode,
        people,
        people.flatMap((person) => invalid.get(person.line) ?? []),
      );
    });
  }
  // Match both the current template and the previously published variants.
  const columns = [
    [...coupleHeaders],
    [...coupleHeaders.slice(0, 2), "Kiểu lời mời", ...coupleHeaders.slice(2)],
  ]
    .flatMap((names) => [
      names,
      names.filter((name) => name !== "Email"),
      names.filter((name) => name !== "Email" && name !== "Phía khách mời"),
    ])
    .find(
      (names) =>
        baseHeader?.length === names.length && names.every((name, i) => name === baseHeader[i]),
    );
  if (!columns) throw new Error("File cần đúng tiêu đề và thứ tự cột theo mẫu Khách mời.");
  if (!records.length) throw new Error("File chưa có khách. Thêm ít nhất một khách.");
  if (records.length > 500)
    throw new Error("Mỗi file tối đa 500 dòng khách. Hãy chia thành nhiều file.");
  return validateCoupleRows(
    records.map(({ line, cells }) => {
      const legacyKind = columns.indexOf("Kiểu lời mời");
      const baseCells = cells.slice(0, baseHeaderLength);
      const values = baseCells.map((value) => value.trim());
      if (legacyKind >= 0) values.splice(legacyKind, 1);
      if (!columns.includes("Phía khách mời")) values.splice(3, 0, "");
      const receptionRaw: Partial<Record<ReceptionAllocationType, string>> = {};
      for (const col of receptionCols) {
        const raw = (cells[col.index] ?? "").trim();
        if (raw !== "") receptionRaw[col.type] = raw;
      }
      return { line, values, receptionRaw };
    }),
  );
}

export function importPeopleCount(row: CoupleRow, defaultSlots = 1) {
  return row.defaulted
    ? Math.max(defaultSlots, row.people?.length ?? 1)
    : Number(row.values[2]) || 1;
}

export function normalizePhoneKey(value?: string | null): string {
  const s = (value ?? "").trim();
  if (!s) return "";
  if (/^[=@-]/.test(s) || !/^\+?[0-9\s().-]+$/.test(s)) return "";
  let digits = s.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^840[35789]\d{8}$/.test(digits)) return "+84" + digits.slice(3);
  if (/^0[35789]\d{8}$/.test(digits)) return "+84" + digits.slice(1);
  if (/^84[35789]\d{8}$/.test(digits)) return "+" + digits;
  if (/^[35789]\d{8}$/.test(digits)) return "+84" + digits;
  if (/^02\d{8,9}$/.test(digits)) return "+84" + digits.slice(1);
  if (/^842\d{8,9}$/.test(digits)) return "+" + digits;
  return s.startsWith("+") ? "+" + digits : digits;
}

export function groupImportRow(
  line: number,
  groupCode: number | undefined,
  people: ImportPerson[],
  sourceErrors: string[] = [],
): CoupleRow {
  const firstPerson = people[0];
  if (firstPerson) {
    // The first line only supplies the flat transport fields. It grants no delivery or RSVP rights.
    const anchor = firstPerson;
    const common = [...anchor.values];
    const counts = firstPerson.namedOnly
      ? []
      : [...new Set(people.map((p) => p.values[2]?.trim()).filter(Boolean))];
    common[2] = firstPerson.namedOnly ? String(people.length) : (counts[0] ?? "");
    const errors = [...sourceErrors];
    if (counts.length > 1) errors.push("Tổng số người được mời của nhóm khác nhau giữa các dòng.");
    if (counts.length && Number(common[2]) < people.length)
      errors.push("Tổng số người được mời ít hơn số thành viên.");
    const checked = validateCoupleRows([{ line, values: common }])[0];
    if (!checked) throw new Error("Nhóm chưa có khách.");
    errors.push(...checked.errors);
    const roster = people.map((p) => {
      const values = p === anchor ? [...checked.values] : [...p.values];
      if (p !== anchor) {
        const member = validateCoupleRows([{ line: p.line, values }])[0];
        if (!member) throw new Error("Dòng chưa có khách.");
        errors.push(...member.errors.map((message) => "Dòng " + p.line + ": " + message));
        values.splice(0, values.length, ...member.values);
      }
      if (firstPerson.namedOnly) values[2] = "";
      return { ...p, values };
    });
    const warnings = [...checked.warnings, ...roster.flatMap((p) => p.extraWarnings ?? [])];
    const groupPartyName = roster.map((p) => p.partyName?.trim()).find(Boolean);
    if (groupCode !== undefined && roster.length > 1) {
      const seenMembers: { line: number; nameKey: string; phoneKey: string; emailKey: string }[] =
        [];
      for (const member of roster) {
        const nameKey = (member.values[0] ?? "")
          .normalize("NFC")
          .toLocaleLowerCase("vi")
          .replace(/\s+/g, " ")
          .trim();
        const phoneKey = normalizePhoneKey(member.values[5]);
        const emailKey = (member.values[7] ?? "").normalize("NFC").trim().toLowerCase();
        if (nameKey) {
          if (phoneKey || emailKey) {
            const dup = seenMembers.find(
              (prev) =>
                prev.nameKey === nameKey &&
                ((phoneKey && prev.phoneKey === phoneKey) ||
                  (emailKey && prev.emailKey === emailKey)),
            );
            if (dup) {
              errors.push(
                `Dòng ${member.line}: Trùng thành viên với dòng ${dup.line} trong cùng nhóm (cùng tên và thông tin liên hệ). Hãy xóa hoặc sửa dòng trùng.`,
              );
            }
          } else {
            const sameName = seenMembers.find(
              (prev) => prev.nameKey === nameKey && !prev.phoneKey && !prev.emailKey,
            );
            if (sameName) {
              warnings.push(
                `Dòng ${sameName.line} và dòng ${member.line}: Cùng tên trong cùng nhóm nhận chung thiệp (chưa có SĐT/Email để phân biệt).`,
              );
            }
          }
        }
        seenMembers.push({ line: member.line, nameKey, phoneKey, emailKey });
      }
    }
    return {
      ...checked,
      namedOnly: true,
      errors,
      warnings,
      expected: errors.length ? null : checked.expected,
      groupCode,
      people: groupCode === undefined ? undefined : roster,
      sourceErrors,
      sourcePerson: groupCode === undefined ? roster[0] : undefined,
      ...(groupPartyName ? { partyName: groupPartyName } : {}),
      ...(anchor.dietaryNote ? { dietaryNote: anchor.dietaryNote } : {}),
    };
  }
  throw new Error("Nhóm chưa có khách.");
}

export function validateCoupleRows(
  rows: {
    line: number;
    values: string[];
    receptionRaw?: Partial<Record<ReceptionAllocationType, string>>;
  }[],
): CoupleRow[] {
  const seenNames = new Set<string>(),
    seenPhones = new Set<string>();
  return rows.map(({ line, values: rawValues, receptionRaw }) => {
    const values = rawValues.map((value, index) => {
      const text = value.normalize("NFC").trim();
      return [0, 1, 6].includes(index) ? text.replace(/\s+/g, " ") : text;
    });
    // Existing templates have no Email column; missing optional trailing cells stay blank.
    if (values.length === 7) values.push("");
    const errors: string[] = [],
      warnings: string[] = [];
    if (values.length !== 8) errors.push("Dòng cần đủ 8 ô, kể cả ô để trống.");
    const [name = "", , rawCount = "", rawSide = "", , phone = ""] = values;
    const email = values[7] ?? "";
    if (phone && !isValidGuestPhone(phone))
      errors.push(
        "SĐT cần 7–15 chữ số; chỉ dùng dấu + ở đầu, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.",
      );
    if (email && hasFormulaPrefix(email))
      errors.push("Email không được bắt đầu bằng =, +, @ hoặc -.");
    else if (email && !isValidGuestEmail(email))
      errors.push(
        "Email không hợp lệ (tối đa 254 ký tự, không chứa khoảng trắng và cần có tên miền hợp lệ).",
      );
    if (!name) errors.push("Thiếu tên người nhận.");
    if (name.length > 150) errors.push("Tên người nhận không được vượt quá 150 ký tự.");
    if (name && /^[=+@-]/.test(name))
      errors.push("Tên người nhận không được bắt đầu bằng =, +, @ hoặc -.");
    if ((values[1] ?? "").length > 50) errors.push("Danh xưng không được vượt quá 50 ký tự.");
    if ((values[1] ?? "") && /^[=+@-]/.test(values[1] ?? ""))
      errors.push("Danh xưng không được bắt đầu bằng =, +, @ hoặc -.");
    if ((values[6] ?? "").length > 2000) errors.push("Ghi chú không được vượt quá 2.000 ký tự.");
    if ((values[6] ?? "") && /^[=+@-]/.test(values[6] ?? ""))
      errors.push("Ghi chú không được bắt đầu bằng =, +, @ hoặc -.");
    const expected = rawCount === "" ? 1 : /^\d+$/.test(rawCount) ? Number(rawCount) : null;
    if (expected === null || !Number.isSafeInteger(expected) || expected < 1 || expected > 12)
      errors.push(
        rawCount
          ? `Tổng số người được mời phải từ 1 đến 12 (đang là ${rawCount})`
          : "Tổng người dự kiến phải là số nguyên từ 1 đến 12.",
      );
    const rawGroup = values[4] ?? "";
    const group = findGroup(rawGroup, defaultGroups);
    if (rawGroup && !group)
      errors.push(`Nhóm "${rawGroup}" chưa có trong danh sách nhóm của đám cưới`);
    values[4] = group ?? rawGroup;
    const side = ["Nhà gái", "Nhà trai", "Chung"].find(
      (label) => label.toLocaleLowerCase("vi") === rawSide.toLocaleLowerCase("vi"),
    );
    if (rawSide && !side) errors.push("Phía khách mời chọn Nhà gái, Nhà trai hoặc Chung.");
    values[3] = side ?? rawSide;
    if (values.some((value, index) => /^[=+@-]/.test(value) && ![0, 1, 5, 6, 7].includes(index)))
      errors.push("Dùng văn bản hoặc số, không dùng công thức trong các ô.");
    const nameKey = name.normalize("NFC").toLocaleLowerCase("vi").replace(/\s+/g, " ");
    const phoneKey = phone.replace(/[\s().-]/g, "");
    if ((nameKey && seenNames.has(nameKey)) || (phoneKey && seenPhones.has(phoneKey)))
      warnings.push("Tên hoặc SĐT trùng dòng trước. Kiểm tra lại; các dòng vẫn được giữ riêng.");
    if (nameKey) seenNames.add(nameKey);
    if (phoneKey) seenPhones.add(phoneKey);
    let receptionPeople: Partial<Record<ReceptionAllocationType, number | null>> | undefined;
    if (receptionRaw && Object.keys(receptionRaw).length > 0) {
      receptionPeople = {};
      for (const [type, raw] of Object.entries(receptionRaw) as [
        ReceptionAllocationType,
        string,
      ][]) {
        const lower = raw.toLocaleLowerCase("vi");
        if (lower === "0" || lower === "không" || lower === "no") {
          receptionPeople[type] = 0;
        } else if (/^\d+$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 10) {
          receptionPeople[type] = Number(raw);
        } else {
          errors.push(`Số khách cho tiệc (${type}) phải từ 0 đến 10 (đang là ${raw}).`);
        }
      }
    }
    return {
      line,
      values,
      expected: errors.length ? null : expected,
      defaulted: rawCount === "",
      errors,
      warnings,
      receptionPeople,
    };
  });
}

export function coupleCsv(rows: readonly (readonly (string | number | null)[])[]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row.map((value) => '"' + String(value ?? "").replaceAll('"', '""') + '"').join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}
