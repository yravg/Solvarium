// src/binary.ts
function viewOf(data) {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}
function u16At(view, at) {
  return at >= 0 && at + 2 <= view.byteLength ? view.getUint16(at, true) : null;
}
function u32At(view, at) {
  return at >= 0 && at + 4 <= view.byteLength ? view.getUint32(at, true) : null;
}
function i32At(view, at) {
  return at >= 0 && at + 4 <= view.byteLength ? view.getInt32(at, true) : null;
}
function f64At(view, at) {
  return at >= 0 && at + 8 <= view.byteLength ? view.getFloat64(at, true) : null;
}
function blobAt(data, view, at) {
  const length = i32At(view, at);
  if (length === null || length < 0) {
    return null;
  }
  const start = at + 4;
  if (start + length > data.length) {
    return null;
  }
  return data.subarray(start, start + length);
}
var UTF16LE_DECODER = (() => {
  try {
    return new TextDecoder(
      "utf-16le"
    );
  } catch {
    return null;
  }
})();
function decodeUtf16(data) {
  if (UTF16LE_DECODER) {
    return UTF16LE_DECODER.decode(data);
  }
  let out = "";
  const even = data.length - data.length % 2;
  for (let chunk = 0; chunk < even; chunk += 32768) {
    const end = Math.min(even, chunk + 32768);
    const units = [];
    for (let at = chunk; at < end; at += 2) {
      units.push((data[at] ?? 0) | (data[at + 1] ?? 0) << 8);
    }
    out += String.fromCharCode(...units);
  }
  return out;
}
var WHITE_SPACE = [
  9,
  10,
  11,
  12,
  13,
  32,
  133,
  160,
  5760,
  8192,
  8193,
  8194,
  8195,
  8196,
  8197,
  8198,
  8199,
  8200,
  8201,
  8202,
  8232,
  8233,
  8239,
  8287,
  12288
];
var SPACE_CLASS = `[${WHITE_SPACE.map((c) => `\\u${c.toString(16).padStart(4, "0")}`).join("")}]+`;
var EDGE_SPACE = new RegExp(`^${SPACE_CLASS}|${SPACE_CLASS}$`, "g");
function unicode(data) {
  const even = data.length - data.length % 2;
  let end = even;
  for (let at = 0; at < even; at += 2) {
    if (data[at] === 0 && data[at + 1] === 0) {
      end = at;
      break;
    }
  }
  if (end === 0) {
    return "";
  }
  return decodeUtf16(data.subarray(0, end)).replace(EDGE_SPACE, "");
}
function hex(data) {
  let out = "";
  for (const byte of data) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

// src/compound.ts
var SIGNATURE = [208, 207, 17, 224, 161, 177, 26, 225];
var END_OF_CHAIN = 4294967294;
var FREE_SECTOR = 4294967295;
var NO_STREAM = 4294967295;
var DIRECTORY_ENTRY = 128;
var CompoundFile = class {
  view;
  sectorSize;
  miniSectorSize;
  miniCutoff;
  fat;
  miniFat = null;
  miniStream = null;
  entries;
  /** Stream paths below the root storage ("/   114/TBkndTask/VarMeta") to directory indexes. */
  streams = /* @__PURE__ */ new Map();
  bytes;
  constructor(bytes) {
    this.bytes = bytes;
    if (bytes.length < 512 || SIGNATURE.some((b, i) => bytes[i] !== b)) {
      throw new Error("Not a compound file (no OLE signature)");
    }
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sectorShift = this.view.getUint16(30, true);
    const miniShift = this.view.getUint16(32, true);
    if (sectorShift !== 9 && sectorShift !== 12) {
      throw new Error(`Compound file sector shift ${sectorShift} unsupported`);
    }
    if (miniShift >= sectorShift) {
      throw new Error(`Compound file mini sector shift ${miniShift} invalid`);
    }
    this.sectorSize = 1 << sectorShift;
    this.miniSectorSize = 1 << miniShift;
    this.miniCutoff = this.view.getUint32(56, true);
    this.fat = this.readFat();
    this.entries = this.readDirectory(this.view.getUint32(48, true));
    const root = this.entries[0];
    if (!root || root.type !== 5) {
      throw new Error("Compound file has no root storage");
    }
    this.walk(root.child, "", /* @__PURE__ */ new Set());
  }
  sectorCount() {
    return Math.max(
      0,
      Math.floor((this.bytes.length - this.sectorSize) / this.sectorSize)
    );
  }
  sectorOffset(sector) {
    return (sector + 1) * this.sectorSize;
  }
  readFat() {
    const fatSectors = [];
    const fatCount = this.view.getUint32(44, true);
    for (let index = 0; index < 109 && fatSectors.length < fatCount; index++) {
      const sector = this.view.getUint32(76 + index * 4, true);
      if (sector === FREE_SECTOR) {
        break;
      }
      fatSectors.push(sector);
    }
    let difat = this.view.getUint32(68, true);
    const perDifat = this.sectorSize / 4 - 1;
    const seen = /* @__PURE__ */ new Set();
    while (fatSectors.length < fatCount && difat !== END_OF_CHAIN && difat !== FREE_SECTOR) {
      if (seen.has(difat) || difat >= this.sectorCount()) {
        throw new Error("Compound file DIFAT chain is invalid");
      }
      seen.add(difat);
      const base = this.sectorOffset(difat);
      for (let index = 0; index < perDifat && fatSectors.length < fatCount; index++) {
        const sector = this.view.getUint32(base + index * 4, true);
        if (sector === FREE_SECTOR) {
          break;
        }
        fatSectors.push(sector);
      }
      difat = this.view.getUint32(base + perDifat * 4, true);
    }
    const perSector = this.sectorSize / 4;
    const fat = new Uint32Array(fatSectors.length * perSector);
    fatSectors.forEach((sector, index) => {
      const base = this.sectorOffset(sector);
      if (base + this.sectorSize > this.bytes.length) {
        throw new Error("Compound file FAT sector lies past the end");
      }
      for (let at = 0; at < perSector; at++) {
        fat[index * perSector + at] = this.view.getUint32(base + at * 4, true);
      }
    });
    return fat;
  }
  /** The sector chain from `start`, bounded so a loop in the table cannot hang. */
  chain(start, table, limit) {
    const sectors = [];
    let sector = start;
    while (sector !== END_OF_CHAIN && sector !== FREE_SECTOR) {
      if (sector >= table.length || sectors.length > limit) {
        throw new Error("Compound file sector chain is invalid");
      }
      sectors.push(sector);
      sector = table[sector] ?? END_OF_CHAIN;
    }
    return sectors;
  }
  /** Bytes of a regular-sector chain, as a view when the chain is contiguous. */
  readChain(start, size) {
    if (size === 0) {
      return new Uint8Array(0);
    }
    const sectors = this.chain(start, this.fat, this.fat.length);
    const first = sectors[0];
    if (first === void 0) {
      return new Uint8Array(0);
    }
    let contiguous = true;
    for (let index = 1; index < sectors.length; index++) {
      if (sectors[index] !== first + index) {
        contiguous = false;
        break;
      }
    }
    const available = sectors.length * this.sectorSize;
    const length = Math.min(size, available);
    const begin = this.sectorOffset(first);
    if (contiguous && begin + length <= this.bytes.length) {
      return this.bytes.subarray(begin, begin + length);
    }
    const out = new Uint8Array(length);
    let written = 0;
    for (const sector of sectors) {
      if (written >= length) {
        break;
      }
      const from = this.sectorOffset(sector);
      const take = Math.min(this.sectorSize, length - written);
      if (from + take > this.bytes.length) {
        throw new Error("Compound file sector lies past the end");
      }
      out.set(this.bytes.subarray(from, from + take), written);
      written += take;
    }
    return out;
  }
  readDirectory(start) {
    const data = this.readChain(start, Number.MAX_SAFE_INTEGER);
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const entries = [];
    const major = this.view.getUint16(26, true);
    for (let at = 0; at + DIRECTORY_ENTRY <= data.length; at += DIRECTORY_ENTRY) {
      const nameBytes = Math.min(view.getUint16(at + 64, true), 64);
      let name = "";
      for (let index = 0; index + 1 < nameBytes; index += 2) {
        const unit = view.getUint16(at + index, true);
        if (unit === 0) {
          break;
        }
        name += String.fromCharCode(unit);
      }
      const low = view.getUint32(at + 120, true);
      const high = major === 3 ? 0 : view.getUint32(at + 124, true);
      entries.push({
        name,
        type: view.getUint8(at + 66),
        left: view.getUint32(at + 68, true),
        right: view.getUint32(at + 72, true),
        child: view.getUint32(at + 76, true),
        start: view.getUint32(at + 116, true),
        size: high * 4294967296 + low
      });
    }
    return entries;
  }
  walk(index, prefix, seen) {
    const pending = [index];
    while (pending.length > 0) {
      const at = pending.pop();
      if (at === void 0 || at === NO_STREAM || seen.has(at)) {
        continue;
      }
      const entry = this.entries[at];
      if (!entry) {
        continue;
      }
      seen.add(at);
      pending.push(entry.left, entry.right);
      const path = `${prefix}/${entry.name}`;
      if (entry.type === 2) {
        this.streams.set(path, at);
      } else if (entry.type === 1) {
        this.walk(entry.child, path, seen);
      }
    }
  }
  read(path) {
    const index = this.streams.get(path);
    const entry = index === void 0 ? void 0 : this.entries[index];
    if (!entry) {
      return null;
    }
    if (entry.size < this.miniCutoff) {
      return this.readMini(entry.start, entry.size);
    }
    return this.readChain(entry.start, entry.size);
  }
  readMini(start, size) {
    if (size === 0) {
      return new Uint8Array(0);
    }
    if (!this.miniFat || !this.miniStream) {
      const root = this.entries[0];
      const miniFatStart = this.view.getUint32(60, true);
      const miniFatCount = this.view.getUint32(64, true);
      const miniFatBytes = this.readChain(
        miniFatStart,
        miniFatCount * this.sectorSize
      );
      const miniView = new DataView(
        miniFatBytes.buffer,
        miniFatBytes.byteOffset,
        miniFatBytes.byteLength
      );
      const miniFat = new Uint32Array(Math.floor(miniFatBytes.length / 4));
      for (let at = 0; at < miniFat.length; at++) {
        miniFat[at] = miniView.getUint32(at * 4, true);
      }
      this.miniFat = miniFat;
      this.miniStream = root ? this.readChain(root.start, root.size) : null;
    }
    const miniStream = this.miniStream;
    if (!miniStream) {
      return new Uint8Array(0);
    }
    const sectors = this.chain(start, this.miniFat, this.miniFat.length);
    const out = new Uint8Array(
      Math.min(size, sectors.length * this.miniSectorSize)
    );
    let written = 0;
    for (const sector of sectors) {
      if (written >= out.length) {
        break;
      }
      const from = sector * this.miniSectorSize;
      const take = Math.min(this.miniSectorSize, out.length - written);
      if (from + take > miniStream.length) {
        throw new Error("Compound file mini sector lies past the mini stream");
      }
      out.set(miniStream.subarray(from, from + take), written);
      written += take;
    }
    return out;
  }
};

// src/container.ts
var Streams = class _Streams {
  cache = /* @__PURE__ */ new Map();
  file;
  constructor(file) {
    this.file = file;
  }
  static open(bytes) {
    return new _Streams(new CompoundFile(bytes));
  }
  read(path) {
    let data = this.cache.get(path);
    if (data === void 0) {
      data = this.file.read(path);
      this.cache.set(path, data);
    }
    return data;
  }
  get(suffix) {
    for (const prefix of ["/   114/", "/   214/", "/"]) {
      if (this.file.streams.has(prefix + suffix)) {
        return this.read(prefix + suffix);
      }
    }
    const tail = `/${suffix}`;
    let found = null;
    let matches = 0;
    for (const path of this.file.streams.keys()) {
      if (path.endsWith(tail)) {
        matches++;
        found = path;
      }
    }
    return matches === 1 && found !== null ? this.read(found) : null;
  }
  has(suffix) {
    for (const path of this.file.streams.keys()) {
      if (path === `/${suffix}` || path.endsWith(`/${suffix}`)) {
        return true;
      }
    }
    return false;
  }
};

// src/field-names.ts
var TASK_FIELDS = {
  0: "Work",
  1: "Baseline Work",
  2: "Actual Work",
  3: "Work Variance",
  4: "Remaining Work",
  5: "Cost",
  6: "Baseline Cost",
  7: "Actual Cost",
  8: "Fixed Cost",
  9: "Cost Variance",
  10: "Remaining Cost",
  11: "BCWP",
  12: "BCWS",
  13: "SV",
  14: "Name",
  16: "WBS",
  17: "Constraint Type",
  18: "Constraint Date",
  19: "Critical",
  20: "Leveling Delay",
  21: "Free Slack",
  22: "Total Slack",
  23: "ID",
  24: "Milestone",
  25: "Priority",
  28: "Actual Duration",
  30: "Duration Variance",
  31: "Remaining Duration",
  32: "% Complete",
  33: "% Work Complete",
  37: "Early Start",
  38: "Early Finish",
  39: "Late Start",
  40: "Late Finish",
  41: "Actual Start",
  42: "Actual Finish",
  45: "Start Variance",
  46: "Finish Variance",
  47: "Predecessors",
  48: "Successors",
  49: "Resource Names",
  50: "Resource Initials",
  86: "Unique ID",
  92: "Summary",
  93: "Created",
  205: "Indicators",
  1119: "Physical % Complete",
  1279: "Active",
  1280: "Task Mode",
  1285: "Start",
  1286: "Finish",
  1287: "Duration",
  1299: "Baseline Start",
  1300: "Baseline Finish",
  1301: "Baseline Duration"
};
var TASK_FIELD_CLASS = 2880;
function standardTaskFieldName(fieldTypeId) {
  if (fieldTypeId >>> 16 !== TASK_FIELD_CLASS) {
    return null;
  }
  const low = fieldTypeId & 65535;
  const named = TASK_FIELDS[low];
  if (named) {
    return named;
  }
  if (low >= 1302 && low <= 1331) {
    const index = Math.floor((low - 1302) / 3) + 1;
    const part = ["Start", "Finish", "Duration"][(low - 1302) % 3] ?? "";
    return `Baseline${index} ${part}`;
  }
  return null;
}

// src/timestamp.ts
var EPOCH_MS = Date.UTC(1983, 11, 31);
var DAY_MS = 864e5;
var TICK_MS = 6e3;
function mppTimestampToMs(value) {
  const word = value >>> 0;
  const days = word >>> 16;
  const ticks = word & 65535;
  if (days <= 1 || days === 65535 || ticks > 14400 && ticks !== 65535) {
    return null;
  }
  return EPOCH_MS + days * DAY_MS + (ticks === 65535 ? 0 : ticks * TICK_MS);
}
function mppTimestampToISO(value) {
  const ms = mppTimestampToMs(value);
  return ms === null ? null : new Date(ms).toISOString().slice(0, 16);
}

// src/records.ts
var TASK_FIELD_CLASS2 = 188743680;
var FIELD_MAP_KEYS = [131092, 50331668];
var MINUTES_PER_DAY = 37748765;
var METADATA_CATEGORIES = /* @__PURE__ */ new Set([11, 100]);
var TASK_FIXED_META_ENTRY = 47;
var MAX_RECORDS = 2e6;
var TaskRecord = class {
  values = /* @__PURE__ */ new Map();
  uid;
  constructor(uid) {
    this.uid = uid;
  }
  set(id, value, float = false) {
    const low = id & 65535;
    let list = this.values.get(low);
    if (list) {
      const index = list.findIndex((entry) => entry.id === id);
      if (index !== -1) {
        list.splice(index, 1);
      }
    }
    if (value === void 0) {
      return;
    }
    if (!list) {
      list = [];
      this.values.set(low, list);
    }
    list.push({ id, value, float });
  }
  /** The decoded value of the lowest full field id with this low id. */
  entry(low) {
    const list = this.values.get(low);
    if (!list || list.length === 0) {
      return void 0;
    }
    let best = list[0];
    for (const entry of list) {
      if (best && entry.id < best.id) {
        best = entry;
      }
    }
    return best;
  }
  value(low) {
    return this.entry(low)?.value;
  }
  string(low) {
    const value = this.entry(low)?.value;
    return typeof value === "string" ? value : null;
  }
  integer(low) {
    const entry = this.entry(low);
    return entry && !entry.float && typeof entry.value === "number" ? entry.value : null;
  }
  boolean(low) {
    const value = this.entry(low)?.value;
    return typeof value === "boolean" ? value : null;
  }
};
function readProps(data) {
  const out = /* @__PURE__ */ new Map();
  const view = viewOf(data);
  const count = u16At(view, 12);
  if (count === null) {
    return out;
  }
  let at = 16;
  for (let index = 0; index < count; index++) {
    const size = i32At(view, at);
    const id = u32At(view, at + 4);
    if (size === null || id === null) {
      break;
    }
    at += 12;
    if (size < 0 || at + size > data.length) {
      break;
    }
    out.set(id, data.subarray(at, at + size));
    at += size + size % 2;
  }
  return out;
}
function readFieldMap(data) {
  const view = viewOf(data);
  const out = [];
  let block = 0;
  let previous = 0;
  for (let at = 0; at + 28 <= data.length; at += 28) {
    const offset = view.getUint16(at + 4, true);
    const category = view.getUint16(at + 20, true);
    if (offset !== 65535 && !METADATA_CATEGORIES.has(category)) {
      if (offset < previous) {
        block++;
      }
      previous = offset;
    }
    out.push({
      fieldId: view.getUint32(at + 12, true),
      category,
      offset,
      block,
      mask: view.getUint32(at, true),
      size: view.getUint16(at + 22, true)
    });
  }
  return out;
}
function applicationVersion(streams) {
  const data = streams.get("CompObj");
  if (!data) {
    return null;
  }
  const view = viewOf(data);
  const length = u32At(view, 28);
  if (length === null || length === 0 || length > 4096) {
    return null;
  }
  const start = 32;
  const end = start + length;
  if (end > data.length || data[end - 1] !== 0) {
    return null;
  }
  let name = "";
  for (let at = start; at < end - 1; at++) {
    const byte = data[at] ?? 0;
    if (byte === 0 || byte > 127) {
      return null;
    }
    name += String.fromCharCode(byte);
  }
  const tail = name.startsWith("Microsoft.Project ") ? name.slice("Microsoft.Project ".length) : name.startsWith("Microsoft.Project.") ? name.slice("Microsoft.Project.".length) : null;
  if (!tail?.endsWith(".0")) {
    return null;
  }
  const digits = tail.slice(0, -2);
  return /^\d{1,5}$/.test(digits) && Number(digits) <= 65535 ? Number(digits) : null;
}
function taskFlag(version, field) {
  if (version === null || version < 14 || version > 16) {
    return null;
  }
  if (field === 1279 || field === 1280) {
    return {
      offset: 8,
      mask: version === 14 ? field === 1279 ? 4 : 8 : field === 1279 ? 64 : 128,
      block: 1
    };
  }
  const custom = field >= 72 && field <= 81 ? field - 72 : field >= 292 && field <= 301 ? field - 292 + 10 : null;
  if (custom !== null) {
    return version === 14 ? { offset: 35, mask: 1 << custom + 6, block: 0 } : {
      offset: custom < 10 ? 24 : 33,
      mask: 1 << custom % 10 + 1,
      block: 0
    };
  }
  const table = version === 14 ? {
    24: [8, 32],
    71: [9, 64],
    399: [10, 2],
    82: [10, 8],
    109: [10, 128],
    132: [11, 16],
    253: [13, 4],
    252: [13, 2]
  } : {
    24: [10, 2],
    71: [12, 2],
    82: [12, 4],
    109: [12, 128],
    132: [13, 8],
    253: [16, 4],
    252: [16, 2],
    399: [17, 32]
  };
  const bit = table[field];
  return bit ? { offset: bit[0], mask: bit[1], block: 0 } : null;
}
function isTaskText(field) {
  const low = field & 65535;
  return (field >>> 16) * 65536 === TASK_FIELD_CLASS2 && (low === 51 || low === 54 || low === 57 || low === 60 || low === 63 || low === 66 || low >= 67 && low <= 70 || low >= 317 && low <= 336);
}
function timestampAt(view, at) {
  const raw = u32At(view, at);
  return raw === null ? void 0 : mppTimestampToISO(raw);
}
function categoryValue(category, bytes) {
  const view = viewOf(bytes);
  switch (category) {
    case 2:
      return [u16At(view, 0) ?? void 0, false];
    case 3:
      return [i32At(view, 0) ?? void 0, false];
    case 5:
    case 101:
    case 102: {
      const value = f64At(view, 0);
      return [
        value !== null && Number.isFinite(value) ? value : void 0,
        true
      ];
    }
    case 8:
      return [unicode(bytes), false];
    case 19:
      return [timestampAt(view, 0), false];
    case 72:
      return [hex(bytes), false];
    default:
      return [void 0, false];
  }
}
function customValue(bytes, valueType, minutesPerDay) {
  const view = viewOf(bytes);
  switch (valueType) {
    case "string":
      return [unicode(bytes), false];
    case "boolean":
      return [bytes.length > 0 ? bytes[0] !== 0 : void 0, false];
    case "date":
      return [timestampAt(view, 0), false];
    case "duration": {
      const ticks = u32At(view, 0);
      if (ticks === null) {
        return [void 0, false];
      }
      return [
        {
          kind: "duration",
          ticks,
          days: minutesPerDay !== null && minutesPerDay > 0 ? ticks / (minutesPerDay * 10) : null
        },
        false
      ];
    }
    case "number":
      if (bytes.length === 4) {
        return [view.getInt32(0, true), false];
      }
      if (bytes.length === 8) {
        const value = view.getFloat64(0, true);
        return [Number.isFinite(value) ? value : void 0, true];
      }
      return [void 0, false];
    default:
      return [void 0, false];
  }
}
function variableValue(field, bytes, category, custom, minutesPerDay) {
  if (isTaskText(field) && bytes.length % 2 === 0) {
    return [unicode(bytes), false];
  }
  if (custom) {
    return customValue(bytes, custom.valueType, minutesPerDay);
  }
  if (category === 29) {
    return [{ kind: "opaque" }, false];
  }
  if (category !== void 0) {
    return categoryValue(category, bytes);
  }
  const view = viewOf(bytes);
  switch (field & 65535) {
    case 14:
    case 16:
    case 112:
    case 1285:
    case 1286:
    case 1287:
      return [unicode(bytes), false];
    case 43:
    case 44:
    case 1299:
    case 1300:
      return [timestampAt(view, 0), false];
    case 27:
    case 29:
    case 1288:
    case 1301:
      return [u32At(view, 0) ?? void 0, false];
    default:
      return [void 0, false];
  }
}
function variableEntries(meta, data) {
  const metaView = viewOf(meta);
  const dataView = viewOf(data);
  const count = u32At(metaView, 8);
  if (count === null || count > MAX_RECORDS) {
    return [];
  }
  const candidate = (header, modern2) => {
    const rows = [];
    let score = 0;
    for (let index = 0; index < count; index++) {
      const at = header + index * 12;
      if (at + 12 > meta.length) {
        break;
      }
      const a = metaView.getUint32(at, true);
      const b = metaView.getUint32(at + 4, true);
      const c = metaView.getUint32(at + 8, true);
      const id = (modern2 ? a : c) | 0;
      const field = modern2 ? c : b;
      const offset = modern2 ? b : a;
      if (id >= 0) {
        const length = i32At(dataView, offset);
        if (length !== null && length >= 0 && offset + 4 + length <= data.length) {
          score += (field & 65535) === 14 ? 4 : 1;
        }
      }
      rows.push({ id, field, offset });
    }
    return { score, rows };
  };
  const old = candidate(28, false);
  const modern = candidate(24, true);
  return modern.score > old.score ? modern.rows : old.rows;
}
function readTaskRecords(streams, options) {
  const { root, custom, version, wanted } = options;
  const records = /* @__PURE__ */ new Map();
  const record = (uid) => {
    let found = records.get(uid);
    if (!found) {
      found = new TaskRecord(uid);
      records.set(uid, found);
    }
    return found;
  };
  const mapBytes = FIELD_MAP_KEYS.map((key) => root.get(key)).find(
    (bytes) => bytes !== void 0
  );
  const descriptors = mapBytes ? readFieldMap(mapBytes) : [];
  const categories = /* @__PURE__ */ new Map();
  for (const descriptor of descriptors) {
    if (descriptor.offset === 65535) {
      categories.set(descriptor.fieldId & 65535, descriptor.category);
    }
  }
  const minutesProperty = root.get(MINUTES_PER_DAY);
  const minutesPerDay = minutesProperty ? u32At(viewOf(minutesProperty), 0) : null;
  const customByLow = /* @__PURE__ */ new Map();
  for (const id of [...custom.keys()].sort((a, b) => a - b)) {
    const low = id & 65535;
    const field = custom.get(id);
    if (field && !customByLow.has(low)) {
      customByLow.set(low, field);
    }
  }
  const meta = streams.get("TBkndTask/VarMeta");
  const data = streams.get("TBkndTask/Var2Data");
  if (meta && data) {
    const dataView = viewOf(data);
    for (const entry of variableEntries(meta, data)) {
      const task = record(entry.id);
      const low = entry.field & 65535;
      if (!wanted.has(low)) {
        continue;
      }
      const bytes = blobAt(data, dataView, entry.offset);
      if (!bytes) {
        continue;
      }
      const [value, float] = variableValue(
        entry.field,
        bytes,
        categories.get(low),
        custom.get(entry.field) ?? customByLow.get(low),
        minutesPerDay
      );
      task.set(entry.field, value, float);
    }
  }
  if (descriptors.length > 0) {
    readMappedFixed(streams, descriptors, version, wanted, record);
  }
  const mapped = mapBytes !== void 0;
  return {
    records,
    compatibility: mapped ? null : readCompatibilityFixed(streams),
    minutesPerDay
  };
}
function nextBoundary(sorted, offset, fallback) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = low + high >>> 1;
    if ((sorted[mid] ?? 0) <= offset) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return sorted[low] ?? fallback;
}
function sortedBoundaries(offsets, limit) {
  return [
    ...new Set(
      offsets.filter(
        (offset) => offset !== null && offset <= limit
      )
    )
  ].sort((a, b) => a - b);
}
function fixedSize(descriptor) {
  switch (descriptor.category) {
    case 2:
      return 2;
    case 3:
    case 19:
      return 4;
    case 5:
    case 101:
    case 102:
      return 8;
    case 72:
      return 16;
    default:
      return descriptor.size;
  }
}
function readMappedFixed(streams, descriptors, version, wanted, record) {
  const meta = streams.get("TBkndTask/FixedMeta");
  const data = streams.get("TBkndTask/FixedData");
  if (!meta || !data) {
    return;
  }
  const metaView = viewOf(meta);
  const dataView = viewOf(data);
  const expected = u32At(metaView, 8) ?? 0;
  if (expected > MAX_RECORDS) {
    return;
  }
  const count = Math.min(
    expected,
    Math.floor(Math.max(0, meta.length - 16) / TASK_FIXED_META_ENTRY)
  );
  const idField = descriptors.find(
    (d) => (d.fieldId & 65535) === 86 && d.block === 0 && d.offset !== 65535
  );
  if (!idField) {
    return;
  }
  const flags = descriptors.filter(
    (d) => METADATA_CATEGORIES.has(d.category) && (d.fieldId & 4294901760) >>> 0 === TASK_FIELD_CLASS2
  ).map((d) => ({ d, bit: taskFlag(version, d.fieldId & 65535) })).filter(
    (entry) => entry.bit !== null
  );
  const fields = descriptors.filter(
    (d) => d.offset !== 65535 && d.block <= 1 && !METADATA_CATEGORIES.has(d.category)
  );
  const offsets = [];
  for (let index = 0; index < count; index++) {
    offsets.push(u32At(metaView, 16 + index * TASK_FIXED_META_ENTRY + 4));
  }
  const boundaries = sortedBoundaries(offsets, data.length);
  const hasSecondData = fields.some((d) => d.block === 1);
  const hasSecond = flags.some(({ bit }) => bit.block === 1) || hasSecondData;
  const secondData = hasSecondData ? streams.get("TBkndTask/Fixed2Data") : null;
  const secondMeta = hasSecond ? streams.get("TBkndTask/Fixed2Meta") : null;
  let secondOffsets = [];
  let secondWidth = null;
  if (secondMeta) {
    const view = viewOf(secondMeta);
    const n = u32At(view, 8) ?? 0;
    const body = Math.max(0, secondMeta.length - 16);
    if (n === count && n > 0 && body % n === 0) {
      const width = body / n;
      if (width >= 8 && width <= 512) {
        secondWidth = width;
        secondOffsets = [];
        for (let index = 0; index < count; index++) {
          secondOffsets.push(u32At(view, 16 + index * width + 4));
        }
      }
    }
  }
  const secondBoundaries = secondData ? sortedBoundaries(secondOffsets, secondData.length) : [];
  const flagWidth = secondWidth !== null && secondWidth >= 92 && secondWidth <= 96 ? secondWidth : null;
  const wantedFlags = flags.filter(({ d }) => wanted.has(d.fieldId & 65535));
  const wantedFields = fields.filter((d) => wanted.has(d.fieldId & 65535));
  for (let index = 0; index < count; index++) {
    const base = 16 + index * TASK_FIXED_META_ENTRY;
    if (((u16At(metaView, base) ?? 0) & 4) !== 0) {
      continue;
    }
    const offset = u32At(metaView, base + 4);
    if (offset === null || offset >= data.length) {
      continue;
    }
    const end = Math.min(
      nextBoundary(boundaries, offset, data.length),
      data.length
    );
    const recordLength = end - offset;
    const uid = idField.offset + 4 <= recordLength ? dataView.getInt32(offset + idField.offset, true) : null;
    if (uid === null) {
      continue;
    }
    const task = record(uid);
    for (const { d, bit } of wantedFlags) {
      let source;
      let start;
      let width;
      if (bit.block === 0) {
        source = meta;
        start = base;
        width = TASK_FIXED_META_ENTRY;
      } else if (secondMeta && flagWidth !== null) {
        source = secondMeta;
        start = 16 + index * flagWidth;
        width = flagWidth;
      } else {
        continue;
      }
      const byteWidth = Math.ceil((32 - Math.clz32(bit.mask)) / 8);
      if (start + width > source.length || bit.offset + byteWidth > width) {
        continue;
      }
      let bits = 0;
      for (let at = 0; at < byteWidth; at++) {
        bits |= (source[start + bit.offset + at] ?? 0) << 8 * at;
      }
      task.set(d.fieldId, (bits & bit.mask) !== 0);
    }
    for (const d of wantedFields) {
      let block;
      if (d.block === 0) {
        block = data.subarray(offset, end);
      } else {
        const second = secondOffsets[index];
        if (second === null || second === void 0 || !secondData) {
          continue;
        }
        const secondEnd = nextBoundary(
          secondBoundaries,
          second,
          secondData.length
        );
        if (second > secondEnd || secondEnd > secondData.length) {
          continue;
        }
        block = secondData.subarray(second, secondEnd);
      }
      const size = fixedSize(d);
      const at = d.offset;
      const bytes = at + size <= block.length ? block.subarray(at, at + size) : new Uint8Array(0);
      const [value, float] = categoryValue(d.category, bytes);
      task.set(d.fieldId, value, float);
    }
  }
}
function readCompatibilityFixed(streams) {
  const out = /* @__PURE__ */ new Map();
  const meta = streams.get("TBkndTask/FixedMeta");
  const data = streams.get("TBkndTask/FixedData");
  if (!meta || !data) {
    return out;
  }
  const metaView = viewOf(meta);
  const dataView = viewOf(data);
  const count = u32At(metaView, 8) ?? 0;
  if (count > MAX_RECORDS) {
    return out;
  }
  for (let index = 0; index < count; index++) {
    const base = 16 + index * TASK_FIXED_META_ENTRY;
    if (((u16At(metaView, base) ?? 0) & 4) !== 0) {
      continue;
    }
    const offset = u32At(metaView, base + 4);
    if (offset === null) {
      break;
    }
    const next = index + 1 < count ? u32At(metaView, base + TASK_FIXED_META_ENTRY + 4) ?? data.length : data.length;
    if (next - offset < 173 || next > data.length) {
      continue;
    }
    out.set(dataView.getInt32(offset + 4, true), {
      id: dataView.getInt32(offset, true),
      start: dataView.getUint32(offset + 96, true),
      finish: dataView.getUint32(offset + 100, true),
      summary: dataView.getUint8(offset + 140) !== 0,
      level: dataView.getUint8(offset + 172)
    });
  }
  return out;
}

// src/presentation.ts
var TASK_FIELD_NAME = 188743694;
var TASK_FIELD_START = 188744965;
var TASK_FIELD_FINISH = 188744966;
var TASK_FIELD_DURATION = 188744967;
var ALIASES_PROPERTY = 71303169;
var VIEW_TABLE_NAME = 574619658;
var VIEW_CELL_STYLES = 574619660;
var VIEW_TYPE_GANTT = 1;
function readCustomFields(streams) {
  const fields = /* @__PURE__ */ new Map();
  const data = streams.get("TBkndTask/Props");
  if (!data) {
    return fields;
  }
  const block = readProps(data).get(ALIASES_PROPERTY);
  if (!block) {
    return fields;
  }
  const view = viewOf(block);
  const end = u32At(view, 0);
  if (end === null || end > block.length) {
    return fields;
  }
  const aliasCount = Math.min(u32At(view, 8) ?? 0, 1e6);
  for (let index = 0; index < aliasCount; index++) {
    const at2 = 12 + index * 8;
    if (at2 + 8 > end) {
      break;
    }
    const id = view.getUint32(at2, true);
    const offset = view.getUint32(at2 + 4, true) + 4;
    const alias = offset <= block.length ? unicode(block.subarray(offset)) : "";
    fields.set(id, { alias: alias || null, valueType: "string" });
  }
  let at = end + 4;
  for (let skip = 0; skip < 2; skip++) {
    const length = u32At(view, at);
    if (length === null || at + 4 + length > block.length) {
      return fields;
    }
    at += 4 + length;
  }
  const typeCount = Math.min(u32At(view, at) ?? 0, 1e6);
  at += 8;
  for (let index = 0; index < typeCount; index++) {
    const entry = at + index * 88;
    const id = u32At(view, entry);
    const kind = u16At(view, entry + 12);
    if (id === null || kind === null) {
      break;
    }
    const field = fields.get(id) ?? { alias: null, valueType: "string" };
    field.valueType = customType(kind);
    fields.set(id, field);
  }
  return fields;
}
function customType(kind) {
  switch (kind) {
    case 0:
    case 7:
      return "string";
    case 1:
    case 3:
    case 6:
      return "date";
    case 2:
      return "duration";
    case 4:
      return "boolean";
    case 5:
      return "number";
    default:
      return "unknown";
  }
}
function ordinal(id, ranges) {
  let first = 1;
  for (const [start, count, step] of ranges) {
    for (let index = 0; index < count; index++) {
      if (id === start + index * step) {
        return first + index;
      }
    }
    first += count;
  }
  return null;
}
var CUSTOM_RANGES = {
  string: [
    "Text",
    [
      [51, 6, 3],
      [67, 4, 1],
      [317, 20, 1]
    ]
  ],
  number: [
    "Number",
    [
      [87, 5, 1],
      [302, 15, 1]
    ]
  ],
  boolean: [
    "Flag",
    [
      [72, 10, 1],
      [292, 10, 1]
    ]
  ],
  date: ["Date", [[265, 10, 1]]],
  duration: [
    "Duration",
    [
      [103, 3, 1],
      [275, 7, 1]
    ]
  ]
};
function defaultFieldLabel(fieldTypeId, valueType) {
  const low = fieldTypeId & 65535;
  const standard = standardTaskFieldName(fieldTypeId);
  if (standard) {
    return standard;
  }
  const range = CUSTOM_RANGES[valueType];
  const index = range ? ordinal(low, range[1]) : null;
  return range && index !== null ? `${range[0]}${index}` : `Field ${low}`;
}
var TABLE_VALUE_TYPES = /* @__PURE__ */ new Set([
  "string",
  "number",
  "boolean",
  "date",
  "duration"
]);
function column(id, label, kind, fieldTypeId, valueType, width) {
  const out = { id, label, kind, fieldTypeId };
  if (TABLE_VALUE_TYPES.has(valueType)) {
    out.valueType = valueType;
  }
  if (width !== null) {
    out.width = width;
  }
  return out;
}
function defaultColumns() {
  return [
    column("name", "Name", "name", TASK_FIELD_NAME, "string", 46),
    column(
      "duration",
      "Duration",
      "duration",
      TASK_FIELD_DURATION,
      "duration",
      13
    ),
    column("start", "Start", "start", TASK_FIELD_START, "date", 13),
    column("finish", "Finish", "finish", TASK_FIELD_FINISH, "date", 13)
  ];
}
function varMeta12(meta) {
  const view = viewOf(meta);
  const out = /* @__PURE__ */ new Map();
  const count = u32At(view, 8) ?? 0;
  const rows = Math.min(count, Math.floor(Math.max(0, meta.length - 24) / 12));
  for (let index = 0; index < rows; index++) {
    const at = 24 + index * 12;
    out.set(
      `${view.getInt32(at, true)}:${view.getUint16(at + 8, true)}`,
      view.getUint32(at + 4, true)
    );
  }
  return out;
}
function color(view, at) {
  if (at + 4 > view.byteLength || view.getUint8(at + 3) !== 0) {
    return null;
  }
  let out = "#";
  for (let index = 0; index < 3; index++) {
    out += view.getUint8(at + index).toString(16).padStart(2, "0");
  }
  return out;
}
function readPresentation(streams, custom) {
  let viewProps = /* @__PURE__ */ new Map();
  const viewMeta = streams.get("CV_iew/FixedMeta");
  const viewData = streams.get("CV_iew/FixedData");
  const viewVarMeta = streams.get("CV_iew/VarMeta");
  const viewVarData = streams.get("CV_iew/Var2Data");
  if (viewMeta && viewData && viewVarMeta && viewVarData) {
    const metaView = viewOf(viewMeta);
    const dataView = viewOf(viewData);
    let selected = null;
    const count = Math.floor(Math.max(0, viewMeta.length - 16) / 10);
    for (let index = 0; index < count; index++) {
      const offset = metaView.getUint16(16 + index * 10 + 4, true);
      if (offset + 138 > viewData.length) {
        continue;
      }
      if (dataView.getUint16(offset + 112, true) !== VIEW_TYPE_GANTT) {
        continue;
      }
      const id = dataView.getInt32(offset, true);
      const name = unicode(viewData.subarray(offset + 4, offset + 100));
      if (selected === null) {
        selected = id;
      }
      if (dataView.getUint16(offset + 110, true) === 0 && name.toLowerCase().includes("gantt chart")) {
        selected = id;
        break;
      }
    }
    if (selected !== null) {
      const at = varMeta12(viewVarMeta).get(`${selected}:6`);
      const blob = at === void 0 ? null : blobAt(viewVarData, viewOf(viewVarData), at);
      if (blob) {
        viewProps = readProps(blob);
      }
    }
  }
  const tableNameBytes = viewProps.get(VIEW_TABLE_NAME);
  const tableName = tableNameBytes ? unicode(tableNameBytes) : null;
  let columns = defaultColumns();
  const tableMeta = streams.get("CTable/FixedMeta");
  const tableData = streams.get("CTable/FixedData");
  const tableVarMeta = streams.get("CTable/VarMeta");
  const tableVarData = streams.get("CTable/Var2Data");
  if (tableMeta && tableData && tableVarMeta && tableVarData) {
    const metaView = viewOf(tableMeta);
    const dataView = viewOf(tableData);
    const lookup = varMeta12(tableVarMeta);
    const count = Math.floor(Math.max(0, tableMeta.length - 16) / 10);
    for (let index = 0; index < count; index++) {
      const offset = u32At(metaView, 16 + index * 10 + 4);
      if (offset === null || offset + 110 > tableData.length) {
        continue;
      }
      const id = dataView.getInt32(offset, true);
      const name = unicode(tableData.subarray(offset + 4, offset + 100));
      if (tableName !== null && tableName !== name) {
        continue;
      }
      const at = lookup.get(`${id}:6`);
      const blob = at === void 0 ? null : blobAt(tableVarData, viewOf(tableVarData), at);
      if (!blob) {
        continue;
      }
      const blobView = viewOf(blob);
      const columnCount = (u16At(blobView, 4) ?? -1) + 1;
      const found = [];
      for (let n = 0; n < columnCount; n++) {
        const base = 12 + n * 115;
        if (base + 115 > blob.length) {
          break;
        }
        const field = blobView.getUint32(base, true);
        const width = blobView.getUint8(base + 4);
        const explicit = unicode(blob.subarray(base + 13, base + 115));
        found.push(tableColumn(field, explicit, width, custom));
      }
      if (found.length > 0) {
        columns = found;
      }
      break;
    }
  }
  const seen = /* @__PURE__ */ new Set();
  columns = columns.filter((c) => {
    if (seen.has(c.id)) {
      return false;
    }
    seen.add(c.id);
    return true;
  });
  const styles = /* @__PURE__ */ new Map();
  const styleBlob = viewProps.get(VIEW_CELL_STYLES);
  if (styleBlob) {
    const columnByField = /* @__PURE__ */ new Map();
    for (const c of columns) {
      if (c.fieldTypeId !== void 0 && !columnByField.has(c.fieldTypeId)) {
        columnByField.set(c.fieldTypeId, c.id);
      }
    }
    const view = viewOf(styleBlob);
    for (let at = 0; at + 44 <= styleBlob.length; at += 44) {
      const task = view.getInt32(at, true);
      const columnId = columnByField.get(view.getUint32(at + 4, true));
      if (columnId === void 0) {
        continue;
      }
      const flags = view.getUint8(at + 11);
      const changed = view.getUint16(at + 40, true);
      const style = {};
      if (changed & 1) style.bold = (flags & 1) !== 0;
      if (changed & 4) style.italic = (flags & 2) !== 0;
      if (changed & 2) style.underline = (flags & 4) !== 0;
      if (changed & 256) style.strikethrough = (flags & 8) !== 0;
      if (changed & 8) style.textColor = color(view, at + 12);
      if (changed & 64) style.backgroundColor = color(view, at + 24);
      if (Object.keys(style).length === 0) {
        continue;
      }
      let taskStyles = styles.get(task);
      if (!taskStyles) {
        taskStyles = {};
        styles.set(task, taskStyles);
      }
      taskStyles[columnId] = style;
    }
  }
  return { columns, styles };
}
function tableColumn(field, explicit, width, custom) {
  switch (field) {
    case TASK_FIELD_NAME:
      return column("name", explicit || "Name", "name", field, "string", width);
    case TASK_FIELD_DURATION:
      return column(
        "duration",
        explicit || "Duration",
        "duration",
        field,
        "duration",
        width
      );
    case TASK_FIELD_START:
      return column(
        "start",
        explicit || "Start",
        "start",
        field,
        "date",
        width
      );
    case TASK_FIELD_FINISH:
      return column(
        "finish",
        explicit || "Finish",
        "finish",
        field,
        "date",
        width
      );
  }
  const customField = custom.get(field);
  const valueType = customField ? customField.valueType : isTaskText(field) ? "string" : "unknown";
  const label = explicit || customField?.alias || defaultFieldLabel(field, valueType);
  return column(`custom:${field}`, label, "custom", field, valueType, width);
}

// src/relations.ts
var LINK_TYPES = ["FF", "FS", "SF", "SS"];
var MAX_RECORDS2 = 2e6;
function readLinks(streams, taskIds) {
  const meta = streams.get("TBkndCons/FixedMeta");
  const data = streams.get("TBkndCons/FixedData");
  const links = [];
  if (!meta || !data) {
    return links;
  }
  const metaView = viewOf(meta);
  const dataView = viewOf(data);
  const count = u32At(metaView, 8) ?? 0;
  if (count === 0 || count > MAX_RECORDS2) {
    return links;
  }
  const native = meta.length >= 16 + count * 10;
  for (let index = 0; index < count; index++) {
    let predecessor;
    let successor;
    let kind;
    if (native) {
      const entry = 16 + index * 10;
      if (u16At(metaView, entry) !== 0) {
        continue;
      }
      const offset = u32At(metaView, entry + 4);
      if (offset === null || offset + 20 > data.length) {
        continue;
      }
      predecessor = dataView.getInt32(offset + 4, true);
      successor = dataView.getInt32(offset + 8, true);
      kind = dataView.getUint16(offset + 12, true);
    } else {
      const offset = index * 12;
      if (offset + 12 > data.length) {
        continue;
      }
      successor = dataView.getInt32(offset, true);
      predecessor = dataView.getInt32(offset + 4, true);
      kind = dataView.getUint32(offset + 8, true);
    }
    const type = LINK_TYPES[kind];
    if (type === void 0 || predecessor === successor || !taskIds.has(predecessor) || !taskIds.has(successor)) {
      continue;
    }
    links.push({ successor, predecessor, type });
  }
  return links;
}

// src/workdays.ts
var ISO_MINUTE_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
function getWorkingDurationDays(startDate, finishDate, isMilestone) {
  if (isMilestone) {
    return 0;
  }
  if (!ISO_MINUTE_UTC_PATTERN.test(startDate) || !ISO_MINUTE_UTC_PATTERN.test(finishDate)) {
    return 0;
  }
  const start = /* @__PURE__ */ new Date(`${startDate}:00Z`);
  const finish = /* @__PURE__ */ new Date(`${finishDate}:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(finish.getTime())) {
    return 0;
  }
  const current = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
  );
  const finishDay = Date.UTC(
    finish.getUTCFullYear(),
    finish.getUTCMonth(),
    finish.getUTCDate()
  );
  let count = 0;
  while (current.getTime() <= finishDay) {
    const dayOfWeek = current.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      count++;
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return count;
}

// src/parse-mpp.ts
var PROJECT_TITLE = 37748744;
var MINUTES_PER_DAY2 = 37748765;
var PROTECTION_FLAG = 893386752;
var PROTECTION_METADATA = 893386756;
var FIELD = {
  name: 14,
  row: 23,
  milestone: 24,
  duration: 29,
  actualStart: 41,
  actualFinish: 42,
  remainingDuration: 31,
  percentComplete: 32,
  physicalPercentComplete: 1119,
  start: 35,
  finish: 36,
  baselineStart: 43,
  baselineFinish: 44,
  uniqueId: 86,
  summary: 92,
  parent: 160,
  outlineLevel: 249,
  taskMode: 1280,
  start2010: 1283,
  finish2010: 1284,
  manualDuration: 1288,
  baselineStart2010: 1299,
  baselineFinish2010: 1300
};
function addWorkingDays(startISO, workDays) {
  const date = /* @__PURE__ */ new Date(`${startISO}:00Z`);
  let remaining = Math.max(1, Math.ceil(workDays));
  while (remaining > 1) {
    date.setUTCDate(date.getUTCDate() + 1);
    const dayOfWeek = date.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      remaining--;
    }
  }
  date.setUTCHours(17, 0, 0, 0);
  return date.toISOString().slice(0, 16);
}
function computeHierarchy(tasks) {
  const stack = [];
  for (const task of tasks) {
    while (stack.length > 0 && (stack[stack.length - 1]?.level ?? -1) >= task.level) {
      stack.pop();
    }
    task.parentId = stack[stack.length - 1]?.id ?? null;
    if (task.isSummary) {
      stack.push({ id: task.id, level: task.level });
    }
  }
}
function tableValue(value) {
  if (value === void 0) {
    return void 0;
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value.kind === "duration") {
    return value.days ?? value.ticks / 4800;
  }
  return void 0;
}
function storedTask(record, compatibility, minutesPerDay, customColumns) {
  const fallback = compatibility?.get(record.uid);
  const fallbackDate = (value) => value === void 0 ? null : mppTimestampToISO(value);
  const remaining = record.integer(FIELD.remainingDuration);
  const duration = record.integer(FIELD.duration);
  const scheduledDays = duration === null ? null : duration / (minutesPerDay * 10);
  const manual = record.boolean(FIELD.taskMode) === true ? record.integer(FIELD.manualDuration) : null;
  const durationDays = manual === null ? scheduledDays : manual / (minutesPerDay * 10);
  const level = record.integer(FIELD.outlineLevel);
  const parent = record.integer(FIELD.parent);
  const tableValues = /* @__PURE__ */ new Map();
  for (const column2 of customColumns) {
    const value = tableValue(record.value(column2.low));
    if (value !== void 0) {
      tableValues.set(column2.id, value);
    }
  }
  return {
    uid: record.uid,
    row: record.integer(FIELD.row) ?? fallback?.id ?? null,
    name: record.string(FIELD.name),
    level: level !== null && level >= 0 && level <= 65535 ? level : fallback?.level ?? null,
    parent: parent !== null && parent >= 0 ? parent : null,
    summary: record.boolean(FIELD.summary) ?? fallback?.summary ?? null,
    milestone: record.boolean(FIELD.milestone) ?? (scheduledDays === null ? null : scheduledDays === 0),
    start: record.string(FIELD.start2010) ?? record.string(FIELD.start) ?? fallbackDate(fallback?.start),
    finish: record.string(FIELD.finish2010) ?? record.string(FIELD.finish) ?? fallbackDate(fallback?.finish),
    baselineStart: record.string(FIELD.baselineStart2010) ?? record.string(FIELD.baselineStart),
    baselineFinish: record.string(FIELD.baselineFinish2010) ?? record.string(FIELD.baselineFinish),
    progress: {
      actualStart: record.string(FIELD.actualStart),
      actualFinish: record.string(FIELD.actualFinish),
      remainingDurationDays: remaining === null ? null : remaining / (minutesPerDay * 10),
      percentComplete: record.integer(FIELD.percentComplete),
      physicalPercentComplete: record.integer(FIELD.physicalPercentComplete)
    },
    durationDays,
    scheduledDays,
    predecessors: [],
    tableValues
  };
}
function checkReadable(streams, root) {
  if (streams.has("EncryptedPackage")) {
    throw new Error("Encrypted MPP package requires a password");
  }
  const flag = root.get(PROTECTION_FLAG)?.[0] ?? 0;
  if ((flag & 1) !== 0 && root.has(PROTECTION_METADATA)) {
    throw new Error("Encrypted MPP requires a read password");
  }
}
function toBytes(buffer) {
  return buffer instanceof Uint8Array ? buffer : ArrayBuffer.isView(buffer) ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) : new Uint8Array(buffer);
}
async function parseMPP(buffer) {
  return parseMPPSync(buffer);
}
function parseMPPSync(buffer) {
  const streams = Streams.open(toBytes(buffer));
  const props14 = streams.get("Props14");
  if (!props14) {
    const version2 = streams.has("Props12") ? "MPP12" : streams.has("Props9") ? "MPP9" : "unrecognised compound file";
    throw new Error(
      `Not a valid MPP file (missing Props14 stream): ${version2}; Project 2010 or later is required`
    );
  }
  const root = readProps(props14);
  checkReadable(streams, root);
  const props = streams.get("Props");
  if (props) {
    for (const [id, value] of readProps(props)) {
      root.set(id, value);
    }
  }
  const version = applicationVersion(streams);
  const custom = readCustomFields(streams);
  const { columns, styles } = readPresentation(streams, custom);
  const customColumns = columns.filter((c) => c.kind === "custom" && c.fieldTypeId !== void 0).map((c) => ({ id: c.id, low: (c.fieldTypeId ?? 0) & 65535 }));
  const wanted = /* @__PURE__ */ new Set([
    ...Object.values(FIELD),
    ...customColumns.map((c) => c.low)
  ]);
  const { records, compatibility } = readTaskRecords(streams, {
    root,
    custom,
    version,
    wanted
  });
  if (records.size === 0 && !streams.has("TBkndTask/VarMeta")) {
    throw new Error("Missing task data streams (TBkndTask/VarMeta)");
  }
  const minutesProperty = root.get(MINUTES_PER_DAY2);
  const minutesPerDay = (minutesProperty ? u32At(viewOf(minutesProperty), 0) : null) || 480;
  const all = [...records.values()].sort((a, b) => a.uid - b.uid).map(
    (record) => storedTask(record, compatibility, minutesPerDay, customColumns)
  );
  all.sort(
    (a, b) => (a.row ?? 2147483647) - (b.row ?? 2147483647) || a.uid - b.uid
  );
  const parents = new Set(all.map((t) => t.parent).filter((p) => p !== null));
  for (const task of all) {
    if (task.summary === null && parents.has(task.uid)) {
      task.summary = true;
    }
  }
  const stack = [];
  for (const task of all) {
    if (task.level === null) {
      continue;
    }
    while (stack.length > 0 && (stack[stack.length - 1]?.level ?? -1) >= task.level) {
      stack.pop();
    }
    if (task.parent === null) {
      task.parent = stack[stack.length - 1]?.uid ?? null;
    }
    if (task.summary === true) {
      stack.push({ uid: task.uid, level: task.level });
    }
  }
  const byUid = new Map(all.map((t) => [t.uid, t]));
  for (const link of readLinks(streams, new Set(byUid.keys()))) {
    byUid.get(link.successor)?.predecessors.push({ taskId: link.predecessor, type: link.type });
  }
  const name = all[0]?.name ?? (root.get(PROJECT_TITLE) ? unicode(root.get(PROJECT_TITLE) ?? new Uint8Array(0)) : null) ?? "Project";
  const listed = all.filter(
    (t) => t.name !== null && t.name !== "" || t.start !== null || t.finish !== null
  ).sort((a, b) => {
    const ar = a.row === null ? 1 : 0;
    const br = b.row === null ? 1 : 0;
    return ar - br || (a.row ?? 0) - (b.row ?? 0) || a.uid - b.uid;
  });
  const holders = /* @__PURE__ */ new Set();
  for (const task of listed) {
    if (task.parent !== null && task.parent !== task.uid) {
      holders.add(task.parent);
    }
  }
  const summaries = new Set(
    listed.filter((t) => t.summary === true || holders.has(t.uid)).map((t) => t.uid)
  );
  const dated = (t) => {
    const start = t.start ?? t.baselineStart;
    const finish = t.finish ?? t.baselineFinish;
    if (start !== null && finish !== null) return [start, finish];
    const one = start ?? finish;
    return one === null ? null : [one, one];
  };
  const shownTasks = [];
  let undated = 0;
  for (const task of listed) {
    if (task.row === 0) {
      continue;
    }
    if (dated(task) === null) {
      undated++;
    } else {
      shownTasks.push(task);
    }
  }
  const shown = new Set(shownTasks.map((t) => t.uid));
  const tasks = shownTasks.map((t) => {
    const [startDate, finishDate] = dated(t) ?? ["", ""];
    const isSummary = summaries.has(t.uid);
    const seen = /* @__PURE__ */ new Set();
    const predecessors = t.predecessors.filter((p) => {
      const key = `${p.taskId}:${p.type}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const task = {
      id: t.uid,
      name: t.name ?? "",
      level: t.level ?? 1,
      startDate,
      finishDate,
      ...t.progress,
      durationDays: t.durationDays ?? 0,
      baselineStartDate: t.baselineStart,
      baselineFinishDate: t.baselineFinish,
      isSummary,
      isMilestone: t.milestone === true || t.scheduledDays === 0 && !isSummary,
      parentId: t.parent !== null && t.parent !== t.uid && shown.has(t.parent) ? t.parent : null,
      predecessors
    };
    if (t.tableValues.size > 0) {
      task.tableValues = Object.fromEntries(t.tableValues);
    }
    const cellStyles = styles.get(
      t.uid
    );
    if (cellStyles && Object.keys(cellStyles).length > 0) {
      task.tableCellStyles = cellStyles;
    }
    return task;
  });
  const earliest = (values) => values.reduce(
    (min, v) => v !== null && (min === null || v < min) ? v : min,
    null
  );
  const latest = (values) => values.reduce(
    (max, v) => v !== null && (max === null || v > max) ? v : max,
    null
  );
  const project = {
    name,
    startDate: earliest(tasks.map((t) => t.startDate)) ?? "",
    finishDate: latest(tasks.map((t) => t.finishDate)) ?? "",
    baselineStartDate: earliest(tasks.map((t) => t.baselineStartDate ?? null)),
    baselineFinishDate: latest(tasks.map((t) => t.baselineFinishDate ?? null)),
    taskListColumns: columns,
    tasks
  };
  if (undated > 0) {
    project.undatedTasks = undated;
  }
  return project;
}
export {
  addWorkingDays,
  computeHierarchy,
  getWorkingDurationDays,
  mppTimestampToISO,
  parseMPP,
  parseMPPSync
};
