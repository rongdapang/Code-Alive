"""Validate the same fixed SceneSchema document used in the browser."""
import json
import re
from pathlib import Path

_SCHEMA = json.loads(
    (Path(__file__).resolve().parents[2] / "frontend/src/composition/scene.schema.json").read_text(encoding="utf-8")
)
_LAYOUTS = {
    "sequence": {"row", "column", "tiles"}, "grid": {"matrix"}, "graph": {"network"},
    "plane": {"coordinates"}, "ring": {"circle"}, "hierarchy": {"tree"}, "resource": {"bars"},
    "timeline": {"time"}, "state": {"cards"},
}


def _equal(left, right):
    return (type(left) is type(right) or type(left) in (int, float) and type(right) in (int, float)) and left == right


def _check(value, rule):
    if "$ref" in rule:
        return _check(value, _SCHEMA["$defs"][rule["$ref"][8:]])
    if "const" in rule and not _equal(value, rule["const"]):
        return False
    if "enum" in rule and not any(_equal(value, item) for item in rule["enum"]):
        return False
    kind = rule.get("type")
    if kind == "object":
        properties = rule["properties"]
        return (isinstance(value, dict) and set(rule["required"]).issubset(value)
                and all(key in properties and _check(item, properties[key]) for key, item in value.items()))
    if kind == "array":
        return (isinstance(value, list) and rule["minItems"] <= len(value) <= rule["maxItems"]
                and all(_check(item, rule["items"]) for item in value))
    if kind == "string":
        return (isinstance(value, str) and rule["minLength"] <= len(value) <= rule["maxLength"]
                and ("pattern" not in rule or re.fullmatch(rule["pattern"], value) is not None))
    if kind == "integer":
        return type(value) in (int, float) and rule["minimum"] <= value <= rule["maximum"] and int(value) == value
    if kind == "boolean":
        return type(value) is bool
    return True


def validate_scene(value):
    if not _check(value, _SCHEMA):
        raise ValueError("场景配置包含无效或未支持的字段。")
    if len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) > 14_000:
        raise ValueError("场景配置超过 14 KB。")
    ids = set()
    for part in value["components"]:
        if part["id"] in ids or part["layout"] not in _LAYOUTS[part["type"]]:
            raise ValueError("场景组件标识重复或布局与类型不匹配。")
        ids.add(part["id"])
        identity = part["identity"]
        rules = part.get("rules", [])
        if identity["by"] == "field" and "field" not in identity or len({rule["when"] for rule in rules}) != len(rules):
            raise ValueError("场景身份字段缺失或行为规则重复。")
