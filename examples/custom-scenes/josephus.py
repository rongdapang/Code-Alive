size, gap = map(int, input().split())
circle = list(range(1, size + 1))
eliminated = []
cursor = 0
while len(circle) > 1:
    cursor = (cursor + gap - 1) % len(circle)
    eliminated.append(circle.pop(cursor))
print(eliminated, circle)
