import { assert, record, safeParts } from "../../shared/errors";
import type { Data } from "../../shared/types";
import type { Dump } from "./types";
export function isDump(value: unknown): value is Dump {
  return (
    !!value &&
    typeof value === "object" &&
    Object.hasOwn(value, "value") &&
    ("type" in value || "isArray" in value || "readonly" in value)
  );
}
export function atDump(root: unknown, path: string): Dump {
  let current: unknown = root;
  for (const part of safeParts(path)) {
    if (isDump(current)) {
      current = current.value;
    }
    assert(
      current !== null && typeof current === "object" && Object.hasOwn(current, part),
      "PROPERTY_NOT_FOUND",
      "Unknown inspector property",
      { path },
    );
    current = (current as Data)[part];
  }
  assert(
    isDump(current),
    "PROPERTY_NOT_EDITABLE",
    "Property has no writable inspector description",
    { path },
  );
  return current as Dump;
}
export function plain(value: unknown): unknown {
  if (isDump(value)) {
    return plain(value.value);
  }
  if (Array.isArray(value)) {
    return value.map(plain);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Data).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}
export function encode(template: Dump, value: unknown): Dump {
  assert(
    isDump(template),
    "PROPERTY_NOT_EDITABLE",
    "Property has no writable inspector description",
  );
  assert(!template.readonly, "READ_ONLY_PROPERTY", "Inspector property is read-only");
  const result: Dump = {
    type: template.type,
    value,
    ...(template.isArray ? { isArray: true } : {}),
  };
  if (template.isArray) {
    assert(Array.isArray(value), "TYPE_MISMATCH", "Expected array");
    const items = value as unknown[],
      old = Array.isArray(template.value) ? template.value : [];
    result.value = items.map((v, i) =>
      encode(
        isDump(old[i]) ? old[i] : template.elementTypeData || { type: template.type, value: null },
        v,
      ),
    );
    return result;
  }
  const type = template.type || "";
  const fields: Record<string, string[]> = {
    "cc.Vec2": ["x", "y"],
    "cc.Vec3": ["x", "y", "z"],
    "cc.Vec4": ["x", "y", "z", "w"],
    "cc.Quat": ["x", "y", "z", "w"],
    "cc.Color": ["r", "g", "b", "a"],
    "cc.Size": ["width", "height"],
    "cc.Rect": ["x", "y", "width", "height"],
  };
  if (fields[type]) {
    const input = record(value),
      keys = fields[type],
      original = record(
        template.value && typeof template.value === "object" && !Array.isArray(template.value)
          ? template.value
          : {},
      ),
      out = { ...original };
    for (const key of Object.keys(input)) {
      assert(keys.includes(key), "PROPERTY_NOT_FOUND", "Unknown value-type field", {
        type,
        field: key,
      });
    }
    for (const key of keys) {
      const previous = original[key];
      const next = Object.hasOwn(input, key) ? input[key] : plain(previous);
      assert(
        typeof next === "number" && Number.isFinite(next),
        "TYPE_MISMATCH",
        "Expected finite value-type field",
        { type, field: key },
      );
      if (type === "cc.Color") {
        assert(
          Number.isInteger(next) && (next as number) >= 0 && (next as number) <= 255,
          "OUT_OF_RANGE",
          "Color channel must be an integer in 0..255",
          { field: key },
        );
      }
      out[key] = isDump(previous) ? encode(previous, next) : next;
    }
    return { ...result, value: out };
  }
  if (template.value !== null && typeof template.value === "object") {
    assert(
      value === null || (typeof value === "object" && !Array.isArray(value)),
      "TYPE_MISMATCH",
      "Expected object property value",
      { type },
    );
  }
  if (["String", "string"].includes(type)) {
    assert(typeof value === "string", "TYPE_MISMATCH", "Expected string");
  }
  if (["Boolean", "boolean"].includes(type)) {
    assert(typeof value === "boolean", "TYPE_MISMATCH", "Expected boolean");
  }
  if (["Number", "number", "Integer", "Float", "Enum", "BitMask"].includes(type)) {
    assert(
      typeof value === "number" && Number.isFinite(value),
      "TYPE_MISMATCH",
      "Expected finite number",
    );
    const num = value as number;
    if (type === "Integer") {
      assert(Number.isInteger(num), "TYPE_MISMATCH", "Expected integer");
    }
    if (template.enumList) {
      assert(
        template.enumList.some((x) => x.value === value),
        "INVALID_ENUM",
        "Value is not in enum",
      );
    }
    if (typeof template.min === "number") {
      assert(num >= template.min, "OUT_OF_RANGE", "Below property minimum");
    }
    if (typeof template.max === "number") {
      assert(num <= template.max, "OUT_OF_RANGE", "Above property maximum");
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const input = record(value);
    for (const key of Object.keys(input)) {
      safeParts(key);
    }
    if (Object.hasOwn(input, "uuid")) {
      assert(
        !template.value || Object.hasOwn(record(template.value), "uuid"),
        "TYPE_MISMATCH",
        "Property is not a reference",
        { type },
      );
      assert(typeof input.uuid === "string", "TYPE_MISMATCH", "Reference UUID must be a string");
      result.value = { uuid: input.uuid };
    } else if (template.value && typeof template.value === "object") {
      const original = record(template.value),
        out = { ...original };
      for (const [key, val] of Object.entries(input)) {
        assert(Object.hasOwn(original, key), "PROPERTY_NOT_FOUND", "Unknown object field", {
          field: key,
        });
        const old = original[key];
        if (isDump(old)) {
          out[key] = encode(old, val);
        } else if (old && typeof old === "object" && !Array.isArray(old)) {
          out[key] = plain(encode({ type: "Object", value: old }, val));
        } else {
          assert(
            old == null || typeof old === typeof val,
            "TYPE_MISMATCH",
            "Object field type mismatch",
            { field: key },
          );
          assert(
            !Array.isArray(old) || Array.isArray(val),
            "TYPE_MISMATCH",
            "Expected object field array",
            { field: key },
          );
          if (typeof val === "number") {
            assert(Number.isFinite(val), "TYPE_MISMATCH", "Expected finite object field", {
              field: key,
            });
          }
          out[key] = val;
        }
      }
      result.value = out;
    }
  }
  if (value === null) {
    const old = plain(template);
    assert(
      old === null || (old && typeof old === "object" && Object.hasOwn(old, "uuid")),
      "TYPE_MISMATCH",
      "Only nullable/reference properties accept null",
    );
    result.value =
      old && typeof old === "object" && Object.hasOwn(old, "uuid") ? { uuid: "" } : null;
  }
  return result;
}
export function describe(dump: Dump): Data {
  return Object.fromEntries(
    ["type", "readonly", "isArray", "enumList", "min", "max", "step", "visible", "elementTypeData"]
      .filter((k) => Object.hasOwn(dump, k))
      .map((k) => [k, dump[k]]),
  );
}
