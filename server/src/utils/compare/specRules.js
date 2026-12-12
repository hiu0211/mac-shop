const RULES = {
  // Higher is better
  ram: { direction: "higher" },
  bo_nho_ram: { direction: "higher" },
  memory: { direction: "higher" },
  storage: { direction: "higher" },
  rom: { direction: "higher" },
  bo_nho: { direction: "higher" },
  bo_nho_trong: { direction: "higher" },
  dung_luong: { direction: "higher" },
  capacity: { direction: "higher" },
  ssd: { direction: "higher" },
  hdd: { direction: "higher" },
  battery: { direction: "higher" },
  pin: { direction: "higher" },
  dung_luong_pin: { direction: "higher" },
  battery_capacity: { direction: "higher" },
  refresh_rate: { direction: "higher" },
  tan_so_quet: { direction: "higher" },
  screen_refresh_rate: { direction: "higher" },
  resolution: { direction: "higher", parser: "resolution" },
  do_phan_giai: { direction: "higher", parser: "resolution" },
  do_phan_giai_man_hinh: { direction: "higher", parser: "resolution" },
  screen_resolution: { direction: "higher", parser: "resolution" },
  charging_speed: { direction: "higher" },
  fast_charging: { direction: "higher" },
  cong_suat_sac: { direction: "higher" },
  sac_nhanh: { direction: "higher" },
  brightness: { direction: "higher" },
  do_sang: { direction: "higher" },
  toc_do: { direction: "higher" },
  toc_do_doc: { direction: "higher" },
  toc_do_ghi: { direction: "higher" },

  // Lower is better
  weight: { direction: "lower" },
  trong_luong: { direction: "lower" },
  khoi_luong: { direction: "lower" },
  thickness: { direction: "lower" },
  do_day: { direction: "lower" },
  chieu_day: { direction: "lower" },
  charging_time: { direction: "lower" },
  thoi_gian_sac: { direction: "lower" },
  latency: { direction: "lower" },
  do_tre: { direction: "lower" },
};

const REGEX_RULES = [
  { pattern: /(?:resolution|do_phan_giai)/i, rule: { direction: "higher", parser: "resolution" } },
  { pattern: /(?:^|_)(?:ram|rom|storage|bo_nho|dung_luong|capacity)(?:_|$)/i, rule: { direction: "higher" } },
  { pattern: /(?:pin|battery)/i, rule: { direction: "higher" } },
  { pattern: /(?:refresh|tan_so)/i, rule: { direction: "higher" } },
  { pattern: /(?:brightness|do_sang|sac_nhanh|cong_suat_sac|toc_do)/i, rule: { direction: "higher" } },
  { pattern: /(?:weight|trong_luong|khoi_luong|thickness|do_day|chieu_day|charging_time|thoi_gian_sac|latency|do_tre)/i, rule: { direction: "lower" } },
];

// Thứ tự ưu tiên regex: Màn hình -> Camera -> Pin & sạc -> Hiệu năng -> Thiết kế -> Kết nối -> Khác
const GROUPS = [
  { name: "Màn hình", pattern: /man_hinh|screen|display|refresh|tan_so|do_phan_giai|resolution|do_sang|brightness|panel|tam_nen/i },
  { name: "Camera", pattern: /camera|cam_|ong_kinh|lens|quay_phim|zoom/i },
  { name: "Pin & sạc", pattern: /pin|battery|sac|charg|mah|watt|cong_suat|day_sac/i },
  { name: "Hiệu năng", pattern: /cpu|chip|gpu|ram|bo_nho|storage|rom|dung_luong|toc_do|hieu_nang|benchmark|core|nhan/i },
  { name: "Thiết kế", pattern: /thiet_ke|design|trong_luong|weight|khoi_luong|kich_thuoc|do_day|thickness|chat_lieu|material|khang_nuoc|chong_nuoc|ip6|mau_sac|do_dai/i },
  { name: "Kết nối", pattern: /sim|nfc|wifi|wi-fi|bluetooth|5g|4g|lte|usb|cong_ket_noi|port|ket_noi|jack|gps/i },
];

const GROUP_ORDER = ["Hiệu năng", "Màn hình", "Camera", "Pin & sạc", "Thiết kế", "Kết nối", "Khác"];

const isMissingValue = (value) => {
  if (value == null) return true;
  const trimmed = String(value).trim();
  return trimmed === "" || trimmed === "—" || trimmed === "-" || trimmed === "--";
};

const normalizeUnit = (num, rawUnit = "") => {
  const lower = String(rawUnit || "").trim().toLowerCase();

  switch (lower) {
    case "tb":
      return { num: num * 1024, unit: "GB" };
    case "gb":
      return { num, unit: "GB" };
    case "mb":
      return { num, unit: "MB" };
    case "ah":
      return { num: num * 1000, unit: "mAh" };
    case "mah":
      return { num, unit: "mAh" };
    case "hz":
      return { num, unit: "Hz" };
    case "inch":
    case "inches":
      return { num, unit: "inch" };
    case "mm":
      return { num, unit: "mm" };
    case "cm":
      return { num, unit: "cm" };
    case "m":
      return { num, unit: "m" };
    case "kg":
      return { num: num * 1000, unit: "g" };
    case "g":
    case "gram":
    case "grams":
      return { num, unit: "g" };
    case "w":
    case "watt":
      return { num, unit: "W" };
    case "mp":
      return { num, unit: "MP" };
    case "nit":
    case "nits":
      return { num, unit: "nits" };
    case "pixel":
    case "pixels":
    case "px":
      return { num, unit: "px" };
    case "gb/s":
      return { num: num * 1024, unit: "MB/s" };
    case "mb/s":
      return { num, unit: "MB/s" };
    case "gbps":
      return { num, unit: "Gbps" };
    case "mbps":
      return { num, unit: "Mbps" };
    default:
      return { num, unit: rawUnit };
  }
};

const parseNumWithUnit = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? { num: value, unit: "" } : null;
  }

  if (isMissingValue(value)) {
    return null;
  }

  const str = String(value).trim();
  // Khớp nhóm nghìn VN (vd 5.000, 1.299.000, 1.500,25) trước số thập phân thông thường (4.8, 6,7)
  const match = str.match(/(?:\d{1,3}(?:\.\d{3})+(?!\d)(?:,\d+)?|\d+(?:[.,]\d+)?)/);
  if (!match) {
    return null;
  }

  const numStr = match[0];
  let normalizedStr;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(numStr)) {
    normalizedStr = numStr.replace(/\./g, "").replace(",", ".");
  } else {
    normalizedStr = numStr.replace(",", ".");
  }

  const parsed = Number.parseFloat(normalizedStr);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  const after = str.slice(match.index + numStr.length).trim();
  const unitMatch = after.match(/^([a-zA-Z]+(?:\/[a-zA-Z]+)?)/);
  const rawUnit = unitMatch ? unitMatch[1] : "";

  return normalizeUnit(parsed, rawUnit);
};

const parseNum = (value) => {
  const parsed = parseNumWithUnit(value);
  return parsed ? parsed.num : null;
};

const parseResolutionValue = (value) => {
  if (isMissingValue(value)) {
    return null;
  }
  const str = String(value).trim();
  const resMatch = str.match(/(\d+)\s*[x×*]\s*(\d+)/i);
  if (resMatch) {
    const w = Number.parseInt(resMatch[1], 10);
    const h = Number.parseInt(resMatch[2], 10);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { num: w * h, unit: "px", isPixelArea: true };
    }
  }
  return parseNumWithUnit(str);
};

const getRuleForKey = (key = "") => {
  const normalizedKey = String(key || "").trim().toLowerCase();
  if (!normalizedKey) return null;

  if (RULES[normalizedKey]) {
    return RULES[normalizedKey];
  }

  for (const entry of REGEX_RULES) {
    if (entry.pattern.test(normalizedKey)) {
      return entry.rule;
    }
  }

  return null;
};

const formatDiff = (absDiff, unit, direction, isPixelArea = false) => {
  if (!Number.isFinite(absDiff) || absDiff === 0) return null;

  if (isPixelArea) {
    if (absDiff >= 1_000_000) {
      return `+${Number((absDiff / 1_000_000).toFixed(2))}M px`;
    }
    if (absDiff >= 1000) {
      return `+${Math.round(absDiff / 1000)}K px`;
    }
    return `+${Math.round(absDiff)} px`;
  }

  const rounded = Math.round((absDiff + Number.EPSILON) * 100) / 100;
  const sign = direction === "lower" ? "-" : "+";
  return unit ? `${sign}${rounded} ${unit}` : `${sign}${rounded}`;
};

const ruleWinner = (key, value1, value2) => {
  // 1. Một bên là "—" hoặc rỗng -> winner = 0 (AI không được chọn)
  if (isMissingValue(value1) || isMissingValue(value2)) {
    return { winner: 0, winnerBy: "none", diff: null, needsAI: false };
  }

  const rule = getRuleForKey(key);

  // 2. Có luật -> parse và so sánh
  if (rule) {
    const parser = rule.parser === "resolution" ? parseResolutionValue : parseNumWithUnit;
    let p1 = parser(value1);
    let p2 = parser(value2);

    if (p1 && p2) {
      // Chuẩn hóa nếu một bên là MB và một bên là GB
      if (p1.unit === "GB" && p2.unit === "MB") {
        p2 = { ...p2, num: p2.num / 1024, unit: "GB" };
      } else if (p1.unit === "MB" && p2.unit === "GB") {
        p1 = { ...p1, num: p1.num / 1024, unit: "GB" };
      }

      if (p1.num === p2.num) {
        return { winner: 0, winnerBy: "rule", diff: null, needsAI: false };
      }

      const winner =
        rule.direction === "higher"
          ? p1.num > p2.num
            ? 1
            : 2
          : p1.num < p2.num
            ? 1
            : 2;

      const unit = p1.unit || p2.unit || "";
      const diff = formatDiff(
        Math.abs(p1.num - p2.num),
        unit,
        rule.direction,
        Boolean(p1.isPixelArea && p2.isPixelArea)
      );

      return { winner, winnerBy: "rule", diff, needsAI: false };
    }
  }

  // 3. Giá trị giống hệt nhau -> 0 (không cần AI)
  if (String(value1).trim().toLowerCase() === String(value2).trim().toLowerCase()) {
    return { winner: 0, winnerBy: "none", diff: null, needsAI: false };
  }

  // 4. Còn lại -> để AI quyết
  return { winner: 0, winnerBy: "ai", diff: null, needsAI: true };
};

const getSpecGroup = (key = "", label = "") => {
  const target = `${String(key || "").trim()} ${String(label || "").trim()}`;
  for (const group of GROUPS) {
    if (group.pattern.test(target)) {
      return group.name;
    }
  }
  return "Khác";
};

module.exports = {
  RULES,
  GROUPS,
  GROUP_ORDER,
  isMissingValue,
  parseNum,
  parseNumWithUnit,
  ruleWinner,
  getRuleForKey,
  getSpecGroup,
};
