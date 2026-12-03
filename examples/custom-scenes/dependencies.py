edges = {"准备素材": [], "制作": ["准备素材"], "校对": ["制作"], "发布": ["制作", "校对"]}
completed = []
while len(completed) < len(edges):
    job = next(name for name, blockers in edges.items() if not blockers and name not in completed)
    completed.append(job)
    for blockers in edges.values():
        if job in blockers:
            blockers.remove(job)
print(" → ".join(completed))
