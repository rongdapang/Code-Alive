width = int(input())
area = [["·"] * width for row in range(3)]
position = (0, 0)
area[0][0] = "●"
for dx, dy in [(1, 0), (1, 0), (0, 1), (1, 0)]:
    x, y = position
    a, b = x + dx, y + dy
    if a < width and b < len(area):
        area[y][x], area[b][a] = area[b][a], area[y][x]
        position = (a, b)
print(position)
