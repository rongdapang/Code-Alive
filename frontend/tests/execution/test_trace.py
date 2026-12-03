import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
PATH = ROOT / "frontend/src/execution/runtime.py"
spec = importlib.util.spec_from_file_location("runtime", PATH)
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)


def execute(code, input_text=""):
    batches = []
    result = json.loads(runtime.run_serialized(code, input_text, batches.append))
    events = [event for batch in batches for event in json.loads(batch)]
    return result, events


class TraceTests(unittest.TestCase):
    def test_line_before_after_uses_original_line(self):
        result, events = execute("custom = 3\ncustom += 2\nprint(custom)")
        self.assertEqual(result["stdout"], "5\n")
        pair = [e for e in events if e["line"] == 2 and e["type"] in {"line_before", "line_after"}]
        self.assertEqual([e["state"]["globals"]["custom"] for e in pair], [3, 5])
        self.assertEqual(pair[1]["detail"]["beforeStep"], pair[0]["step"])

    def test_comparison_and_swap_move_duplicate_value_ids(self):
        source = "values = [7,7,2]\nj = 1\nif values[j] > values[j + 1]:\n    values[j], values[j + 1] = values[j + 1], values[j]\nprint(values)"
        result, events = execute(source)
        self.assertEqual(result["stdout"], "[7, 2, 7]\n")
        comparison = next(e for e in events if e["type"] == "comparison")
        swap = next(e for e in events if e["type"] == "swap")
        self.assertEqual(comparison["detail"]["indices"], [1, 2])
        self.assertEqual(swap["line"], 4)
        ref = swap["detail"]["objectId"]
        before = events[swap["detail"]["beforeStep"]]["state"]["objects"][ref]["items"]
        after = swap["state"]["objects"][ref]["items"]
        self.assertNotEqual(before[0]["id"], before[1]["id"])
        self.assertEqual([row["id"] for row in after], [before[i]["id"] for i in [0, 2, 1]])

    def test_nested_loops_inputs_branches_dict_and_output_history(self):
        source = "rows=int(input())\nwords=input()\ntally={}\nfor i in range(rows):\n    for word in words:\n        if word in tally:\n            tally[word]+=1\n        else:\n            tally[word]=1\n    print(i)\nprint(tally)"
        result, events = execute(source, "2\nba\n")
        self.assertEqual(result["stdout"], "0\n1\n{'b': 2, 'a': 2}\n")
        self.assertEqual([e["detail"]["value"] for e in events if e["type"] == "input"], ["2", "ba"])
        self.assertEqual([e["state"]["stdout"] for e in events if e["type"] == "stdout"],
                         ["0\n", "0\n1\n", result["stdout"]])
        second, _ = execute(source, "1\na\n")
        self.assertEqual(second["stdout"], "0\n{'a': 1}\n")
        self.assertGreater(sum(e["line"] == 6 and e["type"] == "line_before" for e in events), 1)

    def test_object_identity_shared_and_cyclic(self):
        source = "class Packet:\n    def __init__(self):\n        self.next = None\nobj=Packet()\nalias=obj\nobj.next=obj\nobj.data = [[3], {'x': 1}]"
        result, events = execute(source)
        self.assertEqual(result["status"], "success")
        state = events[-1]["state"]
        ref = state["globals"]["obj"]
        self.assertEqual(ref, state["globals"]["alias"])
        self.assertEqual(ref, state["objects"][ref["ref"]]["attrs"]["next"])
        self.assertIn("data", state["objects"][ref["ref"]]["attrs"])

    def test_recursion_stack_and_returns(self):
        result, events = execute("def strange(n):\n    return 1 if n==0 else n*strange(n-1)\nprint(strange(4))")
        self.assertEqual(result["stdout"], "24\n")
        returns = [e for e in events if e["type"] == "function_return"]
        self.assertEqual([e["detail"]["value"] for e in returns], [1, 1, 2, 6, 24])
        self.assertGreater(max(len(e["state"]["frames"]) for e in events), 4)

    def test_additive_writes_keep_actual_read_slots_and_values(self):
        program = (
            "gaps = list(map(int, input().split()))\n"
            "counts = {0: 1}\n"
            "for stage in range(1, 7):\n"
            "    counts[stage] = sum(\n"
            "        counts[stage-gap] for gap in gaps if gap <= stage\n"
            "    )\n"
            "print(counts[6])\n"
        )
        for inputs, output, origins in [("1 3", 6, [5, 3]), ("1 2 3", 24, [5, 4, 3])]:
            with self.subTest(inputs=inputs):
                result, events = execute(program, inputs)
                self.assertEqual(result["stdout"], f"{output}\n")
                write = [event for event in events if event["type"] == "recurrence"][-1]
                detail = write["detail"]
                self.assertEqual((detail["key"], detail["value"]), (6, output))
                operands = [events[step] for step in detail["operandSteps"]]
                self.assertEqual([event["detail"]["key"] for event in operands], origins)
                self.assertTrue(all(event["detail"]["objectId"] == detail["objectId"] for event in operands))
                self.assertEqual(sum(event["detail"]["value"] for event in operands), output)
                printed = next(event for event in events if event["type"] == "stdout")
                self.assertTrue(any(event["detail"].get("printOperand") and event["detail"]["beforeStep"] == printed["detail"]["beforeStep"]
                                    for event in events if event["type"] == "access"))

    def test_additive_capture_preserves_append_and_shadowed_sum(self):
        result, events = execute("a=[2,3]\nfor i in range(2,5):\n    a.append(a[i-1] + a[i-2])\nprint(a[4])")
        self.assertEqual(result["stdout"], "13\n")
        self.assertEqual([event["detail"]["key"] for event in events if event["type"] == "recurrence"], [2, 3, 4])
        result, events = execute("def sum(values):\n    return 8\na=[1,2,0]\na[2]=sum(a[j] for j in range(2))\nprint(a[2])")
        self.assertEqual(result["stdout"], "8\n")
        self.assertFalse(any(event["type"] == "recurrence" for event in events))

    def test_errors(self):
        cases = [("if True", "SyntaxError", 1), ("a=[1]\nprint(a[4])", "IndexError", 2),
                 ("s=input()", "EOFError", 1), ("import os", "UnsupportedCode", 1)]
        for code, kind, line in cases:
            with self.subTest(kind=kind):
                result, events = execute(code)
                self.assertEqual(result["error"]["type"], kind)
                self.assertEqual(result["error"]["line"], line)
                self.assertTrue(any(e["type"] == "exception" for e in events))

    def test_limits_preserve_valid_prefix(self):
        with patch.object(runtime, "MAX_EVENTS", 140):
            result, events = execute("n=0\nwhile True:\n    n+=1")
        self.assertEqual(result["error"]["type"], "StepLimit")
        self.assertEqual(len(events), 140)
        with patch.object(runtime, "MAX_OUTPUT_BYTES", 30):
            result, events = execute("print('x'*50)")
        self.assertEqual(result["error"]["type"], "OutputLimit")
        self.assertEqual(len(result["stdout"]), 30)

    def test_all_catalog_examples_run_through_trace_engine(self):
        cases = json.loads((ROOT / "examples/algorithms.json").read_text(encoding="utf-8"))["algorithms"]
        self.assertEqual(len(cases), 35)
        for case in cases:
            with self.subTest(case=case["id"]):
                result, events = execute(case["source_code"], case["default_input"])
                self.assertEqual(result["status"], "success", result.get("error"))
                self.assertEqual(result["stdout"], case["expected_stdout"])
                self.assertTrue(any(e["type"] == "line_before" for e in events))
                self.assertEqual(events[-1]["type"], "program_end")


if __name__ == "__main__":
    unittest.main(verbosity=2)

