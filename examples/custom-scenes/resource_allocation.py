size = int(input())
ledger = {"可用": size, "批次甲": 0, "批次乙": 0}
for owner, requested in [("批次甲", 3), ("批次乙", 4)]:
    allocated = min(ledger["可用"], requested)
    ledger["可用"], ledger[owner] = ledger["可用"] - allocated, ledger[owner] + allocated
print(ledger)
