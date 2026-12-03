class Parcel:
    def __init__(self, label):
        self.label = label
        self.toward = None

size = int(input())
parcels = [Parcel("箱 " + str(i + 1)) for i in range(size)]
for i in range(len(parcels) - 1):
    parcels[i].toward = parcels[i + 1]
if len(parcels) >= 3:
    parcels[0].toward = parcels[2]
    parcels[1].toward = None
print(len(parcels))
