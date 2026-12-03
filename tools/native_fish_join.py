# Join project-area HUC12s to CDFW PISCES native fish ranges -> data/Project_Areas_Native_Fish_YYYYMMDD.csv
# Usage: python3 native_fish_join.py CA-Native-Fish.gpkg OUT.csv areas_hucs.txt
# areas_hucs.txt lines: OBJECTID|Project_Name|Area_Name|huc12:pct:name[;...]|huc10:name|huc8:name|sliver_count  (see data/README.md)
import sqlite3, csv, sys
GPKG = sys.argv[1]; OUT = sys.argv[2]
c = sqlite3.connect('file:' + GPKG + '?mode=ro', uri=True)
SALMONID = ('Oncorhynchus', 'Salvelinus', 'Prosopium', 'Salmo ', 'Thymallus')
known = {r[0] for r in c.execute('select HUC12_Num from Huc12')}
rows = []; missing = set()
for line in open(sys.argv[3]):
    oid, proj, area, hucs, h10, h8, slivers = line.rstrip('\n').split('|')
    hl = [h.split(':', 2) for h in hucs.split(';')]
    codes = [h[0] for h in hl]
    missing |= {x for x in codes if x not in known}
    q = 'select distinct Common_Name, Scientific_Name, ListingStatus from Species where HUC12_Num in (%s)' % ','.join('?' * len(codes))
    sp = c.execute(q, codes).fetchall()
    sal = sorted({n for n, s, l in sp if s and s.startswith(SALMONID)})
    other = sorted({n for n, s, l in sp if l and not (s and s.startswith(SALMONID))})
    listed = sorted({'%s (%s)' % (n, l) for n, s, l in sp if l})
    rows.append({
        'OBJECTID': oid, 'Project_Name': proj, 'Area_Name': area,
        'Native_Salmonids': ', '.join(sal),
        'Other_Special_Status_Fish': ', '.join(other),
        'Listing_Status': '; '.join(listed),
        'All_Native_Fish_Count': len({n for n, s, l in sp}),
        'Fish_Data_Note': ('PISCES maps no native fish in this HUC12 (likely historically fishless headwaters)' if all(x not in known for x in codes)
                           else 'PISCES maps native fish here but no native salmonids' if not sal else ''),
        'HUC12': ', '.join(codes),
        'HUC12_Name': ', '.join(h[2] for h in hl),
        'HUC12_Pct_Of_Area': ', '.join(h[1] for h in hl),
        'HUC10_Name': h10.split(':', 1)[1], 'HUC10': h10.split(':', 1)[0],
        'HUC8_Name': h8.split(':', 1)[1], 'HUC8': h8.split(':', 1)[0],
    })
with open(OUT, 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
print('rows', len(rows), '| HUC12 codes not in PISCES layer:', sorted(missing) or 'none')
print('no salmonids:', [r['Area_Name'] for r in rows if not r['Native_Salmonids']])
