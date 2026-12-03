"""Trace the execution of a restricted Python program inside a local teaching Worker."""

import ast
import builtins
from collections import deque
import dis
import io
import json
import math
import operator
import sys
from itertools import islice
from types import BuiltinFunctionType, FunctionType, MethodType, ModuleType

FILENAME = "<code-alive>"
MAX_BYTES = 10 * 1024 * 1024
MAX_EVENTS = 10_000
MAX_OUTPUT_BYTES = 64 * 1024
MAX_INPUT_BYTES = 64 * 1024
MAX_SOURCE_BYTES = 64 * 1024
BATCH_SIZE = 20
MAX_DEPTH = 6
MAX_OBJECTS = 96
MAX_IDENTITIES = 4096
MAX_ITEMS = 72
MAX_NAMES = 48
MAX_FRAMES = 32
MAX_STRING = 512

SAFE_MODULES = frozenset(("math", "collections", "functools", "itertools", "heapq", "bisect", "string"))
SAFE_BUILTINS = """
    abs all any ascii bin bool bytearray bytes callable chr classmethod complex dict divmod
    enumerate filter float format frozenset hash hex int isinstance issubclass iter len list map
    max min next object oct ord pow property range repr reversed round set slice sorted staticmethod
    str sum super tuple type zip __build_class__ Exception ArithmeticError AssertionError
    AttributeError EOFError IndexError KeyError LookupError NameError NotImplementedError
    OverflowError RuntimeError StopIteration TypeError UnboundLocalError ValueError ZeroDivisionError
""".split()
ALLOWED_METHODS = frozenset((
    "__init__", "__repr__", "__str__", "__iter__", "__next__", "__len__",
    "__getitem__", "__setitem__", "__delitem__", "__contains__", "__bool__",
    "__eq__", "__ne__", "__lt__", "__le__", "__gt__", "__ge__", "__hash__",
    "__add__", "__sub__", "__mul__", "__enter__", "__exit__",
))
HIDDEN_NAMES = frozenset(("__name__", "__builtins__"))
IGNORED_VALUES = (FunctionType, MethodType, BuiltinFunctionType, ModuleType, type)
ASSIGNMENT_NODES = (ast.Assign, ast.AnnAssign, ast.AugAssign, ast.NamedExpr, ast.Delete)
OPERATORS = {
    "Eq": ("==", operator.eq), "NotEq": ("!=", operator.ne),
    "Lt": ("<", operator.lt), "LtE": ("<=", operator.le),
    "Gt": (">", operator.gt), "GtE": (">=", operator.ge),
    "In": ("in", lambda left, right: operator.contains(right, left)),
    "NotIn": ("not in", lambda left, right: not operator.contains(right, left)),
    "Is": ("is", operator.is_), "IsNot": ("is not", operator.is_not),
}


class LimitReached(BaseException):
    def __init__(self, kind, message, line):
        super().__init__(message)
        self.kind = kind
        self.line = line


class UnsupportedCode(Exception):
    def __init__(self, message, line):
        super().__init__(message)
        self.line = line


def restricted_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level or name not in SAFE_MODULES:
        raise ImportError(f"教学执行环境不允许导入 {name}。")
    if any(member.startswith("_") for member in (fromlist or ())):
        raise ImportError("只允许导入模块公开成员。")
    return builtins.__import__(name, globals, locals, fromlist, level)


def hidden(name):
    return name in HIDDEN_NAMES or name.startswith("_ca_")


def validate(tree):
    for node in ast.walk(tree):
        line = getattr(node, "lineno", 0)
        if isinstance(node, ast.Attribute) and node.attr.startswith("_"):
            raise UnsupportedCode("教学执行环境仅允许访问公开对象属性。", line)
        if isinstance(node, ast.Name) and (node.id.startswith("__") or node.id.startswith("_ca_")):
            raise UnsupportedCode("教学执行环境保留双下划线名称和 _ca_ 前缀。", line)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.arg)):
            name = node.arg if isinstance(node, ast.arg) else node.name
            method = isinstance(node, ast.FunctionDef) and name in ALLOWED_METHODS
            if name.startswith("_ca_") or (name.startswith("__") and not method):
                raise UnsupportedCode("此名称由 Python 运行环境保留。", line)
        if isinstance(node, ast.ExceptHandler) and node.name and node.name.startswith(("_ca_", "__")):
            raise UnsupportedCode("此名称由 Python 运行环境保留。", line)
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            names = [item.name for item in node.names] if isinstance(node, ast.Import) else [node.module]
            if any(name not in SAFE_MODULES for name in names) or getattr(node, "level", 0):
                raise UnsupportedCode("可导入 math、collections、functools、itertools、heapq、bisect、string。", line)
            if any(item.name.startswith("_") or item.name == "*" or
                   (item.asname or "").startswith(("_ca_", "__")) for item in node.names):
                raise UnsupportedCode("请使用公开模块成员并显式写出导入名称。", line)


def integer_index(node):
    if isinstance(node, ast.Name):
        return True
    if isinstance(node, ast.Constant):
        return type(node.value) is int
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        return integer_index(node.operand)
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub)):
        return integer_index(node.left) and integer_index(node.right)
    return False


def simple_slot(node, context):
    return (
        isinstance(node, ast.Subscript) and isinstance(node.ctx, context)
        and isinstance(node.value, ast.Name) and integer_index(node.slice)
    )


def slot_key(node):
    return node.value.id, ast.dump(node.slice)


def swap_candidate(node):
    if not isinstance(node, ast.Assign) or len(node.targets) != 1:
        return False
    target = node.targets[0]
    if not isinstance(target, (ast.Tuple, ast.List)) or not isinstance(node.value, (ast.Tuple, ast.List)):
        return False
    lhs, rhs = target.elts, node.value.elts
    if len(lhs) != 2 or len(rhs) != 2:
        return False
    if not all(simple_slot(part, ast.Store) for part in lhs):
        return False
    if not all(simple_slot(part, ast.Load) for part in rhs):
        return False
    return lhs[0].value.id == lhs[1].value.id and list(map(slot_key, lhs)) == list(map(slot_key, reversed(rhs)))


def indexed_operands(value):
    if isinstance(value, ast.BinOp) and isinstance(value.op, ast.Add):
        left, right = indexed_operands(value.left), indexed_operands(value.right)
        return [*left, *right] if left and right else []
    return [value] if isinstance(value, ast.Subscript) else []


class ObserveExpressions(ast.NodeTransformer):
    def __init__(self):
        self.total_sites = {}
        self.print_operands = set()
        self.site_count = 0

    @staticmethod
    def helper(name, original, *args):
        return ast.copy_location(ast.Call(func=ast.Name(id=name, ctx=ast.Load()), args=list(args), keywords=[]), original)

    def total(self, expr):
        operands = indexed_operands(expr) if isinstance(expr, ast.BinOp) else []
        summation = (isinstance(expr, ast.Call) and isinstance(expr.func, ast.Name) and expr.func.id == "sum"
                     and len(expr.args) == 1 and not expr.keywords)
        if summation:
            collection = expr.args[0]
            if isinstance(collection, (ast.GeneratorExp, ast.ListComp)) and isinstance(collection.elt, ast.Subscript):
                operands = [collection.elt]
            elif isinstance(collection, (ast.List, ast.Tuple)) and all(isinstance(item, ast.Subscript) for item in collection.elts):
                operands = collection.elts
        if not operands:
            return None, self.visit(expr)
        self.site_count += 1
        site = ast.Constant(self.site_count)
        for operand in operands:
            self.total_sites[id(operand)] = site.value
        evaluated = self.visit(expr)
        if summation:
            return site, self.helper("_ca_sum_indexed", expr, evaluated.func,
                                     self.helper("_ca_begin_total", expr, site), *evaluated.args)
        return site, self.helper("_ca_end_total", expr, self.helper("_ca_begin_total", expr, site), evaluated)

    def store(self, node, target):
        if not isinstance(target, ast.Subscript) or isinstance(target.slice, (ast.Slice, ast.Tuple)):
            return self.generic_visit(node)
        site, node.value = self.total(node.value)
        target.value = self.visit(target.value)
        target.slice = self.visit(target.slice)
        if site is not None:
            target.value = self.helper("_ca_total_target", target, site, target.value)
            target.slice = self.helper("_ca_total_key", target, site, target.slice)
        return node

    def visit_Assign(self, node):
        return self.store(node, node.targets[0]) if len(node.targets) == 1 else self.generic_visit(node)

    def visit_AnnAssign(self, node):
        if node.value is not None and isinstance(node.target, ast.Subscript) and not isinstance(node.target.slice, (ast.Slice, ast.Tuple)):
            node.annotation = self.visit(node.annotation)
            return self.store(node, node.target)
        return self.generic_visit(node)

    def visit_Call(self, node):
        if (isinstance(node.func, ast.Name) and node.func.id == "print" and len(node.args) == 1
                and isinstance(node.args[0], ast.Subscript)):
            self.print_operands.add(id(node.args[0]))
        if (isinstance(node.func, ast.Attribute) and node.func.attr == "append"
                and len(node.args) == 1 and not node.keywords and not isinstance(node.args[0], ast.Starred)):
            site, value = self.total(node.args[0])
            method = self.visit(node.func)
            if site is not None:
                return self.helper("_ca_append_total", node, site, method, value)
            node.func, node.args = method, [value]
            return node
        return self.generic_visit(node)

    def visit_Compare(self, node):
        if len(node.ops) != 1:
            return self.generic_visit(node)
        operands = [node.left, node.comparators[0]]
        slots = [isinstance(operand, ast.Subscript) and isinstance(operand.ctx, ast.Load) for operand in operands]
        evaluated = [self.visit(operand) for operand in operands]
        for expression, is_slot in zip(evaluated, slots):
            if is_slot:
                expression.args.append(ast.Constant(True))
        helper = ast.Name(id="_ca_compare", ctx=ast.Load())
        op = ast.Constant(type(node.ops[0]).__name__)
        return ast.copy_location(
            ast.Call(func=helper, args=[*evaluated, op, *(ast.Constant(slot) for slot in slots)], keywords=[]), node,
        )

    def visit_Subscript(self, node):
        self.generic_visit(node)
        if not isinstance(node.ctx, ast.Load):
            return node
        helper = ast.Name(id="_ca_access", ctx=ast.Load())
        metadata = []
        if id(node) in self.total_sites:
            metadata.append(ast.keyword(arg="total_site", value=ast.Constant(self.total_sites[id(node)])))
        if id(node) in self.print_operands:
            metadata.append(ast.keyword(arg="print_operand", value=ast.Constant(True)))
        return ast.copy_location(ast.Call(func=helper, args=[node.value, self.slice_expression(node.slice)], keywords=metadata), node)

    def slice_expression(self, node):
        if isinstance(node, ast.Slice):
            bounds = [node.lower, node.upper, node.step]
            return ast.copy_location(ast.Call(
                func=ast.Name(id="_ca_slice", ctx=ast.Load()),
                args=[bound if bound is not None else ast.Constant(None) for bound in bounds],
                keywords=[],
            ), node)
        if isinstance(node, ast.Tuple):
            node.elts = [self.slice_expression(item) for item in node.elts]
        return node


def tagged(kind, display):
    return {"type": kind, "display": display}


def short(text, length=MAX_STRING):
    return text[:length] + ("…" if len(text) > length else "")


def value_key(value):
    return type(value).__name__, json.dumps(value, separators=(",", ":"), ensure_ascii=True)


class Snapshot:
    def __init__(self, trace):
        self.trace = trace
        self.objects = {}

    def value(self, obj, depth=0):
        kind = type(obj)
        if obj is None or kind is bool:
            return obj
        if kind is int:
            if abs(obj) <= 2 ** 53 - 1:
                return obj
            display = str(obj) if obj.bit_length() < 1000 else f"<{obj.bit_length()} 位整数>"
            return tagged("int", display)
        if kind is float:
            return obj if math.isfinite(obj) else tagged("float", str(obj))
        if kind is str:
            return obj if len(obj) <= MAX_STRING else tagged("str", short(obj))
        if kind is bytes or kind is complex or kind is range or kind is slice:
            display = repr(obj[:MAX_STRING]) if kind is bytes else repr(obj)
            return tagged(kind.__name__, short(display))
        if isinstance(obj, IGNORED_VALUES):
            return tagged(kind.__name__, f"<{kind.__name__}>")
        if depth >= MAX_DEPTH:
            return tagged(kind.__name__, "已达到快照深度")
        known = self.trace.identities.get(id(obj))
        if known and known[1] in self.objects:
            return {"ref": known[1]}
        if len(self.objects) >= MAX_OBJECTS:
            return tagged(kind.__name__, "已达到快照对象数量")
        identity = self.trace.identity(obj)
        if identity is None:
            return tagged(kind.__name__, "已达到运行对象数量")
        record = {"id": identity, "type": kind.__name__}
        self.objects[identity] = record
        self.populate(record, obj, depth)
        return {"ref": identity}

    def populate(self, record, obj, depth):
        kind = type(obj)
        identity = record["id"]
        if kind in (list, tuple, set, frozenset, deque, bytearray):
            values = [self.value(item, depth + 1) for item in islice(obj, MAX_ITEMS)]
            record["items"] = self.trace.items(identity, values)
            if len(obj) > MAX_ITEMS:
                record["truncated"] = True
            return
        if isinstance(obj, dict):
            entries = list(islice(dict.items(obj), MAX_ITEMS))
            keys = [self.value(key, depth + 1) for key, _ in entries]
            values = [self.value(value, depth + 1) for _, value in entries]
            record["items"] = self.trace.items(identity, values, keys)
            if dict.__len__(obj) > MAX_ITEMS:
                record["truncated"] = True
            return
        try:
            attrs = object.__getattribute__(obj, "__dict__")
        except AttributeError:
            return
        if type(attrs) is dict:
            record["attrs"] = self.namespace(attrs, depth + 1)
            if len(attrs) > MAX_NAMES:
                record["truncated"] = True

    def namespace(self, namespace, depth=0):
        visible = ((key, value) for key, value in namespace.items()
                   if not hidden(key) and not isinstance(value, IGNORED_VALUES))
        return {key: self.value(value, depth) for key, value in islice(visible, MAX_NAMES)}


class PendingLine:
    def __init__(self, event):
        self.event = event
        self.reads = []
        self.exception = False


class Trace:
    def __init__(self, source, input_text, send_batch):
        self.source = source
        self.analysis = None
        self.stdin = io.StringIO(input_text.replace("\r\n", "\n").replace("\r", "\n"))
        self.stdout = ""
        self.stdout_bytes = 0
        self.send_batch = send_batch
        self.batch = []
        self.count = 0
        self.size = 0
        self.frames = []
        self.frame_ids = {}
        self.pending = {}
        self.identities = {}
        self.members = {}
        self.item_count = 0
        self.assignment_lines = set()
        self.swap_lines = {}
        self.totals = {}
        self.last_line = 0
        self.last_index_error = None
        self.globals = {
            "__name__": "__main__",
            "__builtins__": {
                **{name: getattr(builtins, name) for name in SAFE_BUILTINS},
                "__import__": restricted_import,
                "input": self.read_input,
                "print": self.print_output,
            },
            "_ca_compare": self.compare,
            "_ca_access": self.access,
            "_ca_slice": slice,
            "_ca_begin_total": self.begin_total,
            "_ca_end_total": self.end_total,
            "_ca_sum_indexed": self.sum_indexed,
            "_ca_total_target": self.total_target,
            "_ca_total_key": self.total_key,
            "_ca_append_total": self.append_total,
        }

    def identity(self, obj):
        marker = id(obj)
        if marker not in self.identities:
            if len(self.identities) >= MAX_IDENTITIES:
                return None
            self.identities[marker] = (obj, f"o{len(self.identities) + 1}")
        return self.identities[marker][1]

    def items(self, identity, values, keys=None):
        prior_keys, prior_ids = self.members.get(identity, ([], []))
        signatures = [value_key(value) for value in (values if keys is None else keys)]
        matched = [None] * len(values)
        leftovers = {}
        for index, (key, member) in enumerate(zip(prior_keys, prior_ids)):
            if index < len(signatures) and signatures[index] == key:
                matched[index] = member
            else:
                leftovers.setdefault(key, deque()).append(member)
        for index, signature in enumerate(signatures):
            if matched[index] is not None:
                continue
            if leftovers.get(signature):
                matched[index] = leftovers[signature].popleft()
            else:
                self.item_count += 1
                matched[index] = f"e{self.item_count}"
        self.members[identity] = (signatures, matched)
        if keys is None:
            return [{"id": member, "value": value} for member, value in zip(matched, values)]
        return [{"id": member, "key": key, "value": value}
                for member, key, value in zip(matched, keys, values)]

    def frame_id(self, frame):
        marker = id(frame)
        if marker not in self.frame_ids:
            self.frame_ids[marker] = (frame, f"f{len(self.frame_ids) + 1}")
        return self.frame_ids[marker][1]

    def snapshot(self, frame=None, extra=None):
        capture = Snapshot(self)
        visible = capture.namespace(self.globals)
        frames = [
            {"id": self.frame_id(active), "name": active.f_code.co_name, "line": active.f_lineno,
             "locals": visible if active.f_locals is self.globals else capture.namespace(active.f_locals)}
            for active in self.frames[-MAX_FRAMES:]
        ]
        if frame is not None and frames and self.frame_id(frame) == frames[-1]["id"]:
            frames[-1]["line"] = self.last_line
        detail_values = {key: capture.value(value) for key, value in (extra or {}).items()}
        return {
            "globals": visible, "frames": frames, "objects": capture.objects, "stdout": self.stdout,
        }, detail_values

    def flush(self):
        if self.batch:
            self.send_batch("[" + ",".join(self.batch) + "]")
            self.batch = []

    def emit(self, kind, line, description, frame=None, detail=None, state=None, extra=None):
        if self.count >= MAX_EVENTS:
            raise LimitReached("StepLimit", "达到 10,000 个轨迹事件的限制。请减少循环次数或测试数据。", line)
        if state is None:
            state, captured = self.snapshot(frame, extra)
            if captured:
                detail = {**(detail or {}), **captured}
        event = {
            "step": self.count, "line": line, "file": FILENAME,
            "type": kind, "scope": "<module>" if frame is None else frame.f_code.co_name,
            "state": state, "description": description,
        }
        if frame is not None:
            event["frameId"] = self.frame_id(frame)
        if detail is not None:
            event["detail"] = detail
        serialized = json.dumps(event, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
        self.size += len(serialized) + 1
        if self.size > MAX_BYTES:
            raise LimitReached("TraceLimit", "轨迹超过 10 MB。请缩小数组或减少循环次数。", line)
        self.count += 1
        self.batch.append(serialized)
        if len(self.batch) >= BATCH_SIZE or kind in ("program_start", "exception"):
            self.flush()
        return event

    def stack_position(self, frame):
        return frame.f_lineno if frame and frame.f_lineno > 0 else self.last_line

    def print_output(self, *values, sep=" ", end="\n", file=None, flush=False):
        if file is not None:
            raise ValueError("只能向演示控制台输出。")
        frame = sys._getframe(1)
        position = self.stack_position(frame)
        previous = len(self.stdout)
        try:
            builtins.print(*values, sep=sep, end=end, file=self, flush=False)
        finally:
            if len(self.stdout) != previous:
                pending = self.pending.get(id(frame))
                self.emit("stdout", position, "向控制台写入输出。", frame,
                          {"value": short(self.stdout[previous:]), "observed": True,
                           **({"beforeStep": pending.event["step"]} if pending else {})})

    def write(self, value):
        encoded = value.encode("utf-8", errors="replace")
        available = MAX_OUTPUT_BYTES - self.stdout_bytes
        if len(encoded) > available:
            self.stdout += encoded[:available].decode("utf-8", errors="ignore")
            self.stdout_bytes = MAX_OUTPUT_BYTES
            raise LimitReached("OutputLimit", "输出已达到 64 KB。请减少输出次数或缩短输出内容。", self.last_line)
        self.stdout += value
        self.stdout_bytes += len(encoded)

    def read_input(self, prompt=""):
        frame = sys._getframe(1)
        position = self.stack_position(frame)
        if prompt != "":
            old = len(self.stdout)
            self.write(str(prompt))
            self.emit("stdout", position, "向控制台写入输入提示。", frame,
                      {"value": short(self.stdout[old:]), "observed": True})
        line = self.stdin.readline()
        if not line:
            raise EOFError("程序需要继续读取 input()，请补充测试输入。")
        line = line.removesuffix("\n")
        self.emit("input", position, "从测试输入读取一行。", frame, extra={"value": line})
        return line

    def compare(self, left, right, operation, left_slot, right_slot):
        frame = sys._getframe(1)
        position = self.stack_position(frame)
        symbol, compare = OPERATORS[operation]
        detail = {"operator": symbol, "observed": True}
        left, left_id, left_indices = left if left_slot else (left, None, None)
        right, right_id, right_indices = right if right_slot else (right, None, None)
        result = compare(left, right)
        if left_id is not None and left_id == right_id and left_indices and right_indices:
            detail.update(objectId=left_id, indices=[*left_indices, *right_indices])
        self.emit("comparison", position, f"实际执行 {symbol} 比较。", frame, detail,
                  extra={"before": left, "after": right, "value": result})
        return result

    def begin_total(self, site):
        token = (id(sys._getframe(1)), site)
        self.totals[token] = {"reads": []}
        return token

    def end_total(self, token, result):
        if (total := self.totals.get(token)) is not None:
            total["value"] = result
        return result

    def sum_indexed(self, function, token, source):
        result = function(source)
        if function is builtins.sum:
            return self.end_total(token, result)
        self.totals.pop(token, None)
        return result

    def total_target(self, site, target):
        total = self.totals.get((id(sys._getframe(1)), site))
        if total is not None and type(target) in (list, dict):
            total["target"] = target
        return target

    def total_key(self, site, key):
        total = self.totals.get((id(sys._getframe(1)), site))
        if total is not None and type(key) is int:
            total["key"] = key
        return key

    def append_total(self, site, method, value):
        total = self.totals.get((id(sys._getframe(1)), site))
        if total is not None and type(method) is BuiltinFunctionType and type(method.__self__) is list:
            total["target"] = method.__self__
            total["key"] = len(method.__self__)
        return method(value)

    def access(self, obj, index, slot_detail=False, *, total_site=None, print_operand=False):
        frame = sys._getframe(1)
        position = self.stack_position(frame)
        try:
            value = obj[index]
        except IndexError as error:
            if type(obj) in (list, tuple, deque, str, bytes, bytearray) and type(index) in (int, bool):
                self.last_index_error = (error, int(index), len(obj))
            raise
        detail = {"observed": True}
        if type(obj) in (list, tuple, dict, deque, str, bytes, bytearray):
            if type(obj) not in (str, bytes):
                identity = self.identity(obj)
                if identity is not None:
                    detail["objectId"] = identity
            if type(index) in (int, bool) and type(obj) is not dict:
                slot = int(index)
                slot = slot + len(obj) if slot < 0 else slot
                detail["indices"] = [slot]
                pending = self.pending.get(id(frame))
                if type(obj) is list and pending and len(pending.reads) < 3:
                    pending.reads.append((id(obj), slot))
        summary = "读取下标对应的元素。" if type(index) is not slice else "读取切片范围。"
        pending = self.pending.get(id(frame))
        if print_operand and pending:
            detail.update(printOperand=True, beforeStep=pending.event["step"])
        event = self.emit("access", position, summary, frame, detail, extra={"key": index, "value": value})
        if total_site is not None:
            for owner in reversed(self.frames):
                total = self.totals.get((id(owner), total_site))
                if total is not None:
                    if len(total["reads"]) <= MAX_ITEMS:
                        total["reads"].append(event["step"])
                    break
        return (value, detail.get("objectId"), detail.get("indices")) if slot_detail else value

    def completed_totals(self, frame, pending, after):
        for token, total in list(self.totals.items()):
            if token[0] != id(frame) or "value" not in total or "key" not in total:
                continue
            del self.totals[token]
            target, key, value, reads = total.get("target"), total["key"], total["value"], total["reads"]
            if pending.exception or not (0 < len(reads) <= MAX_ITEMS) or type(value) is not int or not 0 <= value < 2**53:
                continue
            known = self.identities.get(id(target))
            if not known:
                continue
            identity = known[1]
            table = after["objects"].get(identity, {})
            if table.get("truncated"):
                continue
            items = table.get("items", [])
            if type(target) is list:
                key = key+len(items) if key<0 else key
                cell = items[key] if 0 <= key < len(items) else None
            else:
                cell = next((item for item in items if type(item.get("key")) is int and item["key"] == key), None)
            if cell is not None and type(cell["value"]) is int and cell["value"] == value:
                self.emit("recurrence", pending.event["line"], "观察到读取若干来源后的累加写入。", frame,
                          {"objectId": identity, "key": key, "value": value, "operandSteps": reads,
                           "beforeStep": pending.event["step"], "observed": True}, after)

    def verified_swap(self, pending, before, after):
        reads = pending.reads
        names = self.swap_lines.get(pending.event["line"])
        if names is None or len(reads) != 2:
            return None
        for state in (before, after):
            locals_ = state["frames"][-1]["locals"] if state["frames"] else {}
            if any(type(locals_.get(name, state["globals"].get(name))) is not int for name in names):
                return None
        (address, right), (other, left) = reads
        if address != other or left == right:
            return None
        known = self.identities.get(address)
        if known is None:
            return None
        identity = known[1]
        previous = before["objects"].get(identity, {})
        current = after["objects"].get(identity, {})
        old = previous.get("items", [])
        new = current.get("items", [])
        if max(left, right) >= len(old) or len(old) != len(new):
            return None
        expected = [item["value"] for item in old]
        expected[left], expected[right] = expected[right], expected[left]
        if [value_key(value) for value in expected] != [value_key(item["value"]) for item in new]:
            return None
        stable_ids = [item["id"] for item in old]
        stable_ids[left], stable_ids[right] = stable_ids[right], stable_ids[left]
        for item, stable_id in zip(new, stable_ids):
            item["id"] = stable_id
        keys, _ = self.members[identity]
        self.members[identity] = (keys, stable_ids)
        return {"objectId": identity, "indices": [left, right], "observed": True}

    def namespace_changes(self, old, new):
        for name in dict.fromkeys((*old, *new)):
            if name not in old:
                yield "variable_create", f"创建变量 {name}。", {"name": name, "after": new[name]}
            elif name not in new:
                yield "variable_update", f"删除变量 {name}。", {"name": name, "before": old[name]}
            elif value_key(old[name]) != value_key(new[name]):
                yield "variable_update", f"更新变量 {name}。", {
                    "name": name, "before": old[name], "after": new[name],
                }

    def complete_line(self, frame):
        pending = self.pending.pop(id(frame), None)
        if pending is None:
            return
        before_event = pending.event
        before = before_event["state"]
        line = before_event["line"]
        self.last_line = line
        after, _ = self.snapshot(frame)
        swap = None if pending.exception else self.verified_swap(pending, before, after)
        summary = f"第 {line} 行因异常中断，保留当时状态。" if pending.exception else f"第 {line} 行执行结束。"
        origin = {"beforeStep": before_event["step"]}
        self.emit("line_after", line, summary, frame, origin, after)
        self.completed_totals(frame, pending, after)
        changes = list(self.namespace_changes(before["globals"], after["globals"]))
        if frame.f_locals is not self.globals:
            old_frame = next((item for item in before["frames"] if item["id"] == self.frame_id(frame)), None)
            new_frame = next((item for item in after["frames"] if item["id"] == self.frame_id(frame)), None)
            if old_frame and new_frame:
                changes.extend(self.namespace_changes(old_frame["locals"], new_frame["locals"]))
        for identity, current in after["objects"].items():
            old = before["objects"].get(identity)
            if old is None or old == current:
                continue
            kind = "list_update" if current["type"] in ("list", "tuple", "deque", "bytearray") else "variable_update"
            label = "序列内容发生变化。" if kind == "list_update" else "对象成员发生变化。"
            detail = {"objectId": identity}
            if kind == "list_update":
                earlier, later = old.get("items", []), current.get("items", [])
                detail["indices"] = [i for i, item in enumerate(later) if i >= len(earlier) or earlier[i] != item]
                if not old.get("truncated") and not current.get("truncated") and len(earlier) != len(later):
                    label = f"序列长度从 {len(earlier)} 变为 {len(later)}。"
            changes.append((kind, label, detail))
        if changes and line in self.assignment_lines and not pending.exception:
            self.emit("assignment", line, "该行的赋值或删除语句改变了可见状态。", frame,
                      {**origin, "observed": True}, after)
        for kind, label, detail in changes:
            self.emit(kind, line, label, frame, {**origin, **detail, "observed": True}, after)
        if swap is not None:
            self.emit("swap", line, "交换同一列表中两个单元的位置。", frame,
                      {**origin, **swap}, after)

    def tracer(self, frame, event, arg):
        if frame.f_code.co_filename != FILENAME:
            return None
        marker = id(frame)
        if event == "call":
            self.frames.append(frame)
            self.last_line = self.stack_position(frame)
            if frame.f_code.co_name != "<module>":
                name = frame.f_code.co_name
                self.emit("function_call", self.last_line, f"进入 {name}。", frame, {"name": name})
        elif event == "line":
            self.complete_line(frame)
            self.last_line = frame.f_lineno
            before_event = self.emit("line_before", self.last_line, f"即将执行第 {self.last_line} 行。", frame)
            self.pending[marker] = PendingLine(before_event)
        elif event == "exception":
            kind, error, _ = arg
            self.last_line = self.stack_position(frame)
            if marker in self.pending:
                self.pending[marker].exception = True
            if kind is not StopIteration:
                self.emit("exception", self.last_line, f"第 {self.last_line} 行抛出 {kind.__name__}。",
                          frame, {"name": kind.__name__, "message": exception_message(error)})
        elif event == "return":
            pending = self.pending.get(marker)
            failed = pending is not None and pending.exception
            self.complete_line(frame)
            self.last_line = self.stack_position(frame)
            if frame.f_code.co_name != "<module>" and not failed:
                name = frame.f_code.co_name
                opcode = dis.opname[frame.f_code.co_code[frame.f_lasti]]
                kind = "暂停并产出" if opcode.startswith("YIELD") else "返回"
                self.emit("function_return", self.last_line, f"{name} {kind}一个值。",
                          frame, {"name": name, "message": kind}, extra={"value": arg})
            self.frames.pop()
            self.totals = {token: total for token, total in self.totals.items() if token[0] != marker}
        return self.tracer

    def compile(self):
        tree = ast.parse(self.source, filename=FILENAME, mode="exec")
        validate(tree)
        nodes = list(ast.walk(tree))
        self.analysis = {
            "loops": any(isinstance(node, (ast.For, ast.While, ast.comprehension)) for node in nodes),
            "comparisons": any(isinstance(node, ast.Compare) for node in nodes),
            "subscriptWrites": any(isinstance(node, ast.Subscript) and isinstance(node.ctx, ast.Store) for node in nodes),
            "moduloCollections": sorted({
                node.right.args[0].id for node in nodes
                if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mod)
                and isinstance(node.right, ast.Call) and isinstance(node.right.func, ast.Name)
                and node.right.func.id == "len" and len(node.right.args) == 1
                and isinstance(node.right.args[0], ast.Name)
            })[:64],
            "recursion": any(
                any(isinstance(child, ast.Call) and isinstance(child.func, ast.Name) and child.func.id == node.name
                    for child in ast.walk(node))
                for node in nodes if isinstance(node, ast.FunctionDef)
            ),
        }
        for node in nodes:
            if isinstance(node, ASSIGNMENT_NODES):
                self.assignment_lines.add(node.lineno)
            if swap_candidate(node):
                self.swap_lines[node.lineno] = {
                    part.id for target in node.targets[0].elts
                    for part in ast.walk(target.slice) if isinstance(part, ast.Name)
                }
        transformed = ObserveExpressions().visit(tree)
        return compile(ast.fix_missing_locations(transformed), FILENAME, "exec")

    def run(self):
        status = "success"
        error = None
        previous_tracer = sys.gettrace()
        try:
            self.emit("program_start", 0, "开始执行 Python 程序。")
            code = self.compile()
            sys.settrace(self.tracer)
            exec(code, self.globals)
        except BaseException as exception:
            status = "error"
            error = error_info(exception)
            if self.last_index_error and self.last_index_error[0] is exception:
                _, index, length = self.last_index_error
                error["hint"] = (
                    f"访问下标 {index} 时序列长度为 {length}。有效下标为 {-length} 至 {length - 1}。"
                    if length else f"访问下标 {index} 时序列为空。"
                )
        finally:
            sys.settrace(previous_tracer)
        if error is not None and error["type"] in ("SyntaxError", "IndentationError", "UnsupportedCode"):
            try:
                self.emit("exception", error["line"], error["message"], detail={
                    "name": error["type"], "message": error["message"],
                })
            except LimitReached:
                pass
        self.frames.clear()
        try:
            self.emit("program_end", 0, "程序执行完毕。" if status == "success" else "程序因错误结束。")
        except LimitReached as exception:
            if error is None:
                status = "error"
                error = error_info(exception)
        self.flush()
        result = {"status": status, "stdout": self.stdout}
        if self.analysis is not None:
            result["analysis"] = self.analysis
        if error is not None:
            result["error"] = error
        return result


def exception_message(exception):
    if not type(exception).__module__ == "builtins" and not isinstance(
            exception, (LimitReached, UnsupportedCode)):
        return "程序抛出了自定义异常。"
    try:
        return short(str(exception), 1200)
    except BaseException:
        return "无法取得异常详情。"


def error_info(exception):
    kind = type(exception).__name__
    line = 0
    if isinstance(exception, SyntaxError):
        line = exception.lineno or 0
    elif isinstance(exception, (LimitReached, UnsupportedCode)):
        line = exception.line
    else:
        traceback = exception.__traceback__
        while traceback:
            if traceback.tb_frame.f_code.co_filename == FILENAME:
                line = traceback.tb_lineno
            traceback = traceback.tb_next
    if isinstance(exception, LimitReached):
        kind = exception.kind
    return {"type": kind, "message": exception_message(exception), "line": line}


def run_serialized(source, input_text, send_batch):
    """Return terminal metadata and stream immutable event batches as JSON."""
    for key, value, limit in (("Source", source, MAX_SOURCE_BYTES), ("Input", input_text, MAX_INPUT_BYTES)):
        if len(value.encode("utf-8", errors="replace")) > limit:
            error = {"type": key + "Limit", "message": "源代码和测试输入分别限制为 64 KB。", "line": 0}
            return json.dumps({"status": "error", "stdout": "", "error": error})
    result = Trace(source, input_text, send_batch).run()
    return json.dumps(result, ensure_ascii=True)
