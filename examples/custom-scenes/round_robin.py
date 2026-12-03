from collections import deque

quantum = int(input())
queue = deque(["A", "B", "C"])
remaining = {"A": 5, "B": 4, "C": 3}
schedule = []
clock = 0
while queue:
    job = queue[0]
    duration = min(quantum, remaining[job])
    schedule.append({"task": job, "start": clock, "end": clock + duration})
    clock += duration
    remaining[job] -= duration
    if remaining[job]:
        queue.rotate(-1)
    else:
        queue.popleft()
print(clock)
