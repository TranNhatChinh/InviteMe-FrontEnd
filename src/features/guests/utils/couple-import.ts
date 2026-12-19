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
  "Số suất mời",
  "Phía khách mời",
  "Nhóm khách",
  "SĐT",
  "Email",
  "Ghi chú",
  "Mã nhóm",
  "Người đại diện",
] as const;

export type ImportPerson = { line: number; values: string[]; representative: boolean };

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
};

const optionalReceptionHeaders: Record<string, ReceptionAllocationType> = {
  expectedpeople_nhatrai: "GROOM",
  expectedpeople_groom: "GROOM",
  "nhà trai": "GROOM",
  "số suất nhà trai": "GROOM",
  expectedpeople_nhagai: "BRIDE",
  expectedpeople_bride: "BRIDE",
  "nhà gái": "BRIDE",
  "số suất nhà gái": "BRIDE",
  expectedpeople_tiecchung: "JOINT",
  expectedpeople_joint: "JOINT",
  "tiệc chung": "JOINT",
  "số suất tiệc chung": "JOINT",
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

// XLSX row indexes must not be shifted by multiline cells converted through CSV.
export function parseCoupleSheet(
  data: string[][],
  options?: { singleReceptionOnly?: boolean },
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
  options?: { singleReceptionOnly?: boolean },
): CoupleRow[] {
  const header = records.shift()?.cells.map((value) => value.trim());
  const receptionCols: { index: number; type: ReceptionAllocationType; label: string }[] = [];
  let baseHeaderLength = header?.length ?? 0;
  if (header) {
    while (baseHeaderLength > 0) {
      const rawName = header[baseHeaderLength - 1] ?? "";
      const candidate = rawName.toLowerCase();
      const mapped = optionalReceptionHeaders[candidate];
      if (!mapped) break;
      receptionCols.unshift({ index: baseHeaderLength - 1, type: mapped, label: rawName });
      baseHeaderLength--;
    }
  }
  if (options?.singleReceptionOnly && receptionCols.length > 0) {
    throw new Error(
      `File đang dùng cột phân bổ nhiều tiệc cũ (${receptionCols.map((c) => c.label).join(", ")}). Mỗi lần nhập Excel chỉ áp dụng cho một buổi tiệc đang chọn — vui lòng tải file mẫu mới (dùng một cột Số suất mời) để không bị sai lệch số người.`,
    );
  }
  const baseHeader = header?.slice(0, baseHeaderLength);
  if (
    baseHeader?.length === guestImportHeaders.length &&
    guestImportHeaders.every((name, index) => name === baseHeader[index])
  ) {
    if (header?.length !== guestImportHeaders.length)
      throw new Error("Mẫu mới chỉ có 10 cột. Chọn tiệc và số suất trong màn xem trước.");
    if (!records.length || records.length > 500)
      throw new Error("File cần từ 1 đến 500 dòng khách.");
    const groups = new Map<number | string, ImportPerson[]>();
    const invalid = new Map<number, string[]>();
    for (const { line, cells } of records) {
      const values = Array.from({ length: 10 }, (_, index) => (cells[index] ?? "").trim());
      const code = values[8] ?? "";
      const leader = (values[9] ?? "").toLocaleLowerCase("vi");
      const group =
        /^\d+$/.test(code) && Number.isSafeInteger(Number(code)) && Number(code) > 0
          ? Number(code)
          : null;
      const errors = [];
      if (code && group === null)
        errors.push(`Dòng ${line}: Mã nhóm phải là số nguyên dương hoặc để trống.`);
      if (!["", "có", "không", "true", "false"].includes(leader))
        errors.push(`Dòng ${line}: Người đại diện phải là Có, Không hoặc để trống.`);
      if (cells.slice(10).some((value) => value.trim()))
        errors.push(`Dòng ${line}: File mẫu có 10 cột.`);
      if (errors.length) invalid.set(line, errors);
      const key = group ?? `row-${line}`;
      const person = {
        line,
        values: [...values.slice(0, 6), values[7] ?? "", values[6] ?? ""],
        representative: leader === "có" || leader === "true",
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
  if (!records.length) throw new Error("File chưa có khách. Thêm ít nhất một người nhận thiệp.");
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

const companionIgnoredFields: readonly [number, string][] = [
  [1, "Danh xưng"],
  [2, "Số suất mời"],
  [3, "Phía khách mời"],
  [4, "Nhóm khách"],
  [6, "Ghi chú"],
];

export function groupImportRow(
  line: number,
  groupCode: number | undefined,
  people: ImportPerson[],
  sourceErrors: string[] = [],
): CoupleRow {
  const firstPerson = people[0];
  const normalizedPeople =
    groupCode !== undefined && people.length === 1 && firstPerson && !firstPerson.representative
      ? [{ ...firstPerson, representative: true }]
      : people;
  const leaders = normalizedPeople.filter((person) => person.representative);
  const representative = leaders[0] ?? normalizedPeople[0];
  if (!representative) throw new Error("Nhóm chưa có khách.");
  const [row] = validateCoupleRows([{ line, values: representative.values }]);
  if (!row) throw new Error("Nhóm chưa có khách.");
  const errors = [...row.errors, ...sourceErrors];
  const warnings = [...row.warnings];
  if (groupCode !== undefined && normalizedPeople.length > 1) {
    if (leaders.length === 0) {
      errors.push("Chọn đúng một người đại diện cho nhóm.");
    } else if (leaders.length > 1) {
      errors.push(
        `Có nhiều người được đánh dấu đại diện (${leaders.map((l) => `dòng ${l.line}`).join(", ")}). Chỉ giữ một người đại diện và để trống ở các thành viên còn lại.`,
      );
    }
  }
  for (const member of normalizedPeople.filter((person) => person !== representative)) {
    const [checked] = validateCoupleRows([
      {
        line: member.line,
        values: [
          member.values[0] ?? "",
          "",
          "",
          "",
          "",
          member.values[5] ?? "",
          "",
          member.values[7] ?? "",
        ],
      },
    ]);
    errors.push(...(checked?.errors.map((error) => `Dòng ${member.line}: ${error}`) ?? []));
    const ignored = companionIgnoredFields
      .filter(([index]) => Boolean(member.values[index]?.trim()))
      .map(([, label]) => label);
    if (ignored.length > 0) {
      warnings.push(
        `Dòng ${member.line}: bỏ qua ${ignored.join(", ")} (chỉ áp dụng cho người đại diện).`,
      );
    }
  }
  return {
    ...row,
    errors,
    warnings,
    groupCode,
    people: groupCode !== undefined ? normalizedPeople : undefined,
    sourceErrors,
    sourcePerson: groupCode === undefined ? representative : undefined,
  };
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
    if (
      phone &&
      (phone.length > 30 ||
        !/^\+?[0-9][0-9 ().-]*$/.test(phone) ||
        phone.replace(/[^0-9]/g, "").length < 7 ||
        phone.replace(/[^0-9]/g, "").length > 15)
    )
      errors.push(
        "SĐT cần 7–15 chữ số; chỉ dùng dấu + ở đầu, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.",
      );
    // Match FluentValidation EmailAddress(): one @ with content on both sides.
    const at = email.indexOf("@");
    if (
      email &&
      (email.length > 254 || at <= 0 || at === email.length - 1 || at !== email.lastIndexOf("@"))
    )
      errors.push("Email không đúng định dạng hoặc vượt quá 254 ký tự.");
    if (email && /^[=+@-]/.test(email))
      errors.push("Email không được bắt đầu bằng =, +, @ hoặc -.");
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
          ? `Số suất phải từ 1 đến 12 (đang là ${rawCount})`
          : "Tổng người dự kiến phải là số nguyên từ 1 đến 12.",
      );
    const rawGroup = values[4] ?? "";
    const group = findGroup(rawGroup, defaultGroups);
    if (rawGroup && !group)
      errors.push(`Nhóm "${rawGroup}" chưa có trong danh sách nhóm của đám cưới`);
    values[4] = group ?? rawGroup;
    if (!rawGroup) warnings.push("Chưa chọn nhóm: đang dùng Khác.");
    if (!rawCount) warnings.push("Chưa nhập số suất: đang dùng 1 suất.");
    const side = ["Nhà gái", "Nhà trai", "Chung"].find(
      (label) => label.toLocaleLowerCase("vi") === rawSide.toLocaleLowerCase("vi"),
    );
    if (rawSide && !side) errors.push("Phía khách mời chọn Nhà gái, Nhà trai hoặc Chung.");
    if (!rawSide) warnings.push("Chưa xác định phía khách mời; không mặc định là Chung.");
    values[3] = side ?? rawSide;
    if (values.some((value, index) => /^[=+@-]/.test(value) && index !== 5))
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
          errors.push(`Số suất cho tiệc (${type}) phải từ 0 đến 10 (đang là ${raw}).`);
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
